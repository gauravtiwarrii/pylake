"""Stage 1 Clerk dual-run migration tests.

Covers three required assertions:
(a) The existing cookie-based auth flow is completely unchanged end-to-end.
(b) The new clerk_user_id column exists on the users table, is nullable, and
    does not break existing user creation (NULL is the default).
(c) A request with neither a valid pylake_session cookie nor a valid Clerk token
    is correctly rejected with 401.

Additionally tests the dual-run path itself:
(d) A request with a valid Clerk JWT and a matching local user (clerk_user_id set)
    succeeds — using a monkeypatched verify_clerk_token to avoid needing real keys.
(e) A valid Clerk JWT whose sub does not match any local clerk_user_id is rejected
    with 401 (Stage 1 does NOT auto-create users).
(f) Clerk verification short-circuits gracefully when the backend returns None
    (Clerk not configured), leaving cookie auth as the only active path.
"""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from unittest.mock import patch

from app.core.db import Base, get_db
from app.main import app


# ---------------------------------------------------------------------------
# Shared fixtures
# ---------------------------------------------------------------------------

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


@pytest.fixture()
def db_engine():
    """Bare engine + session for direct schema inspection."""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    yield engine
    Base.metadata.drop_all(bind=engine)


def _register(client: TestClient, email: str, name: str = "Test User"):
    return client.post("/api/v1/auth/register", json={
        "email": email,
        "password": "a-secure-password-long",
        "full_name": name,
    })


def _login(client: TestClient, email: str):
    return client.post("/api/v1/auth/login", json={
        "email": email,
        "password": "a-secure-password-long",
    })


def _csrf(client: TestClient) -> dict[str, str]:
    token = client.cookies.get("pylake_csrf")
    return {"X-CSRF-Token": token} if token else {}


# ---------------------------------------------------------------------------
# (a) Existing cookie-based auth — full end-to-end, unchanged
# ---------------------------------------------------------------------------

class TestExistingCookieAuthUnchanged:
    """Every behaviour that existed before Stage 1 must still work identically."""

    def test_register_login_me_logout_cycle(self, client):
        r = _register(client, "user@example.com")
        assert r.status_code == 201
        body = r.json()
        assert body["email"] == "user@example.com"
        # Sensitive fields must never leak
        assert "hashed_password" not in body
        assert "clerk_user_id" not in body

        assert _login(client, "user@example.com").status_code == 200
        assert client.cookies.get("pylake_session") is not None
        assert client.cookies.get("pylake_csrf") is not None

        me = client.get("/api/v1/auth/me")
        assert me.status_code == 200
        assert me.json()["email"] == "user@example.com"

        logout = client.post("/api/v1/auth/logout", headers=_csrf(client))
        assert logout.status_code == 204

        assert client.get("/api/v1/auth/me").status_code == 401

    def test_bad_password_rejected(self, client):
        _register(client, "user@example.com")
        r = client.post("/api/v1/auth/login", json={
            "email": "user@example.com",
            "password": "wrong-password",
        })
        assert r.status_code == 401

    def test_duplicate_registration_rejected(self, client):
        _register(client, "user@example.com")
        r = _register(client, "user@example.com")
        assert r.status_code == 409

    def test_csrf_missing_token_rejected(self, client):
        _register(client, "user@example.com")
        _login(client, "user@example.com")
        r = client.post("/api/v1/workspaces", json={"name": "X", "slug": "x"})
        assert r.status_code == 403

    def test_csrf_invalid_token_rejected(self, client):
        _register(client, "user@example.com")
        _login(client, "user@example.com")
        r = client.post(
            "/api/v1/workspaces",
            json={"name": "X", "slug": "x"},
            headers={"X-CSRF-Token": "not-the-real-token"},
        )
        assert r.status_code == 403

    def test_valid_csrf_mutation_allowed(self, client):
        _register(client, "user@example.com")
        _login(client, "user@example.com")
        r = client.post(
            "/api/v1/workspaces",
            json={"name": "My WS", "slug": "my-ws"},
            headers=_csrf(client),
        )
        assert r.status_code == 201

    def test_authenticated_workspace_list(self, client):
        _register(client, "user@example.com")
        _login(client, "user@example.com")
        r = client.get("/api/v1/workspaces")
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_session_invalidated_after_logout(self, client):
        _register(client, "user@example.com")
        _login(client, "user@example.com")
        client.post("/api/v1/auth/logout", headers=_csrf(client))
        # Protected endpoint must reject after logout
        assert client.get("/api/v1/workspaces").status_code == 401


