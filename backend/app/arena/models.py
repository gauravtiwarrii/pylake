from datetime import datetime
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.models.entities import utcnow, uuid_value


class ArenaAttempt(Base):
    __tablename__ = "arena_attempts"
    __table_args__ = (
        UniqueConstraint("user_id", "idempotency_key", name="uq_arena_attempt_user_key"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid_value)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    mission_slug: Mapped[str] = mapped_column(String(100), index=True)
    mission_version: Mapped[int] = mapped_column(Integer, nullable=False)
    idempotency_key: Mapped[UUID] = mapped_column(nullable=False)
    sql_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="IN_PROGRESS", index=True, nullable=False)
    score: Mapped[int | None] = mapped_column(Integer)
    feedback_json: Mapped[dict | None] = mapped_column(JSON)
    hint_level: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ArenaXPTransaction(Base):
    __tablename__ = "arena_xp_transactions"
    __table_args__ = (
        UniqueConstraint("user_id", "mission_slug", "mission_version", name="uq_arena_xp_mission_reward"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid_value)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    attempt_id: Mapped[UUID] = mapped_column(ForeignKey("arena_attempts.id", ondelete="CASCADE"), unique=True)
    mission_slug: Mapped[str] = mapped_column(String(100), nullable=False)
    mission_version: Mapped[int] = mapped_column(Integer, nullable=False)
    amount: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
