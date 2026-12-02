"""Add nullable clerk_user_id to users for Clerk dual-run migration (Stage 1)."""

import sqlalchemy as sa
from alembic import op

revision = "20261203_0017"
down_revision = "20261202_0016"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "users",
        sa.Column(
            "clerk_user_id",
            sa.String(64),
            nullable=True,
        ),
    )
    op.create_index(
        "ix_users_clerk_user_id",
        "users",
        ["clerk_user_id"],
        unique=True,
        postgresql_where=sa.text("clerk_user_id IS NOT NULL"),
    )


def downgrade():
    op.drop_index("ix_users_clerk_user_id", table_name="users")
    op.drop_column("users", "clerk_user_id")
