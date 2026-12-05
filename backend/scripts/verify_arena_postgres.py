"""Create a disposable local PostgreSQL instance, migrate, test, then remove it.

Run from backend with the project's Python. Never connects to an existing DB.
"""
import os
import secrets
import subprocess
import sys
from uuid import uuid4


def main():
    name = "pylake-arena-test-" + uuid4().hex[:10]
    network = name + "-network"
    password = secrets.token_urlsafe(24)
    created = subprocess.run(["docker", "network", "create", network], capture_output=True, text=True)
    if created.returncode:
        raise RuntimeError(f"Disposable Docker network could not be created: {created.stderr.strip()}")
    try:
        subprocess.run(["docker", "run", "--detach", "--name", name, "--network", network,
            "--env", "POSTGRES_PASSWORD=" + password, "postgres:16-alpine"], check=True, capture_output=True)
        subprocess.run(["docker", "build", "--file", "Dockerfile.arena-test", "--tag", "pylake-arena-test", "."], check=True)
        url = f"postgresql+psycopg://postgres:{password}@{name}:5432/postgres"
        # Credentials are injected from the child process environment, not baked
        # into an image or written into the repository. No host ports are opened.
        env = {**os.environ, "DATABASE_URL": url, "ARENA_TEST_DATABASE_URL": url, "APP_ENV": "test"}
        subprocess.run(["docker", "run", "--rm", "--network", network,
            "--env", "DATABASE_URL", "--env", "ARENA_TEST_DATABASE_URL", "--env", "APP_ENV",
            "pylake-arena-test", "python", "scripts/arena_postgres_checks.py"], env=env, check=True)
    finally:
        subprocess.run(["docker", "rm", "--force", name], capture_output=True)
        subprocess.run(["docker", "network", "rm", network], capture_output=True)


if __name__ == "__main__":
    main()