# ---------------------------------------------------------------------------
# (b) clerk_user_id column — schema and NULL default
# ---------------------------------------------------------------------------

class TestClerkUserIdColumn:

    def test_column_exists_in_users_table(self, db_engine):
        inspector = inspect(db_engine)
        columns = {c["name"]: c for c in inspector.get_columns("users")}
        assert "clerk_user_id" in columns, (
            "clerk_user_id column missing from users table"
        )

    def test_column_is_nullable(self, db_engine):
        inspector = inspect(db_engine)
        columns = {c["name"]: c for c in inspector.get_columns("users")}
        col = columns["clerk_user_id"]
        assert col["nullable"] is True, (
            f"clerk_user_id should be nullable but got nullable={col['nullable']}"
        )

    def test_existing_user_creation_still_works_clerk_id_is_null(self, client):
        r = _register(client, "noclerk@example.com")
        assert r.status_code == 201
        # UserResponse schema does not expose clerk_user_id — that's correct.
        # We verify the row was created without error; the column defaults to NULL.

    def test_new_user_row_has_null_clerk_user_id(self, db_engine):
        from sqlalchemy.orm import sessionmaker as sm
        Session = sm(bind=db_engine)
        with Session() as session:
            # Insert a user directly to verify the NULL default
            session.execute(text(
                "INSERT INTO users (id, email, hashed_password, full_name, is_active) "
                "VALUES ('00000000-0000-0000-0000-000000000001', "
                "'direct@example.com', 'hash', 'Direct User', 1)"
            ))
            session.commit()
            row = session.execute(
                text("SELECT clerk_user_id FROM users WHERE email = 'direct@example.com'")
            ).fetchone()
        assert row is not None
        assert row[0] is None

    def test_clerk_user_id_can_be_set(self, db_engine):
        from sqlalchemy.orm import sessionmaker as sm
        Session = sm(bind=db_engine)
        with Session() as session:
            session.execute(text(
                "INSERT INTO users (id, email, hashed_password, full_name, is_active, clerk_user_id) "
                "VALUES ('00000000-0000-0000-0000-000000000002', "
                "'clerk@example.com', 'hash', 'Clerk User', 1, 'user_abc123')"
            ))
            session.commit()
            row = session.execute(
                text("SELECT clerk_user_id FROM users WHERE email = 'clerk@example.com'")
            ).fetchone()
        assert row[0] == "user_abc123"


# ---------------------------------------------------------------------------
# (c) No valid session and no valid Clerk token → 401
# ---------------------------------------------------------------------------

class TestNoAuthRejected:

    def test_no_cookie_no_bearer_me_401(self, client):
        r = client.get("/api/v1/auth/me")
        assert r.status_code == 401

    def test_no_cookie_no_bearer_workspaces_401(self, client):
        r = client.get("/api/v1/workspaces")
        assert r.status_code == 401

    def test_no_cookie_invalid_bearer_401(self, client):
        r = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": "Bearer not.a.valid.jwt"},
        )
        assert r.status_code == 401

    def test_no_cookie_malformed_bearer_401(self, client):
        # Bearer present but not a JWT (no dots)
        r = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": "Bearer totallynotajwt"},
        )
        assert r.status_code == 401

    def test_expired_session_cookie_401(self, client):
        from datetime import datetime, timezone, timedelta
        from app.models.entities import User, AuthSession
        from app.core.security import sha256, hash_password
        import uuid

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

        raw_token = "expired-session-token-value"
        with TestingSession() as session:
            user = User(
                id=uuid.uuid4(),
                email="exp@example.com",
                hashed_password=hash_password("test-password-long"),
                full_name="Exp User",
            )
            session.add(user)
            session.flush()
            auth_session = AuthSession(
                user_id=user.id,
                token_hash=sha256(raw_token),
                csrf_token_hash=sha256("csrf-token"),
                expires_at=datetime.now(timezone.utc) - timedelta(hours=1),
            )
            session.add(auth_session)
            session.commit()

        with TestClient(app) as c:
            c.cookies.set("pylake_session", raw_token)
            r = c.get("/api/v1/auth/me")
            assert r.status_code == 401

        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=engine)


