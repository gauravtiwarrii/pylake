"""Smoke-test a packaged sidecar without using installed Python inside it."""

import os
import secrets
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path


def main(executable: Path) -> None:
    token = secrets.token_hex(32)
    with tempfile.TemporaryDirectory(prefix="pylake-desktop-smoke-") as directory:
        env = os.environ.copy()
        env["PYLAKE_DESKTOP_SESSION"] = token
        env["PYLAKE_DESKTOP_DATA_DIR"] = directory
        process = subprocess.Popen(
            [str(executable)], env=env, stdout=subprocess.PIPE,
            stderr=subprocess.PIPE, text=True, bufsize=1,
        )
        try:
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
            try:
                urllib.request.urlopen(url, timeout=2)
                raise AssertionError("Unauthenticated health request was accepted")
            except urllib.error.HTTPError as error:
                assert error.code == 401
        finally:
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=5)


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
