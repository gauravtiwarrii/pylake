"""The worker must let a serverless database sleep without missing work."""
import importlib
import signal
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import worker
from app.core.config import Settings, get_settings
from app.core.db import Base, get_db
from app.main import app
from app.models.entities import PipelineRun, PipelineSchedule, RunStatus, WorkerHeartbeat

IDLE = 900


@pytest.fixture
def sessions(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False)
    monkeypatch.setattr(worker, "SessionLocal", factory)
    settings = Settings(_env_file=None, app_env="production")
    monkeypatch.setattr(worker, "get_settings", lambda: settings)
    return factory


def add(factory, *rows):
    with factory() as db:
        db.add_all(rows)
        db.commit()


def run(**values):
    return PipelineRun(pipeline_id=uuid.uuid4(), workspace_id=uuid.uuid4(), **values)


def schedule(next_run_at, zone="UTC", enabled=True):
    return PipelineSchedule(pipeline_id=uuid.uuid4(), workspace_id=uuid.uuid4(), cron_expression="0 * * * *",
                            timezone=zone, enabled=enabled, next_run_at=next_run_at)


def test_idle_checks_are_on_only_in_production_unless_configured():
    def idle(**values):
        return Settings(_env_file=None, **values).worker_idle_poll_seconds
    assert idle(app_env="production") == IDLE
    assert idle(app_env="local") == 2
    assert idle(app_env="local", pipeline_worker_idle_poll_seconds=600) == 600
    assert idle(app_env="production", pipeline_worker_idle_poll_seconds=0) == 2


def test_waits_short_while_busy_and_long_when_quiet(sessions):
    assert worker._next_wait(10) == 2
    assert worker._next_wait(299) == 2
    assert worker._next_wait(300) == IDLE


def test_wakes_for_a_schedule_in_its_own_time_zone(sessions):
    from zoneinfo import ZoneInfo
    local = datetime.now(ZoneInfo("Asia/Kolkata")).replace(tzinfo=None) + timedelta(seconds=240)
    add(sessions, schedule(local, "Asia/Kolkata"))
    assert 230 < worker._next_wait(1000) <= 240


def test_ignores_schedules_that_cannot_run(sessions):
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    add(sessions, schedule(now + timedelta(seconds=60), enabled=False), schedule(now, "Not/AZone"), schedule(None))
    assert worker._next_wait(1000) == IDLE


def test_wakes_for_an_automatic_retry(sessions):
    add(sessions, run(status=RunStatus.QUEUED, retry_after=datetime.now(timezone.utc) + timedelta(seconds=120)))
    assert 110 < worker._next_wait(1000) <= 120


def test_does_not_sleep_past_a_run_queued_a_moment_ago(sessions):
    add(sessions, run(status=RunStatus.QUEUED))
    assert worker._next_wait(1000) == 2


def test_wakes_to_recover_a_run_whose_worker_disappeared(sessions):
    add(sessions, run(status=RunStatus.RUNNING, claimed_at=datetime.now(timezone.utc) - timedelta(seconds=100)))
    assert 190 < worker._next_wait(1000) <= 200


def test_finished_runs_do_not_keep_it_awake(sessions):
    add(sessions, run(status=RunStatus.SUCCEEDED), run(status=RunStatus.FAILED))
    assert worker._next_wait(1000) == IDLE


def test_a_stop_signal_interrupts_a_long_wait_and_reports_sleeping(sessions, monkeypatch):
    seen = []
    monkeypatch.setattr(signal, "signal", lambda *args: None)
    monkeypatch.setattr(worker, "running", True)
    monkeypatch.setattr(worker, "_stop", threading.Event())
    monkeypatch.setattr(worker, "claim_next_job", lambda worker_id: None)
    monkeypatch.setattr(worker, "_next_wait", lambda quiet: IDLE)
    disposed = []
    monkeypatch.setattr(worker, "engine", SimpleNamespace(dispose=lambda: disposed.append(True)))

    def stop():
        deadline = time.monotonic() + 5
        while not disposed and time.monotonic() < deadline:
            time.sleep(0.01)
        with sessions() as db:
            seen.extend(row.status for row in db.query(WorkerHeartbeat).all())
        worker.handle_shutdown(signal.SIGTERM, None)

    thread = threading.Thread(target=stop)
    started = time.monotonic()
    thread.start()
    worker.main()
    thread.join()
    assert time.monotonic() - started < 10
    assert seen == ["SLEEPING"]
    with sessions() as db:
        assert db.query(WorkerHeartbeat).one().status == "SHUTDOWN"


@pytest.mark.parametrize("module", ["observability", "pipelines"])
def test_a_sleeping_worker_is_not_reported_as_gone(sessions, monkeypatch, module):
    api = importlib.import_module(f"app.api.v1.{module}")
    monkeypatch.setattr(api, "require_role", lambda *args: None)
    # Both files read the shared settings object, so change it rather than the import.
    monkeypatch.setattr(get_settings(), "pipeline_worker_idle_poll_seconds", IDLE)

    def ago(seconds):
        return datetime.now(timezone.utc) - timedelta(seconds=seconds)

    add(sessions,
        WorkerHeartbeat(worker_id="asleep", status="SLEEPING", last_seen_at=ago(800)),
        WorkerHeartbeat(worker_id="lost-asleep", status="SLEEPING", last_seen_at=ago(1100)),
        WorkerHeartbeat(worker_id="awake", status="ONLINE", last_seen_at=ago(5)),
        WorkerHeartbeat(worker_id="lost", status="ONLINE", last_seen_at=ago(800)))
    with sessions() as db:
        body = api.worker_health(uuid.uuid4(), db=db, user=None)
    assert {item["worker_id"]: item["status"] for item in body["workers"]} == {
        "asleep": "SLEEPING", "lost-asleep": "STALE", "awake": "ONLINE", "lost": "STALE"}


def test_database_health_reports_an_outage_without_details(sessions):
    class Broken:
        def execute(self, statement):
            raise OperationalError("SELECT 1", {}, Exception("exceeded the quota on db.internal.example"))

    client = TestClient(app)
    try:
        app.dependency_overrides[get_db] = lambda: Broken()
        failed = client.get("/api/v1/health/database")
        assert client.get("/api/v1/health").status_code == 200
        with sessions() as db:
            app.dependency_overrides[get_db] = lambda: db
            healthy = client.get("/api/v1/health/database")
    finally:
        app.dependency_overrides.pop(get_db, None)
    assert failed.status_code == 503
    assert failed.json() == {"status": "unavailable", "database": "unavailable"}
    assert healthy.json() == {"status": "ok", "database": "ok"}