# ---------------------------------------------------------------------------
# (d) Clerk JWT path — valid token, matching local user → 200
# ---------------------------------------------------------------------------

class TestClerkJwtPath:

    def test_valid_clerk_jwt_with_linked_user_succeeds(self, client):
        """When verify_clerk_token returns a sub that matches a local user's
        clerk_user_id, the request should be authenticated."""
        # Register a user via the normal path first
        _register(client, "clerklinked@example.com", name="Clerk Linked")
        # We need to set clerk_user_id on the user; do it via the DB override
        # by grabbing the session from the override.
        engine_ref = {}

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
        engine_ref["engine"] = engine

        # Create user with clerk_user_id directly
        from app.models.entities import User
        from app.core.security import hash_password
        import uuid

        clerk_sub = "user_stage1test"
        with TestingSession() as session:
            user = User(
                id=uuid.uuid4(),
                email="clerklinked@example.com",
                hashed_password=hash_password("not-used-directly"),
                full_name="Clerk Linked",
                clerk_user_id=clerk_sub,
            )
            session.add(user)
            session.commit()

        # Monkeypatch verify_clerk_token to return the sub without real keys
        with patch(
            "app.api.dependencies.verify_clerk_token",
            return_value=clerk_sub,
        ):
            with TestClient(app) as c:
                r = c.get(
                    "/api/v1/auth/me",
                    headers={"Authorization": "Bearer fake.jwt.token"},
                )
            assert r.status_code == 200
            assert r.json()["email"] == "clerklinked@example.com"

        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=engine)

    def test_clerk_jwt_no_matching_local_user_is_401(self, client):
        """Stage 1: valid Clerk token but no local User with that clerk_user_id
        must return 401 — not auto-create a user."""
        with patch(
            "app.api.dependencies.verify_clerk_token",
            return_value="user_does_not_exist_yet",
        ):
            r = client.get(
                "/api/v1/auth/me",
                headers={"Authorization": "Bearer fake.jwt.token"},
            )
        assert r.status_code == 401

    def test_clerk_not_configured_falls_back_to_cookie_rejection(self, client):
        """When verify_clerk_token returns None (Clerk not configured), a request
        with no cookie and a Bearer token is still rejected with 401."""
        with patch(
            "app.api.dependencies.verify_clerk_token",
            return_value=None,
        ):
            r = client.get(
                "/api/v1/auth/me",
                headers={"Authorization": "Bearer fake.jwt.token"},
            )
        assert r.status_code == 401

    def test_cookie_path_takes_priority_over_bearer(self, client):
        """If a valid pylake_session cookie is present, Clerk verification should
        never be called — the cookie path wins."""
        _register(client, "cookiefirst@example.com")
        _login(client, "cookiefirst@example.com")

        verify_mock_called = []

        def mock_verify(token):  # pragma: no cover — must not be called
            verify_mock_called.append(token)
            return "user_should_not_be_called"

        with patch("app.api.dependencies.verify_clerk_token", side_effect=mock_verify):
            r = client.get(
                "/api/v1/auth/me",
                headers={"Authorization": "Bearer fake.jwt.token"},
            )
        # Cookie auth succeeded without calling Clerk
        assert r.status_code == 200
        assert verify_mock_called == [], (
            "verify_clerk_token was called even though a valid cookie was present"
        )
