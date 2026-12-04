"""Store the seed for the latest Arena evaluation.

Revision ID: 20261204_0020
Revises: 20261203_0019
"""
import sqlalchemy as sa
from alembic import op

revision = "20261204_0020"
down_revision = "20261203_0019"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("arena_attempts", sa.Column("evaluation_seed", sa.String(64), nullable=True))


def downgrade():
    op.drop_column("arena_attempts", "evaluation_seed")
