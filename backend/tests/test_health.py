from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from app.api.v1 import health
from app.core.db import Base
from app.main import app
from app.models.entities import WorkerHeartbeat

client = TestClient(app)

@pytest.fixture
def ready_client(monkeypatch, tmp_path):
    database_url = f"sqlite:///{(tmp_path / 'ready.sqlite').as_posix()}"
    test_engine = create_engine(
        database_url, connect_args={"check_same_thread": False}
    )
    Base.metadata.create_all(test_engine)
    with test_engine.begin() as connection:
        connection.execute(
            text(
                "CREATE TABLE alembic_version "
                "(version_num VARCHAR(32) NOT NULL PRIMARY KEY)"
            )
        )
        connection.execute(
            text("INSERT INTO alembic_version (version_num) VALUES (:revision)"),
            {"revision": health.HEAD_REVISION},
        )
    sessions = sessionmaker(bind=test_engine, autoflush=False, autocommit=False)
    with sessions() as db:
        db.add(
            WorkerHeartbeat(
                worker_id="test-worker",
                last_seen_at=datetime.now(timezone.utc).replace(tzinfo=None),
                status="ONLINE",
            )
        )
        db.commit()
    monkeypatch.setattr(health, "engine", test_engine)
    monkeypatch.setattr(health, "SessionLocal", sessions)
    monkeypatch.setattr(
        health, "get_storage", lambda: SimpleNamespace(healthcheck=lambda: True)
    )
    try:
        with TestClient(app) as test_client:
            yield test_client, test_engine, sessions
    finally:
        test_engine.dispose()


def test_health_endpoint() -> None:
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "pylake-backend"}


def test_liveness_is_independent_of_dependencies(ready_client, monkeypatch):
    test_client, _, _ = ready_client
    monkeypatch.setattr(
        health,
        "get_storage",
        lambda: pytest.fail("liveness must not probe dependencies"),
    )
    assert test_client.get("/api/v1/health/live").status_code == 200


def test_readiness_requires_database_storage_migrations_and_worker(ready_client):
    test_client, _, _ = ready_client
    response = test_client.get("/api/v1/health/ready")
    assert response.status_code == 200
    assert set(response.json()["checks"].values()) == {"ok"}


def test_readiness_rejects_an_outdated_migration(ready_client):
    test_client, test_engine, _ = ready_client
    with test_engine.begin() as connection:
        connection.execute(
            text("UPDATE alembic_version SET version_num = :revision"),
            {"revision": "20261203_0017"},
        )
    response = test_client.get("/api/v1/health/ready")
    assert response.status_code == 503
    assert response.json()["detail"]["checks"]["migrations"] == "required"


def test_readiness_rejects_stale_worker_and_unavailable_storage(
    ready_client, monkeypatch
):
    test_client, _, sessions = ready_client
    with sessions() as db:
        worker = db.query(WorkerHeartbeat).one()
        worker.last_seen_at = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(
            seconds=3600
        )
        db.commit()
    monkeypatch.setattr(
        health, "get_storage", lambda: SimpleNamespace(healthcheck=lambda: False)
    )
    response = test_client.get("/api/v1/health/ready")
    assert response.status_code == 503
    assert response.json()["detail"]["checks"]["worker"] == "stale"
    assert response.json()["detail"]["checks"]["storage"] == "unavailable"
