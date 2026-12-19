"""Smoke-test a packaged sidecar without using installed Python inside it."""

import os
import json
import secrets
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path


def main(executable: Path | None) -> None:
    with tempfile.TemporaryDirectory(prefix="pylake-desktop-smoke-") as directory:
        def launch(token: str):
            env = os.environ.copy()
            env["PYLAKE_DESKTOP_SESSION"] = token
            env["PYLAKE_DESKTOP_DATA_DIR"] = directory
            if executable is None:
                env["PYTHONPATH"] = str(Path(__file__).resolve().parents[1] / "backend")
            process = subprocess.Popen(
                [str(executable)] if executable else [sys.executable, "-m", "app.desktop.sidecar"],
                env=env, stdout=subprocess.PIPE,
                stderr=subprocess.PIPE, text=True, bufsize=1,
            )
            assert process.stdout is not None
            line = process.stdout.readline().strip()
            if not line.startswith("PYLAKE_READY:"):
                raise AssertionError(f"No readiness marker: {line[:200]}")
            port = int(line.split(":", 1)[1])
            url = f"http://127.0.0.1:{port}/health"
            deadline = time.monotonic() + 20
            while True:
                try:
                    with urllib.request.urlopen(urllib.request.Request(url, headers={"X-PyLake-Session": token}), timeout=2) as response:
                        assert response.status == 200
                    break
                except urllib.error.URLError:
                    if time.monotonic() > deadline:
                        raise
                    time.sleep(0.2)
            return process, f"http://127.0.0.1:{port}"

        def stop(process: subprocess.Popen):
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=5)

        token = secrets.token_hex(32)
        process, base = launch(token)
        try:
            try:
                urllib.request.urlopen(base + "/health", timeout=2)
                raise AssertionError("Unauthenticated health request was accepted")
            except urllib.error.HTTPError as error:
                assert error.code == 401
            headers = {"X-PyLake-Session": token}
            request = urllib.request.Request(base + "/workspaces", data=json.dumps({"name": "Offline smoke"}).encode(),
                                             headers={**headers, "Content-Type": "application/json"}, method="POST")
            with urllib.request.urlopen(request, timeout=10) as response:
                workspace_id = json.load(response)["id"]
            boundary = "pylake-smoke-boundary"
            payload = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"orders.csv\"\r\n"
                       "Content-Type: text/csv\r\n\r\nid,amount\n1,12\n2,18\n"
                       f"\r\n--{boundary}--\r\n").encode()
            upload = urllib.request.Request(
                base + f"/workspaces/{workspace_id}/datasets", data=payload,
                headers={**headers, "Content-Type": f"multipart/form-data; boundary={boundary}"}, method="POST")
            with urllib.request.urlopen(upload, timeout=30) as response:
                dataset = json.load(response)
                assert dataset["schema"]["row_count"] == 2
            preview = urllib.request.Request(
                base + f"/workspaces/{workspace_id}/datasets/{dataset['id']}/preview", headers=headers)
            with urllib.request.urlopen(preview, timeout=30) as response:
                assert json.load(response)["returned_rows"] == 2
            query = urllib.request.Request(
                base + f"/workspaces/{workspace_id}/sql", data=json.dumps({"sql": "SELECT sum(amount) AS total FROM orders"}).encode(),
                headers={**headers, "Content-Type": "application/json"}, method="POST")
            try:
                with urllib.request.urlopen(query, timeout=30) as response:
                    assert json.load(response)["rows"] == [{"total": 30}]
            except urllib.error.HTTPError as error:
                raise AssertionError(f"Packaged SQL failed: {error.read()[:500]!r}") from error
            for format in ("csv", "parquet"):
                export = urllib.request.Request(
                    base + f"/workspaces/{workspace_id}/sql/export",
                    data=json.dumps({"sql": "SELECT sum(amount) AS total FROM orders", "format": format}).encode(),
                    headers={**headers, "Content-Type": "application/json"}, method="POST")
                with urllib.request.urlopen(export, timeout=30) as response:
                    data = response.read()
                    assert b"30" in data if format == "csv" else data.startswith(b"PAR1") and data.endswith(b"PAR1")
            history = urllib.request.Request(base + f"/workspaces/{workspace_id}/sql/history", headers=headers)
            with urllib.request.urlopen(history, timeout=10) as response:
                assert json.load(response)[0]["sql_text"] == "SELECT sum(amount) AS total FROM orders"
        finally:
            stop(process)

        new_token = secrets.token_hex(32)
        process, base = launch(new_token)
        try:
            with urllib.request.urlopen(urllib.request.Request(base + "/workspaces", headers={"X-PyLake-Session": new_token}), timeout=10) as response:
                assert json.load(response)[0]["id"] == workspace_id
        finally:
            stop(process)


if __name__ == "__main__":
    main(None if sys.argv[1] == "--module" else Path(sys.argv[1]).resolve())
