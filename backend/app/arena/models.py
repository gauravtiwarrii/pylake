from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
    event,
)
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
    evaluation_seed: Mapped[str | None] = mapped_column(String(64))
    revision: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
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


class ArenaMissionVersion(Base):
    __tablename__ = "arena_mission_versions"
    __table_args__ = (UniqueConstraint("slug", "version", name="uq_arena_mission_version"),)

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid_value)
    slug: Mapped[str] = mapped_column(String(100), index=True)
    version: Mapped[int] = mapped_column(Integer)
    definition: Mapped[dict] = mapped_column(JSON)
    fingerprint: Mapped[str] = mapped_column(String(64))
    evaluator_version: Mapped[str] = mapped_column(String(40))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ArenaMissionSelection(Base):
    """Mutable published-version pointer; immutable versions and attempts are untouched."""
    __tablename__ = "arena_mission_selections"
    __table_args__ = (ForeignKeyConstraint(
        ["slug", "version"], ["arena_mission_versions.slug", "arena_mission_versions.version"],
        name="fk_arena_selection_published_version",
    ),)

    slug: Mapped[str] = mapped_column(String(100), primary_key=True)
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ArenaMissionSelectionEvent(Base):
    __tablename__ = "arena_mission_selection_events"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid_value)
    slug: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    previous_version: Mapped[int] = mapped_column(Integer, nullable=False)
    selected_version: Mapped[int] = mapped_column(Integer, nullable=False)
    actor_clerk_id: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ArenaMissionDraft(Base):
    __tablename__ = "arena_mission_drafts"
    __table_args__ = (
        CheckConstraint(
            "status IN ('DRAFT','IN_REVIEW','APPROVED','PUBLISHED')",
            name="ck_arena_mission_draft_status",
        ),
        CheckConstraint("revision >= 1", name="ck_arena_mission_draft_revision"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid_value)
    slug: Mapped[str] = mapped_column(String(100), index=True)
    definition: Mapped[dict] = mapped_column(JSON)
    revision: Mapped[int] = mapped_column(Integer, default=1, server_default="1", nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="DRAFT", server_default="DRAFT", nullable=False)
    author_clerk_id: Mapped[str] = mapped_column(String(64), nullable=False)
    reviewer_clerk_id: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ArenaMissionAuthoringEvent(Base):
    __tablename__ = "arena_mission_authoring_events"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid_value)
    draft_id: Mapped[UUID] = mapped_column(ForeignKey("arena_mission_drafts.id"), index=True)
    actor_clerk_id: Mapped[str] = mapped_column(String(64), nullable=False)
    kind: Mapped[str] = mapped_column(String(32), nullable=False)
    details: Mapped[dict] = mapped_column(JSON, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ArenaDraftRevision(Base):
    __tablename__ = "arena_draft_revisions"
    __table_args__ = (UniqueConstraint("attempt_id", "revision", name="uq_arena_draft_revision"),)

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid_value)
    attempt_id: Mapped[UUID] = mapped_column(ForeignKey("arena_attempts.id"), index=True)
    revision: Mapped[int] = mapped_column(Integer)
    sql_text: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ArenaSubmission(Base):
    """Append-only evaluation evidence; never reuse this record as a draft."""
    __tablename__ = "arena_submissions"
    __table_args__ = (UniqueConstraint("attempt_id", "revision", name="uq_arena_submission_revision"),)

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid_value)
    attempt_id: Mapped[UUID] = mapped_column(ForeignKey("arena_attempts.id"), index=True)
    mission_version_id: Mapped[UUID] = mapped_column(ForeignKey("arena_mission_versions.id"))
    revision: Mapped[int] = mapped_column(Integer)
    sql_text: Mapped[str] = mapped_column(Text)
    fingerprint: Mapped[str] = mapped_column(String(64), index=True)
    evaluation_seed: Mapped[str] = mapped_column(String(64))
    evaluator_version: Mapped[str] = mapped_column(String(40))
    assisted: Mapped[bool] = mapped_column(Boolean)
    hint_level: Mapped[int] = mapped_column(Integer)
    result: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ArenaAuditEvent(Base):
    __tablename__ = "arena_audit_events"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid_value)
    attempt_id: Mapped[UUID] = mapped_column(ForeignKey("arena_attempts.id"), index=True)
    kind: Mapped[str] = mapped_column(String(40))
    details: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ArenaEvaluationJob(Base):
    __tablename__ = "arena_evaluation_jobs"
    __table_args__ = (UniqueConstraint("user_id", "request_key", name="uq_arena_job_request"),)

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid_value)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), index=True)
    attempt_id: Mapped[UUID] = mapped_column(ForeignKey("arena_attempts.id"), index=True)
    mission_version_id: Mapped[UUID] = mapped_column(ForeignKey("arena_mission_versions.id"))
    request_key: Mapped[UUID] = mapped_column()
    mode: Mapped[str] = mapped_column(String(10))
    revision: Mapped[int] = mapped_column(Integer)
    sql_text: Mapped[str] = mapped_column(Text)
    evaluation_seed: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(16), default="QUEUED", index=True)
    claim_token: Mapped[str | None] = mapped_column(String(64))
    lease_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    tries: Mapped[int] = mapped_column(Integer, default=0)
    result: Mapped[dict | None] = mapped_column(JSON)
    error_code: Mapped[str | None] = mapped_column(String(40))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ArenaLabLease(Base):
    """A disposable namespace owned by one in-progress Arena attempt."""
    __tablename__ = "arena_lab_leases"
    __table_args__ = (
        CheckConstraint("status IN ('ACTIVE','CLOSED')", name="ck_arena_lab_lease_status"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid_value)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    attempt_id: Mapped[UUID] = mapped_column(ForeignKey("arena_attempts.id"), index=True, nullable=False)
    mission_slug: Mapped[str] = mapped_column(String(100), nullable=False)
    namespace: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    claim_token: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(8), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ArenaLabEvent(Base):
    """Append-only lifecycle evidence, without credentials or fixture contents."""
    __tablename__ = "arena_lab_events"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid_value)
    lease_id: Mapped[UUID] = mapped_column(ForeignKey("arena_lab_leases.id"), index=True, nullable=False)
    kind: Mapped[str] = mapped_column(String(24), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


def _immutable(mapper, connection, target):
    raise ValueError("Arena evidence is append-only.")


for _entity in (ArenaMissionVersion, ArenaMissionSelectionEvent, ArenaMissionAuthoringEvent, ArenaDraftRevision, ArenaSubmission, ArenaAuditEvent, ArenaLabEvent):
    event.listen(_entity, "before_update", _immutable)
    event.listen(_entity, "before_delete", _immutable)
