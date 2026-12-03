"""Persist Engineering Arena challenge attempts and verified XP rewards."""

import sqlalchemy as sa
from alembic import op

revision = "20261203_0019"
down_revision = "20261203_0018"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "arena_attempts",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("mission_slug", sa.String(100), nullable=False),
        sa.Column("mission_version", sa.Integer(), nullable=False),
        sa.Column("idempotency_key", sa.Uuid(), nullable=False),
        sa.Column("sql_text", sa.Text(), nullable=False, server_default=""),
        sa.Column("status", sa.String(20), nullable=False, server_default="IN_PROGRESS"),
        sa.Column("score", sa.Integer()),
        sa.Column("feedback_json", sa.JSON()),
        sa.Column("hint_level", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("submitted_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint("user_id", "idempotency_key", name="uq_arena_attempt_user_key"),
    )
    op.create_index("ix_arena_attempts_user_id", "arena_attempts", ["user_id"])
    op.create_index("ix_arena_attempts_mission_slug", "arena_attempts", ["mission_slug"])
    op.create_index("ix_arena_attempts_status", "arena_attempts", ["status"])
    op.create_table(
        "arena_xp_transactions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("attempt_id", sa.Uuid(), sa.ForeignKey("arena_attempts.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("mission_slug", sa.String(100), nullable=False),
        sa.Column("mission_version", sa.Integer(), nullable=False),
        sa.Column("amount", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("user_id", "mission_slug", "mission_version", name="uq_arena_xp_mission_reward"),
    )
    op.create_index("ix_arena_xp_transactions_user_id", "arena_xp_transactions", ["user_id"])


def downgrade():
    op.drop_table("arena_xp_transactions")
    op.drop_table("arena_attempts")
