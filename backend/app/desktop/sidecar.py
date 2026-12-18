"""Early local desktop sidecar slice: workspaces, CSV/Parquet import, read-only SQL.

The Tauri IPC bridge and bundled executable are pending. Do not expose this API
to a renderer or a non-loopback network interface.
"""

import hmac
import io
import json
import os
import shutil
import socket
import sys
import threading
import time
import sqlite3
import tempfile
import uuid
from contextlib import contextmanager
from pathlib import Path

import polars as pl
import uvicorn
from fastapi import Depends, FastAPI, File, Header, HTTPException, Request, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.engines.duckdb_engine import DuckDBExecutionError, execute_sql
from app.engines.query_validator import SQLValidationError, validate_read_only_sql
from app.services.ingestion import detect_delimiter, detect_format, inspect_file

MAX_IMPORT = 100 * 1024 * 1024


class WorkspaceCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)


class SQLRequest(BaseModel):
    sql: str = Field(min_length=1, max_length=100_000)


class SQLExportRequest(SQLRequest):
    format: str


class LocalStore:
    def __init__(self, root: Path):
        self.root = root.resolve()
        self.root.mkdir(parents=True, exist_ok=True)
        self.workspaces = self.root / "workspaces"
        self.workspaces.mkdir(exist_ok=True)
        self.db_path = self.root / "catalog.sqlite3"
        with self.db() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS workspaces (
                    id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                CREATE TABLE IF NOT EXISTS datasets (
                    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id),
                    name TEXT NOT NULL, path TEXT NOT NULL, source_format TEXT NOT NULL,
                    schema_json TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(workspace_id, name)
                );
                CREATE TABLE IF NOT EXISTS query_history (
                    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id),
                    sql_text TEXT NOT NULL, rows_returned INTEGER NOT NULL,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
            """)

    @contextmanager
    def db(self):
        connection = sqlite3.connect(self.db_path)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys=ON")
        try:
            yield connection
            connection.commit()
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()

    def workspace_dir(self, workspace_id: str) -> Path:
        try:
            normalized = str(uuid.UUID(workspace_id))
        except ValueError as error:
            raise HTTPException(404, "Workspace not found") from error
        with self.db() as db:
            if db.execute("SELECT 1 FROM workspaces WHERE id=?", (normalized,)).fetchone() is None:
                raise HTTPException(404, "Workspace not found")
        return self.workspaces / normalized


def create_app(root: Path, token: str) -> FastAPI:
    if len(token) < 32:
        raise ValueError("Desktop session token must have at least 32 characters")
    store = LocalStore(root)
    app = FastAPI(title="PyLake Desktop local API", docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def reject_oversized_import(request: Request, call_next):
        if request.method == "POST" and request.url.path.endswith("/datasets"):
            length = request.headers.get("content-length")
            if not length or not length.isdecimal():
                from fastapi.responses import JSONResponse
                return JSONResponse({"detail": "Import size is required"}, status_code=411)
            if int(length) > MAX_IMPORT + 1024 * 1024:
                from fastapi.responses import JSONResponse
                return JSONResponse({"detail": "Import exceeds 100 MiB"}, status_code=413)
        return await call_next(request)

    async def authenticate(request: Request, x_pylake_session: str | None = Header(default=None)):
        # Native IPC is the only intended client. Reject browser-originated calls.
        if request.headers.get("origin") or not x_pylake_session or not hmac.compare_digest(x_pylake_session, token):
            raise HTTPException(401, "Unauthorized")

    auth = [Depends(authenticate)]

    @app.get("/health", dependencies=auth)
    def health():
        return {"status": "ok"}

    @app.get("/workspaces", dependencies=auth)
    def list_workspaces():
        with store.db() as db:
            return [dict(row) for row in db.execute("SELECT id,name,created_at FROM workspaces ORDER BY created_at DESC, id DESC")]

    @app.post("/workspaces", dependencies=auth, status_code=201)
    def create_workspace(payload: WorkspaceCreate):
        workspace_id = str(uuid.uuid4())
        name = payload.name.strip()
        if not name:
            raise HTTPException(422, "Workspace name is required")
        directory = store.workspaces / workspace_id
        directory.mkdir()
        try:
            with store.db() as db:
                db.execute("INSERT INTO workspaces(id,name) VALUES(?,?)", (workspace_id, name))
        except Exception:
            directory.rmdir()
            raise
        return {"id": workspace_id, "name": name}

    @app.patch("/workspaces/{workspace_id}", dependencies=auth)
    def rename_workspace(workspace_id: str, payload: WorkspaceCreate):
        store.workspace_dir(workspace_id)
        name = payload.name.strip()
        if not name:
            raise HTTPException(422, "Workspace name is required")
        with store.db() as db:
            db.execute("UPDATE workspaces SET name=? WHERE id=?", (name, workspace_id))
        return {"id": workspace_id, "name": name}

    @app.get("/workspaces/{workspace_id}/datasets", dependencies=auth)
    def list_datasets(workspace_id: str):
        store.workspace_dir(workspace_id)
        with store.db() as db:
            return [dict(row) for row in db.execute(
                "SELECT id,name,source_format,schema_json,created_at FROM datasets WHERE workspace_id=? ORDER BY created_at DESC, id DESC",
                (workspace_id,),
            )]

    @app.get("/workspaces/{workspace_id}/datasets/{dataset_id}/preview", dependencies=auth)
    def preview_dataset(workspace_id: str, dataset_id: str):
        directory = store.workspace_dir(workspace_id)
        try:
            normalized = str(uuid.UUID(dataset_id))
        except ValueError as error:
            raise HTTPException(404, "Dataset not found") from error
        with store.db() as db:
            row = db.execute("SELECT name,path FROM datasets WHERE workspace_id=? AND id=?",
                             (workspace_id, normalized)).fetchone()
        if row is None:
            raise HTTPException(404, "Dataset not found")
        path = Path(row["path"]).resolve()
        if not path.is_relative_to(directory.resolve()) or not path.is_file():
            raise HTTPException(404, "Dataset file not found")
        name = row["name"]
        return execute_sql(f'SELECT * FROM "{name.replace(chr(34), chr(34) * 2)}" LIMIT 50',
                           {name: (path, "parquet")})

    @app.post("/workspaces/{workspace_id}/datasets", dependencies=auth, status_code=201)
    async def import_dataset(workspace_id: str, file: UploadFile = File(...)):
        directory = store.workspace_dir(workspace_id)
        name = Path(file.filename or "").name
        if not name or name != file.filename or len(name) > 255:
            raise HTTPException(400, "Invalid filename")
        suffix = Path(name).suffix.lower()
        if suffix not in {".csv", ".parquet"}:
            raise HTTPException(415, "This preview imports CSV and Parquet only")
        dataset_id = str(uuid.uuid4())
        output_dir = directory / "datasets"
        output_dir.mkdir(exist_ok=True)
        output = output_dir / f"{dataset_id}.parquet"
        pending_output = output_dir / f".{dataset_id}.partial"
        fd, staged_name = tempfile.mkstemp(prefix="import-", suffix=suffix, dir=directory)
        os.close(fd)
        staged = Path(staged_name)
        try:
            size = 0
            with staged.open("wb") as destination:
                while chunk := await file.read(1024 * 1024):
                    size += len(chunk)
                    if size > MAX_IMPORT:
                        raise HTTPException(413, "Import exceeds 100 MiB")
                    destination.write(chunk)
            with staged.open("rb") as source:
                signature = source.read(8192)
            if suffix == ".parquet":
                with staged.open("rb") as source:
                    source.seek(max(size - 4, 0))
                    signature += source.read(4)
            try:
                file_format, _ = detect_format(name, "", signature)
                schema = inspect_file(staged, file_format)
                if suffix == ".csv":
                    separator = detect_delimiter(signature)
                    pl.scan_csv(staged, separator=separator).sink_parquet(pending_output, compression="snappy")
                else:
                    shutil.copyfile(staged, pending_output)
                os.replace(pending_output, output)
            except (ValueError, OSError, pl.exceptions.PolarsError) as error:
                raise HTTPException(400, "Unable to import dataset") from error
            # The catalog row is published only after the Parquet object exists.
            with store.db() as db:
                try:
                    db.execute("INSERT INTO datasets(id,workspace_id,name,path,source_format,schema_json) VALUES(?,?,?,?,?,?)",
                               (dataset_id, workspace_id, Path(name).stem, str(output), file_format, json.dumps(schema)))
                except sqlite3.IntegrityError as error:
                    raise HTTPException(409, "A dataset with this name already exists") from error
            return {"id": dataset_id, "name": Path(name).stem, "source_format": file_format, "schema": schema}
        except Exception:
            pending_output.unlink(missing_ok=True)
            output.unlink(missing_ok=True)
            raise
        finally:
            staged.unlink(missing_ok=True)
            await file.close()

    @app.post("/workspaces/{workspace_id}/sql", dependencies=auth)
    def run_sql(workspace_id: str, payload: SQLRequest):
        store.workspace_dir(workspace_id)
        try:
            tables, _ = validate_read_only_sql(payload.sql)
        except SQLValidationError as error:
            raise HTTPException(400, str(error)) from error
        with store.db() as db:
            rows = db.execute("SELECT name,path FROM datasets WHERE workspace_id=?", (workspace_id,)).fetchall()
        catalog = {row["name"].lower(): Path(row["path"]) for row in rows}
        if any(table.lower() not in catalog for table in tables):
            raise HTTPException(400, "A referenced table is unavailable in this workspace")
        directory = store.workspace_dir(workspace_id).resolve()
        if any(not path.resolve().is_relative_to(directory) or not path.is_file() for path in catalog.values()):
            raise HTTPException(404, "Dataset file not found")
        registered = {name: (path, "parquet") for name, path in catalog.items()}
        try:
            result = execute_sql(payload.sql, registered)
        except DuckDBExecutionError as error:
            safe = str(error).replace(str(store.root), "<local-data>").replace("\n", " ")[:300]
            raise HTTPException(400, f"SQL execution failed: {safe}") from error
        with store.db() as db:
            db.execute("INSERT INTO query_history(id,workspace_id,sql_text,rows_returned) VALUES(?,?,?,?)",
                       (str(uuid.uuid4()), workspace_id, payload.sql, result["returned_rows"]))
        return result

    @app.get("/workspaces/{workspace_id}/sql/history", dependencies=auth)
    def query_history(workspace_id: str):
        store.workspace_dir(workspace_id)
        with store.db() as db:
            return [dict(row) for row in db.execute(
                "SELECT id,sql_text,rows_returned,created_at FROM query_history WHERE workspace_id=? "
                "ORDER BY created_at DESC, rowid DESC LIMIT 50", (workspace_id,))]

    @app.post("/workspaces/{workspace_id}/sql/export", dependencies=auth)
    def export_sql(workspace_id: str, payload: SQLExportRequest):
        if payload.format not in {"csv", "parquet"}:
            raise HTTPException(422, "Export format must be CSV or Parquet")
        # Reuse the validated query path. A truncated result is never labeled a
        # complete export; users can add a LIMIT to export a bounded result.
        result = run_sql(workspace_id, SQLRequest(sql=payload.sql))
        if result["truncated"]:
            raise HTTPException(409, "Result exceeds the export limit; add a LIMIT clause")
        columns = [column["name"] for column in result["columns"]]
        frame = pl.DataFrame({name: [row.get(name) for row in result["rows"]] for name in columns})
        buffer = io.BytesIO()
        if payload.format == "csv":
            frame.write_csv(buffer)
            mime = "text/csv"
        else:
            frame.write_parquet(buffer)
            mime = "application/vnd.apache.parquet"
        return Response(buffer.getvalue(), media_type=mime)

    return app


def main():
    token = os.environ.get("PYLAKE_DESKTOP_SESSION", "")
    root = Path(os.environ.get("PYLAKE_DESKTOP_DATA_DIR", ""))
    if not token or not str(root) or not os.environ.get("PYLAKE_DESKTOP_DATA_DIR"):
        raise SystemExit("Desktop session and data directory are required")
    parent_pid = int(os.environ.get("PYLAKE_DESKTOP_PARENT_PID", "0"))
    if parent_pid > 0:
        def watch_parent():
            if sys.platform == "win32":
                import ctypes
                kernel = ctypes.windll.kernel32
                handle = kernel.OpenProcess(0x00100000, False, parent_pid)
                if not handle:
                    os._exit(0)
                try:
                    while kernel.WaitForSingleObject(handle, 1000) == 0x00000102:
                        pass
                finally:
                    kernel.CloseHandle(handle)
            else:
                while os.getppid() == parent_pid:
                    time.sleep(1)
            os._exit(0)
        threading.Thread(target=watch_parent, daemon=True).start()
    # The OS chooses a free port. Keeping the socket open removes the race
    # between selecting a port and starting the HTTP server.
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    listener.bind(("127.0.0.1", 0))
    listener.listen(128)
    print(f"PYLAKE_READY:{listener.getsockname()[1]}", flush=True)
    config = uvicorn.Config(create_app(root, token), host="127.0.0.1", access_log=False)
    uvicorn.Server(config).run(sockets=[listener])


if __name__ == "__main__":
    main()
