"""Container-only PostgreSQL acceptance checks on the disposable test database."""
import os
import subprocess
import sys
import time

import psycopg


def main():
    url = os.environ["DATABASE_URL"].replace("postgresql+psycopg:", "postgresql:")
    for _ in range(30):
        try:
            with psycopg.connect(url):
                break
        except psycopg.OperationalError:
            time.sleep(1)
    else:
        raise RuntimeError("PostgreSQL did not become ready")
    def alembic(*args):
        subprocess.run([sys.executable, "-m", "alembic", *args], check=True)
    alembic("upgrade", "head")
    subprocess.run([sys.executable, "-m", "pytest", "tests/test_arena_integrity.py", "tests/test_arena_jobs.py", "tests/test_arena_competitions.py", "-q", "--tb=short", "-p", "no:cacheprovider"], check=True)
    # Exercise rollback on the still-empty migrated schema. Append-only
    # evidence intentionally prevents downgrades once historical rows exist.
    alembic("downgrade", "20261204_0020")
    alembic("upgrade", "head")
    with psycopg.connect(url) as db:
        try:
            db.execute("UPDATE arena_mission_versions SET fingerprint='tampered'")
        except psycopg.errors.RaiseException:
            db.rollback()
        else:
            raise AssertionError("PostgreSQL evidence mutation was allowed")
        db.execute("""INSERT INTO arena_mission_selection_events
            (id,slug,previous_version,selected_version,actor_clerk_id,created_at)
            VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','test',1,1,'author',CURRENT_TIMESTAMP)""")
        try:
            db.execute("UPDATE arena_mission_selection_events SET selected_version=2")
        except psycopg.errors.RaiseException:
            db.rollback()
        else:
            raise AssertionError("PostgreSQL selection audit mutation was allowed")
    print("PostgreSQL migration rollback/re-upgrade and evidence trigger passed", flush=True)
    blocked = subprocess.run([sys.executable, "-m", "alembic", "downgrade", "20261205_0023"], capture_output=True)
    if blocked.returncode == 0:
        raise AssertionError("PostgreSQL downgrade erased historical selection evidence")
    print("PostgreSQL historical evidence downgrade correctly blocked", flush=True)


if __name__ == "__main__":
    main()
