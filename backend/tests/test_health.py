from fastapi.testclient import TestClient

from app.main import app
from app.core.db import Base

client = TestClient(app)


def test_health_endpoint() -> None:
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "pylake-backend"}


def test_application_startup_does_not_create_schema(monkeypatch) -> None:
    def fail_create_all(*args, **kwargs):
        raise AssertionError("Application startup must not substitute for Alembic migrations")

    monkeypatch.setattr(Base.metadata, "create_all", fail_create_all)

    with TestClient(app):
        pass
