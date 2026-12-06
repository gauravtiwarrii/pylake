"""Consent records for time-limited public Engineering Passport links."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, event, inspect
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.models.entities import utcnow, uuid_value


class ArenaPassportShare(Base):
    __tablename__ = "arena_passport_shares"
    __table_args__ = (
        CheckConstraint("expires_at > created_at", name="ck_arena_passport_expiry"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid_value)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    display_name: Mapped[str] = mapped_column(String(80), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


def _no_delete(_mapper, _connection, _target):
    raise ValueError("Arena Passport consent history cannot be deleted.")


def _revocation_only(_mapper, _connection, target):
    state = inspect(target)
    changed = {name for name in ("id", "user_id", "token_hash", "display_name", "created_at", "expires_at", "revoked_at")
               if state.attrs[name].history.has_changes()}
    old = state.attrs.revoked_at.history.deleted
    if changed != {"revoked_at"} or (old and old[0] is not None) or target.revoked_at is None:
        raise ValueError("Arena Passport consent is immutable except for one-way revocation.")


event.listen(ArenaPassportShare, "before_delete", _no_delete)
event.listen(ArenaPassportShare, "before_update", _revocation_only)
