import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.db import Base, get_db
from app.main import app
from app.models.entities import User
from clerk_sessions import bearer


@pytest.fixture
def auth_db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False},
                           poolclass=StaticPool)
    Base.metadata.create_all(engine)

    def db():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_db] = db
    try:
        with TestClient(app) as client:
            yield client, engine
    finally:
        app.dependency_overrides.pop(get_db)
        engine.dispose()


def test_schema_and_retired_endpoints(auth_db):
    client, engine = auth_db
    assert "auth_sessions" not in inspect(engine).get_table_names()
    assert next(c for c in inspect(engine).get_columns("users") if c["name"] == "clerk_user_id")["nullable"]
    for route in ("register", "login", "logout"):
        assert client.post(f"/api/v1/auth/{route}").status_code == 404
    client.cookies.set("pylake_session", "retired")
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/auth/me", headers={"Authorization": "Bearer invalid"}).status_code == 401


def test_provision_once_and_reject_conflicting_link(auth_db):
    client, engine = auth_db
    email = "owner@example.com"
    first = client.get("/api/v1/auth/me", headers=bearer(email, subject="user_owner"))
    assert first.status_code == 200
    assert "hashed_password" not in first.json()
    assert client.get("/api/v1/auth/me", headers=bearer(email, subject="user_other")).status_code == 401
    again = client.get("/api/v1/auth/me", headers=bearer(email, subject="user_owner"))
    assert again.json()["id"] == first.json()["id"]
    with Session(engine) as db:
        assert db.query(User).one().clerk_user_id == "user_owner"


def test_link_existing_unclaimed_account(auth_db):
    client, engine = auth_db
    email = "invited@example.com"
    with Session(engine) as db:
        existing = User(email=email, full_name="Invited", hashed_password="retired")
        db.add(existing)
        db.commit()
        original = str(existing.id)
    response = client.get("/api/v1/auth/me", headers=bearer(email))
    assert response.status_code == 200
    assert response.json()["id"] == original
    with Session(engine) as db:
        assert db.query(User).one().clerk_user_id == "user_" + email
