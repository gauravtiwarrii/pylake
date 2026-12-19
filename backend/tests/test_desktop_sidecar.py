from pathlib import Path
import io

import polars as pl

from fastapi.testclient import TestClient

from app.desktop.sidecar import create_app


def test_local_workspace_import_and_sql(tmp_path: Path):
    client = TestClient(create_app(tmp_path, "s" * 40))
    headers = {"X-PyLake-Session": "s" * 40}

    assert client.get("/health").status_code == 401
    assert client.get("/health", headers={**headers, "Origin": "http://evil.local"}).status_code == 401
    assert client.get("/health", headers=headers).json() == {"status": "ok"}

    workspace = client.post("/workspaces", headers=headers, json={"name": "Local lab"})
    assert workspace.status_code == 201
    workspace_id = workspace.json()["id"]
    assert len(client.get("/workspaces", headers=headers).json()) == 1

    imported = client.post(
        f"/workspaces/{workspace_id}/datasets", headers=headers,
        files={"file": ("orders.csv", b"order_id,amount\n1,12\n2,18\n", "text/csv")},
    )
    assert imported.status_code == 201, imported.text
    assert imported.json()["schema"]["row_count"] == 2
    assert len(client.get(f"/workspaces/{workspace_id}/datasets", headers=headers).json()) == 1
    preview = client.get(f"/workspaces/{workspace_id}/datasets/{imported.json()['id']}/preview", headers=headers)
    assert preview.status_code == 200, preview.text
    assert len(preview.json()["rows"]) == 2

    query = client.post(f"/workspaces/{workspace_id}/sql", headers=headers,
                        json={"sql": "SELECT sum(amount) AS total FROM orders"})
    assert query.status_code == 200, query.text
    assert query.json()["rows"] == [{"total": 30}]
    history = client.get(f"/workspaces/{workspace_id}/sql/history", headers=headers)
    assert history.status_code == 200
    assert history.json()[0]["rows_returned"] == 1
    csv_export = client.post(f"/workspaces/{workspace_id}/sql/export", headers=headers,
                             json={"sql": "SELECT * FROM orders ORDER BY order_id", "format": "csv"})
    assert csv_export.status_code == 200, csv_export.text
    assert b"order_id,amount" in csv_export.content
    parquet_export = client.post(f"/workspaces/{workspace_id}/sql/export", headers=headers,
                                 json={"sql": "SELECT * FROM orders", "format": "parquet"})
    assert parquet_export.status_code == 200, parquet_export.text
    assert pl.read_parquet(io.BytesIO(parquet_export.content)).height == 2
    renamed = client.patch(f"/workspaces/{workspace_id}", headers=headers, json={"name": "Renamed lab"})
    assert renamed.status_code == 200
    assert client.get("/workspaces", headers=headers).json()[0]["name"] == "Renamed lab"
    assert client.post(f"/workspaces/{workspace_id}/sql", headers=headers,
                       json={"sql": "SELECT * FROM read_csv('/etc/passwd')"}).status_code == 400
    assert client.post(f"/workspaces/{workspace_id}/sql", headers=headers,
                       json={"sql": "SELECT * FROM unknown"}).status_code == 400

    # A new process can reopen the same catalog and Parquet object.
    reopened = TestClient(create_app(tmp_path, "n" * 40))
    new_headers = {"X-PyLake-Session": "n" * 40}
    assert reopened.get("/workspaces", headers=new_headers).json()[0]["id"] == workspace_id
    assert reopened.post(f"/workspaces/{workspace_id}/sql", headers=new_headers,
                         json={"sql": "SELECT count(*) AS n FROM orders"}).json()["rows"] == [{"n": 2}]


def test_rejects_traversal_and_duplicate_names(tmp_path: Path):
    client = TestClient(create_app(tmp_path, "s" * 40))
    headers = {"X-PyLake-Session": "s" * 40}
    workspace_id = client.post("/workspaces", headers=headers, json={"name": "Lab"}).json()["id"]
    assert client.get("/workspaces/../datasets", headers=headers).status_code in {404, 422}
    url = f"/workspaces/{workspace_id}/datasets"
    payload = {"file": ("orders.csv", b"id\n1\n", "text/csv")}
    assert client.post(url, headers=headers, files=payload).status_code == 201
    assert client.post(url, headers=headers, files=payload).status_code == 409
    assert len(client.get(url, headers=headers).json()) == 1
    assert client.post(url, headers=headers,
                       files={"file": ("../escape.csv", b"id\n1\n", "text/csv")}).status_code == 400
    assert client.post(url, headers=headers,
                       files={"file": ("bad.parquet", b"not parquet", "application/octet-stream")}).status_code == 400
    assert client.post(url, headers=headers,
                       files={"file": ("archive.zip", b"PK\x03\x04", "application/zip")}).status_code == 415


def test_bounded_large_import_and_export(tmp_path: Path):
    client = TestClient(create_app(tmp_path, "s" * 40))
    headers = {"X-PyLake-Session": "s" * 40}
    workspace_id = client.post("/workspaces", headers=headers, json={"name": "Large lab"}).json()["id"]
    rows = b"id,amount\n" + b"".join(f"{index},{index % 7}\n".encode() for index in range(100_000))
    imported = client.post(f"/workspaces/{workspace_id}/datasets", headers=headers,
                           files={"file": ("large.csv", rows, "text/csv")})
    assert imported.status_code == 201, imported.text
    assert imported.json()["schema"]["row_count"] == 100_000
    result = client.post(f"/workspaces/{workspace_id}/sql", headers=headers,
                         json={"sql": "SELECT count(*) AS n FROM large"})
    assert result.json()["rows"] == [{"n": 100_000}]
    export = client.post(f"/workspaces/{workspace_id}/sql/export", headers=headers,
                         json={"sql": "SELECT * FROM large", "format": "csv"})
    assert export.status_code == 409


def test_workspace_isolation_and_restricted_sql(tmp_path: Path):
    client = TestClient(create_app(tmp_path, "a" * 40))
    headers = {"X-PyLake-Session": "a" * 40}
    first = client.post("/workspaces", headers=headers, json={"name": "First"}).json()["id"]
    second = client.post("/workspaces", headers=headers, json={"name": "Second"}).json()["id"]
    imported = client.post(
        f"/workspaces/{first}/datasets", headers=headers,
        files={"file": ("private.csv", b"id,value\n1,secret\n", "text/csv")},
    )
    assert imported.status_code == 201, imported.text
    dataset_id = imported.json()["id"]

    assert client.get(f"/workspaces/{second}/datasets/{dataset_id}/preview", headers=headers).status_code == 404
    assert client.post(f"/workspaces/{second}/sql", headers=headers,
                       json={"sql": "SELECT * FROM private"}).status_code == 400
    for sql in (
        "DELETE FROM private",
        "COPY private TO 'outside.csv'",
        "ATTACH 'outside.db' AS other",
        "SELECT * FROM read_csv('outside.csv')",
    ):
        response = client.post(f"/workspaces/{first}/sql", headers=headers, json={"sql": sql})
        assert response.status_code == 400, (sql, response.text)
    assert client.get(f"/workspaces/{first}/datasets/{dataset_id}/preview",
                      headers={"X-PyLake-Session": "wrong"}).status_code == 401
