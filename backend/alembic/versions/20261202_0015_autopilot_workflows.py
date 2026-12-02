"""Archive reviewed revisions and associate approved plans with durable runs."""

from alembic import op
import sqlalchemy as sa

revision = "20261202_0015"
down_revision = "20261201_0014"
branch_labels = None
depends_on = None


def upgrade():
    if op.get_bind().dialect.name == "postgresql":
        op.execute(
            "ALTER TYPE autopilot_plan_status ADD VALUE IF NOT EXISTS 'REJECTED'"
        )
    op.add_column("autopilot_plans", sa.Column("assumptions", sa.JSON(), nullable=True))
    op.add_column(
        "autopilot_plans",
        sa.Column("context_snapshot_id", sa.String(64), nullable=True),
    )
    op.add_column(
        "autopilot_plans",
        sa.Column("revision", sa.Integer(), nullable=False, server_default="1"),
    )
    op.create_table(
        "autopilot_sessions",
        sa.Column(
            "id",
            sa.Uuid(),
            sa.ForeignKey("ai_conversations.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "plan_id",
            sa.Uuid(),
            sa.ForeignKey("autopilot_plans.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("turn", sa.Integer(), nullable=False),
    )
    op.create_table(
        "autopilot_revisions",
        sa.Column(
            "plan_id",
            sa.Uuid(),
            sa.ForeignKey("autopilot_plans.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("revision", sa.Integer(), primary_key=True),
        sa.Column("snapshot", sa.JSON(), nullable=False),
    )
    op.create_table(
        "autopilot_executions",
        sa.Column(
            "plan_id",
            sa.Uuid(),
            sa.ForeignKey("autopilot_plans.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "run_id",
            sa.Uuid(),
            sa.ForeignKey("pipeline_runs.id", ondelete="CASCADE"),
            unique=True,
            nullable=False,
        ),
    )


def downgrade():
    op.execute(
        "UPDATE autopilot_plans SET status = 'CANCELLED' WHERE CAST(status AS VARCHAR) = 'REJECTED'"
    )
    op.drop_table("autopilot_executions")
    op.drop_table("autopilot_revisions")
    op.drop_table("autopilot_sessions")
    op.drop_column("autopilot_plans", "revision")
    op.drop_column("autopilot_plans", "context_snapshot_id")
    op.drop_column("autopilot_plans", "assumptions")
