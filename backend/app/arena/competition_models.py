"""Immutable competition definitions and owner-scoped enrollment evidence."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    String,
    UniqueConstraint,
    event,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.models.entities import utcnow, uuid_value


class ArenaCompetition(Base):
    __tablename__ = "arena_competitions"
    __table_args__ = (
        CheckConstraint("closes_at > opens_at", name="ck_arena_competition_window"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid_value)
    slug: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    mission_version_id: Mapped[UUID] = mapped_column(
        ForeignKey("arena_mission_versions.id"), nullable=False, index=True,
    )
    opens_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    closes_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_by_clerk_id: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ArenaCompetitionEntry(Base):
    __tablename__ = "arena_competition_entries"
    __table_args__ = (
        UniqueConstraint("competition_id", "user_id", name="uq_arena_competition_owner"),
        UniqueConstraint("competition_id", "alias", name="uq_arena_competition_alias"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid_value)
    competition_id: Mapped[UUID] = mapped_column(
        ForeignKey("arena_competitions.id"), nullable=False, index=True,
    )
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id"), nullable=False, index=True,
    )
    alias: Mapped[str] = mapped_column(String(24), nullable=False)
    enrolled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


def _reject_evidence_mutation(_mapper, _connection, _target):
    raise ValueError("Arena competition evidence is append-only.")


for _entity in (ArenaCompetition, ArenaCompetitionEntry):
    event.listen(_entity, "before_update", _reject_evidence_mutation)
    event.listen(_entity, "before_delete", _reject_evidence_mutation)
