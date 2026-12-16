"""Create a disposable local PostgreSQL instance, migrate, test, then remove it.

Run from backend with the project's Python. Never connects to an existing DB.
"""
import os
import json
import argparse
from pathlib import Path
import secrets
import subprocess
from uuid import uuid4


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--image', help='Reuse an existing digest-pinned dependency image with current source mounted read-only')
    args = parser.parse_args()
    if args.image and '@sha256:' not in args.image:
        parser.error('--image must be digest-pinned')
    name = "pylake-arena-test-" + uuid4().hex[:10]
    network = name + "-network"
    password = secrets.token_urlsafe(24)
    created = subprocess.run(["docker", "network", "create", network], capture_output=True, text=True)
    if created.returncode:
        raise RuntimeError(f"Disposable Docker network could not be created: {created.stderr.strip()}")
    try:
        subprocess.run(["docker", "run", "--detach", "--name", name, "--network", network,
            "--env", "POSTGRES_PASSWORD=" + password, "postgres:16-alpine"], check=True, capture_output=True)
        mounts = []
        if args.image:
            root = Path(__file__).resolve().parents[1]
            for entry in ['app', 'tests', 'scripts', 'alembic', 'alembic.ini', 'pyproject.toml']:
                mounts.extend(['--mount', f'type=bind,source={root / entry},target=/app/{entry},readonly'])
        else:
            subprocess.run(["docker", "build", "--file", "Dockerfile.arena-test", "--tag", "pylake-arena-test", "."], check=True)
        url = f"postgresql+psycopg://postgres:{password}@{name}:5432/postgres"
        # Credentials are injected from the child process environment, not baked
        # into an image or written into the repository. No host ports are opened.
        env = {**os.environ, "DATABASE_URL": url, "ARENA_TEST_DATABASE_URL": url, "APP_ENV": "test"}
        subprocess.run(["docker", "run", "--rm", "--network", network, *mounts,
            "--env", "DATABASE_URL", "--env", "ARENA_TEST_DATABASE_URL", "--env", "APP_ENV",
            args.image or "pylake-arena-test", "python", "scripts/arena_postgres_checks.py"], env=env, check=True)
        verify_restore(name)
    finally:
        subprocess.run(["docker", "rm", "--force", name], capture_output=True)
        subprocess.run(["docker", "network", "rm", network], capture_output=True)


def verify_restore(container):
    """Round-trip only the synthetic database in our disposable container."""
    def execute(*args, input=None, check=True):
        return subprocess.run(["docker", "exec", "-i", container, *args],
                              input=input, capture_output=True, check=check)

    def query(database, sql):
        return execute('psql', '-U', 'postgres', '-d', database, '-At',
                       '-v', 'ON_ERROR_STOP=1', '-c', sql).stdout.decode().strip()

    tables = query('postgres', "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename").splitlines()
    def inventory(database):
        # Compare canonical row contents, including timestamps and JSON, without
        # writing fixtures or credentials to host files or logs.
        return {table: query(database,
            'SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text),\'[]\'::jsonb) '
            'FROM public."' + table.replace('"', '""') + '" t') for table in tables}

    before = inventory('postgres')
    archive = execute('pg_dump', '-U', 'postgres', '-d', 'postgres', '-Fc').stdout
    execute('createdb', '-U', 'postgres', 'arena_restore_verification')
    execute('pg_restore', '-U', 'postgres', '-d', 'arena_restore_verification',
            '--exit-on-error', '--single-transaction', input=archive)
    assert inventory('arena_restore_verification') == before, 'Restored row contents differ'
    for catalog in [
        "SELECT count(*) FROM pg_constraint WHERE connamespace='public'::regnamespace",
        "SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal",
        "SELECT count(*) FROM pg_indexes WHERE schemaname='public'",
    ]:
        assert query('postgres', catalog) == query('arena_restore_verification', catalog)
    assert json.loads(before['arena_submissions']), 'Expected synthetic immutable evidence'
    mutation = execute('psql', '-U', 'postgres', '-d', 'arena_restore_verification',
        '-v', 'ON_ERROR_STOP=1', '-c', "UPDATE arena_submissions SET fingerprint='tampered'", check=False)
    assert mutation.returncode != 0, 'Restored evidence allowed mutation'
    assert b'Arena evidence is append-only' in mutation.stderr, 'Mutation failed for an unexpected reason'
    assert inventory('arena_restore_verification') == before, 'Restore mutation test changed evidence'
    print(f'Disposable PostgreSQL dump/restore passed: {len(tables)} tables, exact rows, constraints, indexes and triggers', flush=True)


if __name__ == "__main__":
    main()
