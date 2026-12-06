from datetime import timedelta
from uuid import UUID

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session
from test_arena_integrity import start

from app.arena.lab_broker import (
    LabCleanupFailed,
    LabOwnershipError,
    LabQuotaExceeded,
    _capacity_lock,
    expire_labs,
    release_lab,
    reserve_lab,
)
from app.arena.models import ArenaAttempt, ArenaLabEvent, ArenaLabLease
from app.core.config import get_settings
from app.models.entities import utcnow

pytest_plugins = ("test_arena_integrity",)


def _attempt(db, url):
    return db.get(ArenaAttempt, UUID(url.rsplit("/", 1)[-1]))


def test_lab_lease_ownership_quota_and_cleanup(client):
    first = start(client)
    second = start(client)
    cleaned = []
    with client.arena_factory() as db:
        attempt = _attempt(db, first)
        other = _attempt(db, second)
        with pytest.raises(LabOwnershipError):
            reserve_lab(db, user_id=UUID(int=0), attempt_id=attempt.id)
        lease = reserve_lab(db, user_id=attempt.user_id, attempt_id=attempt.id)
        assert lease.namespace.startswith("pylake-lab-")
        with pytest.raises(LabQuotaExceeded):
            reserve_lab(db, user_id=attempt.user_id, attempt_id=attempt.id)
        with pytest.raises(LabQuotaExceeded):
            reserve_lab(db, user_id=attempt.user_id, attempt_id=other.id)
        db.commit()
        lease_id, user_id, token, namespace = lease.id, lease.user_id, lease.claim_token, lease.namespace
    with client.arena_factory() as db:
        with pytest.raises(LabOwnershipError):
            release_lab(db, lease_id=lease_id, user_id=UUID(int=0), claim_token=token,
                        cleanup=cleaned.append)
        with pytest.raises(LabOwnershipError):
            release_lab(db, lease_id=lease_id, user_id=user_id, claim_token="wrong",
                        cleanup=cleaned.append)
        assert not cleaned
        assert release_lab(db, lease_id=lease_id, user_id=user_id, claim_token=token,
                           cleanup=cleaned.append)
        db.commit()
        assert not release_lab(db, lease_id=lease_id, user_id=user_id, claim_token=token,
                               cleanup=cleaned.append)
    assert cleaned == [namespace]
    with client.arena_factory() as db:
        assert [event.kind for event in db.query(ArenaLabEvent).order_by(ArenaLabEvent.created_at).all()] == [
            "RESERVED", "RELEASED"]


def test_expiry_keeps_lease_active_if_cleanup_fails(client):
    url = start(client)
    with client.arena_factory() as db:
        attempt = _attempt(db, url)
        lease = reserve_lab(db, user_id=attempt.user_id, attempt_id=attempt.id)
        lease.expires_at = utcnow() - timedelta(seconds=1)
        db.commit()
        lease_id = lease.id
    with client.arena_factory() as db:
        assert expire_labs(db, cleanup=lambda _: (_ for _ in ()).throw(OSError("private"))) == 0
        db.commit()
        assert db.get(ArenaLabLease, lease_id).status == "ACTIVE"
        assert expire_labs(db, cleanup=lambda _: None) == 1
        db.commit()
        assert db.get(ArenaLabLease, lease_id).status == "CLOSED"
        assert [event.kind for event in db.query(ArenaLabEvent).all()] == [
            "RESERVED", "CLEANUP_FAILED", "EXPIRED"]


def test_lease_cleanup_failure_does_not_free_quota(client):
    first = start(client)
    second = start(client)
    with client.arena_factory() as db:
        a = _attempt(db, first)
        b = _attempt(db, second)
        lease = reserve_lab(db, user_id=a.user_id, attempt_id=a.id)
        db.commit()
        with pytest.raises(LabCleanupFailed, match="lease remains active") as failed:
            release_lab(db, lease_id=lease.id, user_id=a.user_id, claim_token=lease.claim_token,
                        cleanup=lambda _: (_ for _ in ()).throw(OSError("private detail")))
        assert "private detail" not in str(failed.value)
        db.commit()
        assert sorted(event.kind for event in db.query(ArenaLabEvent).filter_by(lease_id=lease.id)) == [
            "CLEANUP_FAILED", "RESERVED",
        ]
        assert db.get(ArenaLabLease, lease.id).status == "ACTIVE"
        with pytest.raises(LabQuotaExceeded):
            reserve_lab(db, user_id=b.user_id, attempt_id=b.id)


def test_production_reservation_rejected_before_database_writes(client, monkeypatch):
    url = start(client)
    with client.arena_factory() as db:
        attempt = _attempt(db, url)
        monkeypatch.setattr(get_settings(), "app_env", "production")
        with pytest.raises(RuntimeError, match="reviewed production lab sandbox"):
            reserve_lab(db, user_id=attempt.user_id, attempt_id=attempt.id)
        assert db.query(ArenaLabLease).count() == 0
        assert db.query(ArenaLabEvent).count() == 0


def test_finished_attempt_cleanup_releases_quota_only_after_success(client):
    first = start(client)
    second = start(client)
    cleaned = []
    with client.arena_factory() as db:
        attempt = _attempt(db, first)
        lease = reserve_lab(db, user_id=attempt.user_id, attempt_id=attempt.id)
        lease_id, namespace = lease.id, lease.namespace
        attempt.status = "COMPLETED"
        db.commit()

    with client.arena_factory() as db:
        second_attempt = _attempt(db, second)
        assert expire_labs(db, cleanup=lambda _: (_ for _ in ()).throw(OSError("cleanup failed"))) == 0
        db.commit()
        assert db.get(ArenaLabLease, lease_id).status == "ACTIVE"
        with pytest.raises(LabQuotaExceeded):
            reserve_lab(db, user_id=second_attempt.user_id, attempt_id=second_attempt.id)
        assert expire_labs(db, cleanup=cleaned.append) == 1
        db.commit()
        assert db.get(ArenaLabLease, lease_id).status == "CLOSED"
        assert reserve_lab(db, user_id=second_attempt.user_id, attempt_id=second_attempt.id)
        db.commit()

    assert cleaned == [namespace]
    with client.arena_factory() as db:
        events = (db.query(ArenaLabEvent).filter_by(lease_id=lease_id)
                  .order_by(ArenaLabEvent.created_at).all())
        assert [event.kind for event in events] == [
            "RESERVED", "CLEANUP_FAILED", "ATTEMPT_FINISHED"]


def test_sqlite_capacity_lock_survives_prior_read_and_serializes_sessions(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'leases.db'}", connect_args={"timeout": 0.1})
    try:
        with Session(engine) as first, Session(engine) as second:
            first.execute(text("SELECT 1"))
            second.execute(text("SELECT 1"))
            _capacity_lock(first)
            _capacity_lock(first)
            with pytest.raises(OperationalError, match="database is locked"):
                _capacity_lock(second)
            second.rollback()
            first.commit()
            _capacity_lock(second)
    finally:
        engine.dispose()
