"""Durable bounded Arena evaluation jobs; preserve all existing evidence."""
from alembic import op
import sqlalchemy as sa

revision = "20261204_0022"
down_revision = "20261204_0021"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("arena_evaluation_jobs",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("attempt_id", sa.Uuid(), sa.ForeignKey("arena_attempts.id"), nullable=False),
        sa.Column("mission_version_id", sa.Uuid(), sa.ForeignKey("arena_mission_versions.id"), nullable=False),
        sa.Column("request_key", sa.Uuid(), nullable=False),
        sa.Column("mode", sa.String(10), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("sql_text", sa.Text(), nullable=False),
        sa.Column("evaluation_seed", sa.String(64), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("claim_token", sa.String(64)),
        sa.Column("lease_until", sa.DateTime(timezone=True)),
        sa.Column("tries", sa.Integer(), nullable=False),
        sa.Column("result", sa.JSON()),
        sa.Column("error_code", sa.String(40)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint("user_id", "request_key", name="uq_arena_job_request"))
    for field in ("user_id", "attempt_id", "status", "created_at"):
        op.create_index("ix_arena_evaluation_jobs_" + field, "arena_evaluation_jobs", [field])


def downgrade():
    if op.get_bind().execute(sa.text("SELECT count(*) FROM arena_evaluation_jobs")).scalar():
        raise RuntimeError("Populated Arena jobs cannot be downgraded; retain evaluation history.")
    op.drop_table("arena_evaluation_jobs")
