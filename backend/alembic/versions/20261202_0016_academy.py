"""Add learner-owned enrollments, attempts and verifiable credentials."""

import sqlalchemy as sa
from alembic import op

revision = "20261202_0016"
down_revision = "20261202_0015"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "academy_enrollments",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("course", sa.String(100), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("lessons", sa.JSON(), nullable=False),
        sa.Column("notes", sa.JSON(), nullable=False),
        sa.Column("passed_sql", sa.String(4000)),
        sa.Column(
            "workspace_id",
            sa.Uuid(),
            sa.ForeignKey("workspaces.id", ondelete="SET NULL"),
        ),
        sa.Column(
            "dataset_id", sa.Uuid(), sa.ForeignKey("datasets.id", ondelete="SET NULL")
        ),
        sa.Column(
            "run_id", sa.Uuid(), sa.ForeignKey("pipeline_runs.id", ondelete="SET NULL")
        ),
        sa.Column("lab_passed_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "user_id", "course", "version", name="uq_academy_enrollment"
        ),
    )
    op.create_index(
        "ix_academy_enrollments_user_id", "academy_enrollments", ["user_id"]
    )
    op.create_table(
        "academy_attempts",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("submission_key", sa.Uuid(), nullable=False),
        sa.Column(
            "enrollment_id",
            sa.Uuid(),
            sa.ForeignKey("academy_enrollments.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("score", sa.Integer(), nullable=False),
        sa.Column("missed", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "enrollment_id", "submission_key", name="uq_academy_attempt_key"
        ),
    )
    op.create_index(
        "ix_academy_attempts_enrollment_id", "academy_attempts", ["enrollment_id"]
    )
    op.create_table(
        "academy_credentials",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "enrollment_id",
            sa.Uuid(),
            sa.ForeignKey("academy_enrollments.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("recipient", sa.String(200), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("public", sa.Boolean(), nullable=False),
        sa.Column("issued_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
    )


def downgrade():
    op.drop_table("academy_credentials")
    op.drop_table("academy_attempts")
    op.drop_table("academy_enrollments")
