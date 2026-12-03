import os
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from clerk_sessions import bearer
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from app.core.db import SessionLocal
from app.main import app
from app.models.entities import WorkerHeartbeat

pytestmark = pytest.mark.skipif(
    os.getenv("PYLAKE_TEST_POSTGRES") != "1",
    reason="PostgreSQL integration is enabled only in the integration job",
)


def test_postgres_connectivity_and_migration_head():
    database_url = os.environ["DATABASE_URL"]
    assert database_url.startswith("postgresql")
    engine = create_engine(database_url)

    try:
        with engine.connect() as connection:
            version = connection.scalar(text("SELECT version()"))
            assert version and "PostgreSQL" in version

            migration_context = MigrationContext.configure(connection)
            current_heads = set(migration_context.get_current_heads())
            expected_heads = set(
                ScriptDirectory.from_config(Config("alembic.ini")).get_heads()
            )
            assert current_heads == expected_heads
    finally:
        engine.dispose()


def test_postgres_workspace_isolation_and_readiness_recovery():
    owner_headers = bearer(f"owner-{uuid4()}@integration.example")
    other_headers = bearer(f"other-{uuid4()}@integration.example")
    worker_id = f"integration-{uuid4()}"

    with TestClient(app) as client:
        assert client.get("/api/v1/auth/me", headers=owner_headers).status_code == 200
        assert client.get("/api/v1/auth/me", headers=other_headers).status_code == 200
        workspace = client.post(
            "/api/v1/workspaces",
            headers=owner_headers,
            json={"name": "PostgreSQL integration", "slug": f"pg-{uuid4().hex}"},
        )
        assert workspace.status_code == 201, workspace.text

        forbidden = client.get(
            f"/api/v1/workspaces/{workspace.json()['id']}",
            headers=other_headers,
        )
        assert forbidden.status_code == 404

        with SessionLocal() as db:
            db.add(
                WorkerHeartbeat(
                    worker_id=worker_id,
                    last_seen_at=datetime.now(UTC).replace(tzinfo=None)
                    - timedelta(hours=1),
                    status="ONLINE",
                )
            )
            db.commit()

        stale = client.get("/api/v1/health/ready")
        assert stale.status_code == 503
        assert stale.json()["detail"]["checks"]["worker"] == "stale"

        try:
            with SessionLocal() as db:
                heartbeat = (
                    db.query(WorkerHeartbeat).filter_by(worker_id=worker_id).one()
                )
                heartbeat.last_seen_at = datetime.now(UTC).replace(tzinfo=None)
                db.commit()

            recovered = client.get("/api/v1/health/ready")
            assert recovered.status_code == 200, recovered.text
        finally:
            with SessionLocal() as db:
                heartbeat = (
                    db.query(WorkerHeartbeat)
                    .filter_by(worker_id=worker_id)
                    .one_or_none()
                )
                if heartbeat is not None:
                    db.delete(heartbeat)
                    db.commit()
