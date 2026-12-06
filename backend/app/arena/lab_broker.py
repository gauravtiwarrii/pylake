"""Durable, owner-scoped leases for future disposable Arena labs.

Only an isolated worker may call this broker. It never accepts a workspace ID
or caller-chosen namespace. A lab launcher must enforce the namespace and
container policy before Hard missions can be enabled.
"""
import secrets
from collections.abc import Callable
from datetime import timedelta
from uuid import UUID

from sqlalchemy import or_, select, text
from sqlalchemy.orm import Session

from app.arena.models import ArenaAttempt, ArenaLabEvent, ArenaLabLease
from app.core.config import get_settings
from app.models.entities import utcnow


class LabQuotaExceeded(RuntimeError):
    pass


class LabCleanupFailed(RuntimeError):
    pass


class LabOwnershipError(PermissionError):
    pass


def _capacity_lock(db: Session):
    dialect = db.get_bind().dialect.name
    if dialect == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext('arena-lab-capacity'))"))
    elif dialect == "sqlite":
        # Session.in_transaction() also becomes true after a plain SELECT,
        # before SQLite has acquired any write lock. Acquire the immediate
        # lock once per transaction so concurrent reservations cannot both
        # pass quotas; subsequent reservations in the same transaction reuse it.
        transaction = db.get_transaction()
        if transaction is None or db.info.get("_arena_lab_capacity_lock_tx") is not transaction:
            db.execute(text("BEGIN IMMEDIATE"))
            db.info["_arena_lab_capacity_lock_tx"] = db.get_transaction()
    elif dialect not in {"postgresql", "sqlite"}:
        raise RuntimeError("Arena lab broker requires a transactional database lock.")


def reserve_lab(db: Session, *, user_id: UUID, attempt_id: UUID,
                max_global: int = 20, max_per_user: int = 1,
                ttl_seconds: int = 900) -> ArenaLabLease:
    """Atomically reserve capacity after checking ownership and attempt state.

    The caller commits the transaction. Uncleaned expired leases still consume
    capacity, so a failed cleanup cannot silently free a live namespace.
    """
    if get_settings().app_env.lower() not in {"local", "development", "test"}:
        raise RuntimeError("A reviewed production lab sandbox is required before reserving Arena labs.")
    if not 1 <= ttl_seconds <= 900 or not 1 <= max_global <= 20 or not 1 <= max_per_user <= 2:
        raise ValueError("Arena lab limits cannot be increased.")
    _capacity_lock(db)
    attempt = db.get(ArenaAttempt, attempt_id)
    if not attempt or attempt.user_id != user_id or attempt.status != "IN_PROGRESS":
        raise LabOwnershipError("Arena lab attempt is unavailable.")
    active = db.query(ArenaLabLease).filter_by(status="ACTIVE")
    if active.filter_by(attempt_id=attempt_id).first():
        raise LabQuotaExceeded("This attempt already owns a lab.")
    if active.count() >= max_global or active.filter_by(user_id=user_id).count() >= max_per_user:
        raise LabQuotaExceeded("Arena lab capacity is full.")
    lease = ArenaLabLease(
        user_id=user_id, attempt_id=attempt_id, mission_slug=attempt.mission_slug,
        namespace=f"pylake-lab-{secrets.token_hex(16)}",
        claim_token=secrets.token_hex(32), status="ACTIVE",
        expires_at=utcnow() + timedelta(seconds=ttl_seconds),
    )
    db.add(lease)
    db.flush()
    db.add(ArenaLabEvent(lease_id=lease.id, kind="RESERVED"))
    return lease


def release_lab(db: Session, *, lease_id: UUID, user_id: UUID, claim_token: str,
                cleanup: Callable[[str], None]) -> bool:
    """Clean resources before closing the lease; retries remain idempotent."""
    lease = db.query(ArenaLabLease).filter_by(id=lease_id).with_for_update().first()
    if not lease or lease.user_id != user_id or not secrets.compare_digest(lease.claim_token, claim_token):
        raise LabOwnershipError("Arena lab lease is unavailable.")
    if lease.status == "CLOSED":
        return False
    try:
        cleanup(lease.namespace)
    except Exception:  # noqa: BLE001 - cleanup adapters may raise outside OSError.
        db.add(ArenaLabEvent(lease_id=lease.id, kind="CLEANUP_FAILED"))
        # The caller commits this audit event. The lease stays ACTIVE and
        # continues consuming quota until physical cleanup succeeds.
        raise LabCleanupFailed("Arena lab cleanup failed; lease remains active.") from None
    lease.status, lease.closed_at = "CLOSED", utcnow()
    db.add(ArenaLabEvent(lease_id=lease.id, kind="RELEASED"))
    return True


def expire_labs(db: Session, *, cleanup: Callable[[str], None], limit: int = 20) -> int:
    """Worker sweep: clean expired or finished-attempt labs; retain failed cleanups."""
    if not 1 <= limit <= 20:
        raise ValueError("Arena lab cleanup batch limit is 1 to 20.")
    now = utcnow()
    finished_attempts = select(ArenaAttempt.id).where(ArenaAttempt.status != "IN_PROGRESS")
    leases = (db.query(ArenaLabLease)
              .filter(ArenaLabLease.status == "ACTIVE",
                      or_(ArenaLabLease.expires_at <= now,
                          ArenaLabLease.attempt_id.in_(finished_attempts)))
              .order_by(ArenaLabLease.expires_at, ArenaLabLease.id)
              .with_for_update(skip_locked=True).limit(limit).all())
    closed = 0
    for lease in leases:
        try:
            cleanup(lease.namespace)
        except Exception:  # noqa: BLE001 - cleanup adapters may raise outside OSError.
            db.add(ArenaLabEvent(lease_id=lease.id, kind="CLEANUP_FAILED"))
            continue
        lease.status, lease.closed_at = "CLOSED", utcnow()
        attempt = db.get(ArenaAttempt, lease.attempt_id)
        db.add(ArenaLabEvent(lease_id=lease.id, kind=(
            "ATTEMPT_FINISHED" if attempt and attempt.status != "IN_PROGRESS" else "EXPIRED")))
        closed += 1
    return closed
