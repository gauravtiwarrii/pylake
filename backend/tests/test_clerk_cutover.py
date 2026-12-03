import asyncio
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier
from uuid import uuid4

import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from starlette.requests import Request

from app.api.dependencies import get_current_user
from app.core.config import get_settings
from app.core.db import Base, get_db
from app import main as app_module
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


def test_production_requires_issuer_and_authorized_party_and_skips_create_all(monkeypatch):
    settings = app_module.settings
    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(settings, "clerk_secret_key", "configured")
    monkeypatch.setattr(settings, "clerk_jwks_url", "")
    monkeypatch.setattr(settings, "cors_origins", "https://app.pylake.test")
    monkeypatch.setattr(
        settings, "database_url", "postgresql+psycopg://test:test@localhost/pylake"
    )
    monkeypatch.setattr(settings, "clerk_issuer", "")

    async def start():
        async with app_module.lifespan(app):
            pass

    with pytest.raises(RuntimeError, match="CLERK_ISSUER"):
        asyncio.run(start())

    monkeypatch.setattr(settings, "clerk_issuer", "https://clerk.pylake.test")
    monkeypatch.setattr(settings, "clerk_authorized_party", "")
    with pytest.raises(RuntimeError, match="CLERK_AUTHORIZED_PARTY"):
        asyncio.run(start())

    monkeypatch.setattr(settings, "clerk_authorized_party", "https://app.pylake.test")
    monkeypatch.setattr(settings, "storage_backend", "local")
    with pytest.raises(RuntimeError, match="durable S3-compatible storage"):
        asyncio.run(start())

    monkeypatch.setattr(settings, "storage_backend", "minio")
    monkeypatch.setattr(settings, "storage_endpoint_url", "http://objects.pylake.test")
    monkeypatch.setattr(settings, "minio_access_key", "production-access")
    monkeypatch.setattr(settings, "minio_secret_key", "production-secret")
    with pytest.raises(RuntimeError, match="HTTPS for production object storage"):
        asyncio.run(start())

    monkeypatch.setattr(settings, "storage_endpoint_url", "https://objects.pylake.test")
    monkeypatch.setattr(
        Base.metadata,
        "create_all",
        lambda **_: pytest.fail("production startup must not create database tables"),
    )
    asyncio.run(start())


def test_legacy_auth_migration_preserves_users_and_drops_sessions(tmp_path, monkeypatch):
    database_url = f"sqlite:///{(tmp_path / 'legacy-auth.sqlite').as_posix()}"
    monkeypatch.setattr(get_settings(), "database_url", database_url)
    config = Config(str(Path(__file__).parents[1] / "alembic.ini"))
    command.upgrade(config, "20261203_0017")
    engine = create_engine(database_url)
    user_id = uuid4().hex

    with engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO users (id, email, hashed_password, full_name, is_active) "
                "VALUES (:id, :email, :password, :name, :active)"
            ),
            {
                "id": user_id,
                "email": "legacy@example.com",
                "password": "retired",
                "name": "Legacy",
                "active": True,
            },
        )
        connection.execute(
            text(
                "INSERT INTO auth_sessions "
                "(id, user_id, token_hash, csrf_token_hash, expires_at) "
                "VALUES (:id, :user_id, :token_hash, :csrf_hash, :expires_at)"
            ),
            {
                "id": uuid4().hex,
                "user_id": user_id,
                "token_hash": "a" * 64,
                "csrf_hash": "b" * 64,
                "expires_at": "2099-01-01 00:00:00",
            },
        )

    command.upgrade(config, "20261203_0018")
    assert "auth_sessions" not in inspect(engine).get_table_names()
    with engine.connect() as connection:
        assert connection.scalar(
            text("SELECT email FROM users WHERE id = :id"), {"id": user_id}
        ) == "legacy@example.com"

    command.downgrade(config, "20261203_0017")
    assert "auth_sessions" in inspect(engine).get_table_names()
    with engine.connect() as connection:
        assert connection.scalar(text("SELECT COUNT(*) FROM auth_sessions")) == 0
    engine.dispose()


def test_concurrent_first_sign_in_provisions_one_account(tmp_path):
    database_url = f"sqlite:///{(tmp_path / 'concurrent-auth.sqlite').as_posix()}"
    engine = create_engine(
        database_url, connect_args={"check_same_thread": False, "timeout": 5}
    )
    Base.metadata.create_all(engine)
    token = bearer("race@example.com", subject="user_race")["Authorization"].encode()
    barrier = Barrier(2)

    def resolve_user():
        barrier.wait()
        scope = {
            "type": "http",
            "method": "GET",
            "path": "/api/v1/auth/me",
            "headers": [(b"authorization", token)],
        }
        with Session(engine) as db:
            return get_current_user(Request(scope), db).id

    with ThreadPoolExecutor(max_workers=2) as executor:
        user_ids = list(executor.map(lambda _: resolve_user(), range(2)))
    assert user_ids[0] == user_ids[1]
    with Session(engine) as db:
        assert db.query(User).filter_by(clerk_user_id="user_race").count() == 1
    engine.dispose()


def test_reject_invalid_clerk_claims(auth_db):
    client, _ = auth_db
    for token in (
        bearer(
            "wrong-signature@example.com",
            signer=rsa.generate_private_key(public_exponent=65537, key_size=2048),
        ),
        bearer("wrong-issuer@example.com", issuer="https://attacker.example"),
        bearer("wrong-audience@example.com", audience="another-api"),
        bearer("wrong-party@example.com", authorized_party="https://attacker.example"),
        bearer("missing-party@example.com", authorized_party=None),
        bearer("expired@example.com", expires_in=-1),
    ):
        assert client.get("/api/v1/auth/me", headers=token).status_code == 401


def test_audience_claim_is_rejected_without_expected_audience(auth_db, monkeypatch):
    client, _ = auth_db
    settings = get_settings()
    monkeypatch.setattr(settings, "clerk_audience", "")

    response = client.get(
        "/api/v1/auth/me",
        headers=bearer("unconfigured-audience@example.com"),
    )

    assert response.status_code == 401


def test_unverified_email_and_disabled_account_cannot_authenticate(auth_db):
    client, engine = auth_db
    unverified = client.get(
        "/api/v1/auth/me", headers=bearer("unverified@example.com", email_verified=False)
    )
    assert unverified.status_code == 401

    with Session(engine) as db:
        db.add(
            User(
                email="disabled@example.com",
                full_name="Disabled",
                hashed_password="legacy",
                is_active=False,
            )
        )
        db.commit()
    disabled = client.get(
        "/api/v1/auth/me", headers=bearer("disabled@example.com")
    )
    assert disabled.status_code == 401


def test_jwt_role_claim_does_not_grant_foreign_workspace_access(auth_db):
    client, _ = auth_db
    owner_headers = bearer("owner@example.com")
    owner = client.get("/api/v1/auth/me", headers=owner_headers)
    assert owner.status_code == 200
    workspace = client.post(
        "/api/v1/workspaces",
        headers=owner_headers,
        json={"name": "Private", "slug": "private"},
    )
    assert workspace.status_code == 201

    claimed_admin = bearer("attacker@example.com", role_claim="OWNER")
    response = client.get(
        f"/api/v1/workspaces/{workspace.json()['id']}", headers=claimed_admin
    )
    assert response.status_code == 404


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
