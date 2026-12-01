"""Add delayed retry eligibility for opt-in pipeline auto-recovery."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261201_0014"
down_revision: Union[str, None] = "20261127_0013"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("pipeline_runs", sa.Column("retry_after", sa.DateTime(timezone=True), nullable=True))
    op.create_index("ix_pipeline_runs_retry_after", "pipeline_runs", ["retry_after"])


def downgrade() -> None:
    op.drop_index("ix_pipeline_runs_retry_after", table_name="pipeline_runs")
    op.drop_column("pipeline_runs", "retry_after")
