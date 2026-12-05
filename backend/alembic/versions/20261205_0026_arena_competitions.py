"""Add immutable Arena competitions and owner-scoped enrollments.

Revision ID: 20261205_0026
Revises: 20261205_0025
"""

import sqlalchemy as sa

from alembic import op

revision = "20261205_0026"
down_revision = "20261205_0025"
branch_labels = None
depends_on = None


def _immutability_trigger(table):
    dialect = op.get_bind().dialect.name
    if dialect == "postgresql":
        op.execute(
            f"CREATE TRIGGER {table}_immutable BEFORE UPDATE OR DELETE ON {table} "
            "FOR EACH ROW EXECUTE FUNCTION arena_reject_evidence_mutation()"
        )
    elif dialect == "sqlite":
        for action in ("UPDATE", "DELETE"):
            op.execute(
                f"CREATE TRIGGER {table}_no_{action.lower()} BEFORE {action} ON {table} "
                "BEGIN SELECT RAISE(ABORT, 'Arena competition evidence is append-only'); END"
            )


def upgrade():
    op.create_table(
        "arena_competitions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("slug", sa.String(80), nullable=False, unique=True),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("mission_version_id", sa.Uuid(), sa.ForeignKey("arena_mission_versions.id"), nullable=False),
        sa.Column("opens_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("closes_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by_clerk_id", sa.String(64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("closes_at > opens_at", name="ck_arena_competition_window"),
    )
    op.create_index("ix_arena_competitions_mission_version_id", "arena_competitions", ["mission_version_id"])
    op.create_table(
        "arena_competition_entries",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("competition_id", sa.Uuid(), sa.ForeignKey("arena_competitions.id"), nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("alias", sa.String(24), nullable=False),
        sa.Column("enrolled_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("competition_id", "user_id", name="uq_arena_competition_owner"),
        sa.UniqueConstraint("competition_id", "alias", name="uq_arena_competition_alias"),
    )
    op.create_index("ix_arena_competition_entries_competition_id", "arena_competition_entries", ["competition_id"])
    op.create_index("ix_arena_competition_entries_user_id", "arena_competition_entries", ["user_id"])
    _immutability_trigger("arena_competitions")
    _immutability_trigger("arena_competition_entries")


def downgrade():
    bind = op.get_bind()
    for table in ("arena_competition_entries", "arena_competitions"):
        if bind.execute(sa.text(f"SELECT count(*) FROM {table}")).scalar():
            raise RuntimeError("Arena competition history cannot be downgraded; preserve enrollment evidence.")
    for table in ("arena_competition_entries", "arena_competitions"):
        if bind.dialect.name == "postgresql":
            op.execute(f"DROP TRIGGER {table}_immutable ON {table}")
        elif bind.dialect.name == "sqlite":
            for action in ("update", "delete"):
                op.execute(f"DROP TRIGGER {table}_no_{action}")
        op.drop_table(table)
