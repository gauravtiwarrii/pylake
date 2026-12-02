from datetime import datetime
from uuid import UUID
from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column
from app.core.db import Base
from app.models.entities import uuid_value, utcnow


class Enrollment(Base):
    __tablename__ = "academy_enrollments"
    __table_args__ = (
        UniqueConstraint("user_id", "course", "version", name="uq_academy_enrollment"),
    )
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid_value)
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    course: Mapped[str] = mapped_column(String(100))
    version: Mapped[int] = mapped_column(Integer)
    lessons: Mapped[dict] = mapped_column(JSON, default=dict)
    notes: Mapped[dict] = mapped_column(JSON, default=dict)
    passed_sql: Mapped[str | None] = mapped_column(String(4000))
    workspace_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("workspaces.id", ondelete="SET NULL")
    )
    dataset_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("datasets.id", ondelete="SET NULL")
    )
    run_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("pipeline_runs.id", ondelete="SET NULL")
    )
    lab_passed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow
    )


class AssessmentAttempt(Base):
    __tablename__ = "academy_attempts"
    __table_args__ = (
        UniqueConstraint(
            "enrollment_id", "submission_key", name="uq_academy_attempt_key"
        ),
    )
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid_value)
    enrollment_id: Mapped[UUID] = mapped_column(
        ForeignKey("academy_enrollments.id", ondelete="CASCADE"), index=True
    )
    submission_key: Mapped[UUID]
    score: Mapped[int] = mapped_column(Integer)
    missed: Mapped[list] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow
    )


class Credential(Base):
    __tablename__ = "academy_credentials"
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid_value)
    enrollment_id: Mapped[UUID] = mapped_column(
        ForeignKey("academy_enrollments.id", ondelete="CASCADE"), unique=True
    )
    recipient: Mapped[str] = mapped_column(String(200))
    title: Mapped[str] = mapped_column(String(200))
    public: Mapped[bool] = mapped_column(Boolean, default=False)
    issued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
