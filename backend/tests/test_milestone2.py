import tempfile
from pathlib import Path
from datetime import datetime, timezone

from clerk_sessions import current_headers, provision, sign_in

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.db import Base, get_db
from app.main import app


@pytest.fixture()
def client():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(bind=engine)

    def override_db():
        with TestingSession() as session:
            yield session

    app.dependency_overrides[get_db] = override_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def test_cross_user_access_and_workspace_ownership(client: TestClient):
    provision(client, "owner@example.com")
    assert sign_in(client, "owner@example.com").status_code == 200
    headers = current_headers(client)

    created = client.post("/api/v1/workspaces", json={
        "name": "Analytics",
        "slug": "analytics",
        "description": "Production analytics",
    }, headers=headers)
    assert created.status_code == 201
    workspace_id = created.json()["id"]

    assert len(client.get("/api/v1/workspaces").json()) == 1
    assert client.get(f"/api/v1/workspaces/{workspace_id}", headers=headers).status_code == 200

    client.headers.pop("Authorization", None)
    provision(client, "other@example.com")
    sign_in(client, "other@example.com")
    assert client.get(f"/api/v1/workspaces/{workspace_id}", headers=current_headers(client)).status_code == 404

    assert client.delete(f"/api/v1/workspaces/{workspace_id}", headers=current_headers(client)).status_code == 404


def test_viewer_editor_admin_permissions_and_owner_deletion(client: TestClient):
    provision(client, "owner@example.com")
    sign_in(client, "owner@example.com")
    owner_headers = current_headers(client)
    workspace = client.post("/api/v1/workspaces", json={"name": "Team", "slug": "team"}, headers=owner_headers)
    workspace_id = workspace.json()["id"]

    for email, role in [
        ("viewer@example.com", "VIEWER"),
        ("editor@example.com", "EDITOR"),
        ("admin@example.com", "ADMIN"),
    ]:
        provision(client, email)

    for email, role in [
        ("viewer@example.com", "VIEWER"),
        ("editor@example.com", "EDITOR"),
        ("admin@example.com", "ADMIN"),
    ]:
        response = client.post(
            f"/api/v1/workspaces/{workspace_id}/members",
            json={"email": email, "role": role},
            headers=owner_headers,
        )
        assert response.status_code == 201

    client.headers.pop("Authorization", None)

    sign_in(client, "viewer@example.com")
    viewer_headers = current_headers(client)
    assert client.patch(
        f"/api/v1/workspaces/{workspace_id}",
        json={"name": "Changed"},
        headers=viewer_headers,
    ).status_code == 403
    client.headers.pop("Authorization", None)

    sign_in(client, "editor@example.com")
    editor_headers = current_headers(client)
    assert client.patch(
        f"/api/v1/workspaces/{workspace_id}",
        json={"name": "Changed"},
        headers=editor_headers,
    ).status_code == 403
    client.headers.pop("Authorization", None)

    sign_in(client, "admin@example.com")
    admin_headers = current_headers(client)
    assert client.patch(
        f"/api/v1/workspaces/{workspace_id}",
        json={"name": "Admin change"},
        headers=admin_headers,
    ).status_code == 200
    client.headers.pop("Authorization", None)

    sign_in(client, "owner@example.com")
    owner_headers = current_headers(client)
    assert client.delete(f"/api/v1/workspaces/{workspace_id}", headers=owner_headers).status_code == 204


def test_unauthenticated_access(client: TestClient):
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/workspaces").status_code == 401
    assert client.post("/api/v1/workspaces", json={"name": "X", "slug": "x"}).status_code == 401
