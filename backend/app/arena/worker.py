"""Run separately from the API: python -m app.arena.worker."""
import logging
import os
import signal
import time

from app.arena.jobs import work_once
from app.core.config import get_settings
from app.arena.isolated_sql_evaluator import _policy
from app.arena.isolated_runtime import run_sql, sweep_expired
from app.arena.worker_health import WorkerHealth
from app.arena.execution_policy import worker_execution_allowed, staging_enabled
from app.core.db import SessionLocal
from app.models.entities import WorkerHeartbeat, utcnow


def record_status(status):
    if not staging_enabled():
        return
    with SessionLocal() as db:
        record = db.query(WorkerHeartbeat).filter_by(worker_id='arena-v4-staging').first()
        if record is None:
            record = WorkerHeartbeat(worker_id='arena-v4-staging')
            db.add(record)
        record.status, record.last_seen_at = status, utcnow()
        db.commit()


def main():
    os.environ["ARENA_SQL_EXECUTION_MODE"] = "isolated"
    if not worker_execution_allowed():
        raise RuntimeError("A reviewed production sandbox is required before enabling Arena execution.")
    # This entrypoint always isolates legacy SQL as well as Hard SQL. Direct
    # development API tests retain their historical process adapter.
    os.environ["ARENA_SQL_EXECUTION_MODE"] = "isolated"
    policy = _policy()
    health = WorkerHealth()
    server = health.serve(int(os.getenv("ARENA_WORKER_HEALTH_PORT", "9091")))
    # A real synthetic query proves image/profile/daemon availability at boot.
    probe = run_sql(policy, {"mission": {"table": "probe", "columns": [
        {"name": "value", "type": "INTEGER"}]}, "rows": [[1]], "sql": "SELECT value FROM probe"})
    if probe != {"columns": ["value"], "rows": [[1]]}:
        raise RuntimeError("Arena sandbox readiness probe failed.")
    record_status('ONLINE')
    last_heartbeat = time.monotonic()
    running = True
    def stop(*_):
        nonlocal running
        running = False
    signal.signal(signal.SIGINT, stop)
    signal.signal(signal.SIGTERM, stop)
    while running:
        try:
            sweep_expired(policy)
            if not work_once():
                time.sleep(1)
            health.update(True)
            if time.monotonic() - last_heartbeat >= 20:
                record_status('ONLINE')
                last_heartbeat = time.monotonic()
        except Exception:
            health.update(False)
            try:
                record_status('OFFLINE')
            except Exception:
                pass
            logging.getLogger("pylake.arena.worker").error("Worker iteration failed; leased work will recover.")
            time.sleep(2)
    health.update(False)
    record_status('SHUTDOWN')
    server.shutdown()
    server.server_close()


if __name__ == "__main__":
    main()
