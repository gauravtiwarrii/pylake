"""Drop auth_sessions table — Clerk owns session management from Stage 2 onwards."""

import sqlalchemy as sa
from alembic import op

revision = "20261203_0018"
down_revision = "20261203_0017"
branch_labels = None
depends_on = None


def upgrade():
    op.drop_table("auth_sessions")


def downgrade():
    # Recreate the table so downgrade is safe (rows are unrecoverable, but
    # the schema can be restored to allow the app to boot on the old code).
    op.create_table(
        "auth_sessions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            index=True,
            nullable=False,
        ),
        sa.Column("token_hash", sa.String(64), unique=True, index=True, nullable=False),
        sa.Column("csrf_token_hash", sa.String(64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), index=True, nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
    )
