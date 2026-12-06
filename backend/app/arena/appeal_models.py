"""Append-only assessment appeal and reviewer decision evidence."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    String,
    Text,
    UniqueConstraint,
    event,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.models.entities import utcnow, uuid_value


class ArenaAssessmentAppeal(Base):
    __tablename__ = "arena_assessment_appeals"
    __table_args__ = (UniqueConstraint("submission_id", name="uq_arena_appeal_submission"),)

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid_value)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    submission_id: Mapped[UUID] = mapped_column(ForeignKey("arena_submissions.id"), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ArenaAppealDecision(Base):
    __tablename__ = "arena_appeal_decisions"
    __table_args__ = (
        UniqueConstraint("appeal_id", name="uq_arena_appeal_decision"),
        CheckConstraint("decision IN ('UPHELD','DENIED')", name="ck_arena_appeal_decision"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid_value)
    appeal_id: Mapped[UUID] = mapped_column(ForeignKey("arena_assessment_appeals.id"), nullable=False)
    reviewer_clerk_id: Mapped[str] = mapped_column(String(64), nullable=False)
    decision: Mapped[str] = mapped_column(String(8), nullable=False)
    rationale: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


def _immutable(_mapper, _connection, _target):
    raise ValueError("Arena appeal evidence is append-only.")


for _entity in (ArenaAssessmentAppeal, ArenaAppealDecision):
    event.listen(_entity, "before_update", _immutable)
    event.listen(_entity, "before_delete", _immutable)
