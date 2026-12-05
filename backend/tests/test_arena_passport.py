"""Engineering Passport consent, evidence, isolation, and migration checks."""

import json
from datetime import timedelta
from uuid import UUID

import pytest
from alembic.config import Config
from fastapi import HTTPException, Response
from sqlalchemy import create_engine, text
from test_arena_integrity import save, start

from alembic import command
from app.arena.passport import (
    ShareCreate,
    create_share,
    list_shares,
    my_passport,
    public_passport,
    revoke_share,
)
from app.arena.passport_models import ArenaPassportShare
from app.core.config import get_settings
from app.models.entities import User, utcnow

pytest_plugins = ("test_arena_integrity",)


def _user(db):
    return db.query(User).filter_by(email="integrity@example.com").one()


def test_share_requires_explicit_consent_and_valid_name():
    with pytest.raises(ValueError, match="Explicit consent"):
        ShareCreate(consent=False, display_name="Engineer", expires_in_days=7)
    with pytest.raises(ValueError, match="visible characters"):
        ShareCreate(consent=True, display_name="  ", expires_in_days=7)
    with pytest.raises(ValueError):
        ShareCreate(consent=True, display_name="Engineer", expires_in_days=91)


def test_passport_public_link_is_consent_based_revocable_and_evidence_backed(client):
    attempt = start(client)
    save(client, attempt).raise_for_status()
    assert client.post(attempt + "/submit").json()["result"]["passed"]
    with client.arena_factory() as db:
        user = _user(db)
        response = Response()
        private = my_passport(response=response, db=db, user=user)
        assert response.headers["cache-control"] == "private, no-store"
        assert private["verified_mission_count"] == 1
        share = create_share(ShareCreate(consent=True, display_name="Ada", expires_in_days=7),
                             response=Response(), db=db, user=user)
        assert len(share["token"]) == 64
        assert share["active"]
        stored = db.get(ArenaPassportShare, UUID(str(share["id"])))
        assert share["token"] != stored.token_hash
        stored.display_name = "Mutated"
        with pytest.raises(ValueError, match="immutable"):
            db.commit()
        db.rollback()
        listed = list_shares(response=Response(), db=db, user=user)
        assert listed["total"] == 1
        assert "token" not in json.dumps(listed, default=str)

        public_response = Response()
        public = public_passport(share["token"], response=public_response, db=db)
        assert public_response.headers["cache-control"] == "no-store"
        assert public["display_name"] == "Ada"
        assert public["verified_mission_count"] == 1
        assert public["evidence"][0]["mission_slug"] == "payment-duplicate-audit"
        assert public["evidence"][0]["score"] == 100
        serialized = json.dumps(public, default=str)
        for hidden in ("sql_text", "evaluation_seed", "reference_sql", "protected_cases",
                       "fingerprint", "submission_id", "email", "user_id"):
            assert hidden not in serialized

        revoked = revoke_share(share["id"], response=Response(), db=db, user=user)
        assert revoked["active"] is False
        assert revoke_share(share["id"], response=Response(), db=db, user=user)["revoked_at"] == revoked["revoked_at"]
        with pytest.raises(HTTPException) as error:
            public_passport(share["token"], response=Response(), db=db)
        assert error.value.status_code == 404
        assert my_passport(response=Response(), db=db, user=user)["verified_mission_count"] == 1


def test_passport_owner_scope_expiry_and_link_limit(client, monkeypatch):
    with client.arena_factory() as db:
        user = _user(db)
        other = User(email="passport-other@example.com", full_name="Other",
                     hashed_password="clerk-managed:no-local-password", clerk_user_id="passport-other")
        db.add(other)
        db.commit()
        body = ShareCreate(consent=True, display_name="Engineer", expires_in_days=1)
        shares = [create_share(body, response=Response(), db=db, user=user) for _ in range(5)]
        with pytest.raises(HTTPException) as error:
            create_share(body, response=Response(), db=db, user=user)
        assert error.value.status_code == 409
        assert list_shares(response=Response(), db=db, user=other)["total"] == 0
        with pytest.raises(HTTPException) as error:
            revoke_share(shares[0]["id"], response=Response(), db=db, user=other)
        assert error.value.status_code == 404
        future = utcnow() + timedelta(days=2)
        monkeypatch.setattr("app.arena.passport.utcnow", lambda: future)
        with pytest.raises(HTTPException) as error:
            public_passport(shares[0]["token"], response=Response(), db=db)
        assert error.value.status_code == 404
        assert create_share(body, response=Response(), db=db, user=user)["active"]
        with pytest.raises(HTTPException) as error:
            public_passport("../invalid", response=Response(), db=db)
        assert error.value.status_code == 404


def test_passport_migration_empty_downgrade_and_history_guard(tmp_path, monkeypatch):
    url = f"sqlite:///{tmp_path / 'passport-migration.db'}"
    monkeypatch.setattr(get_settings(), "database_url", url)
    config = Config("alembic.ini")
    command.upgrade(config, "head")
    command.downgrade(config, "20261205_0026")
    command.upgrade(config, "head")
    engine = create_engine(url)
    with engine.begin() as db:
        db.execute(text("""INSERT INTO users (id,email,full_name,hashed_password,created_at,is_active)
            VALUES ('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','pass@example.com','Pass','none',CURRENT_TIMESTAMP,1)"""))
        db.execute(text("""INSERT INTO arena_passport_shares
            (id,user_id,token_hash,display_name,created_at,expires_at)
            VALUES ('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                    'hash','Ada',CURRENT_TIMESTAMP,datetime('now', '+1 day'))"""))
        with pytest.raises(Exception, match="one-way revocation"):
            db.execute(text("UPDATE arena_passport_shares SET display_name='Eve'"))
        db.execute(text("UPDATE arena_passport_shares SET revoked_at=CURRENT_TIMESTAMP"))
        with pytest.raises(Exception, match="one-way revocation"):
            db.execute(text("UPDATE arena_passport_shares SET revoked_at=NULL"))
        with pytest.raises(Exception, match="cannot be deleted"):
            db.execute(text("DELETE FROM arena_passport_shares"))
    with pytest.raises(RuntimeError, match="cannot be downgraded"):
        command.downgrade(config, "20261205_0026")
    engine.dispose()
