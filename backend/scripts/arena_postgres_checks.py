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
    subprocess.run([sys.executable, "-m", "pytest", "tests/test_arena_integrity.py", "tests/test_arena_jobs.py", "tests/test_arena_v4_execution.py", "tests/test_arena_competitions.py", "-q", "--tb=short", "-p", "no:cacheprovider"], check=True)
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
        # Commit the historical event before deliberately provoking a trigger
        # error. Rolling back that error must not erase the evidence row.
        db.commit()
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
    # Exercise the new 0027 triggers against PostgreSQL rows, not only SQLite.
    with psycopg.connect(url) as db:
        db.execute("""INSERT INTO users (id,email,hashed_password,full_name,is_active)
            VALUES ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','pg-guard@example.test','none','Guard',true)""")
        db.execute("""INSERT INTO arena_passport_shares
            (id,user_id,token_hash,display_name,created_at,expires_at)
            VALUES ('dddddddd-dddd-4ddd-8ddd-dddddddddddd',
                    'cccccccc-cccc-4ccc-8ccc-cccccccccccc','test-hash','Guard',
                    CURRENT_TIMESTAMP,CURRENT_TIMESTAMP + INTERVAL '1 day')""")
        db.execute("""INSERT INTO arena_mission_versions
            (id,slug,version,definition,fingerprint,evaluator_version,created_at)
            VALUES ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','pg-guard',1,'{}','test',
                    'sql-result-v2',CURRENT_TIMESTAMP)""")
        db.execute("""INSERT INTO arena_attempts
            (id,user_id,mission_slug,mission_version,idempotency_key,started_at)
            VALUES ('ffffffff-ffff-4fff-8fff-ffffffffffff',
                    'cccccccc-cccc-4ccc-8ccc-cccccccccccc','pg-guard',1,
                    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',CURRENT_TIMESTAMP)""")
        db.execute("""INSERT INTO arena_submissions
            (id,attempt_id,mission_version_id,revision,sql_text,fingerprint,
             evaluation_seed,evaluator_version,assisted,hint_level,result,created_at)
            VALUES ('11111111-1111-4111-8111-111111111111',
                    'ffffffff-ffff-4fff-8fff-ffffffffffff',
                    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',0,'SELECT 1','test','seed',
                    'sql-result-v2',false,0,'{"passed":false}',CURRENT_TIMESTAMP)""")
        db.execute("""INSERT INTO arena_assessment_appeals
            (id,user_id,submission_id,reason,created_at)
            VALUES ('22222222-2222-4222-8222-222222222222',
                    'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
                    '11111111-1111-4111-8111-111111111111',
                    'Please review this synthetic grade.',CURRENT_TIMESTAMP)""")
        db.execute("""INSERT INTO arena_appeal_decisions
            (id,appeal_id,reviewer_clerk_id,decision,rationale,created_at)
            VALUES ('33333333-3333-4333-8333-333333333333',
                    '22222222-2222-4222-8222-222222222222',
                    'reviewer','DENIED','Synthetic check passed.',CURRENT_TIMESTAMP)""")
        db.commit()

        def rejected(statement):
            try:
                db.execute(statement)
            except psycopg.errors.RaiseException:
                db.rollback()
            else:
                raise AssertionError(f"PostgreSQL evidence mutation was allowed: {statement}")

        rejected("UPDATE arena_passport_shares SET display_name='Altered'")
        db.execute("UPDATE arena_passport_shares SET revoked_at=CURRENT_TIMESTAMP")
        db.commit()
        rejected("UPDATE arena_passport_shares SET revoked_at=NULL")
        rejected("UPDATE arena_assessment_appeals SET reason='Altered'")
        rejected("DELETE FROM arena_appeal_decisions")
    blocked = subprocess.run([sys.executable, "-m", "alembic", "downgrade", "20261205_0026"], capture_output=True)
    if blocked.returncode == 0:
        raise AssertionError("PostgreSQL downgrade erased Passport or appeal history")
    print("PostgreSQL 0027 consent, appeal triggers, and downgrade guard passed", flush=True)


if __name__ == "__main__":
    main()
