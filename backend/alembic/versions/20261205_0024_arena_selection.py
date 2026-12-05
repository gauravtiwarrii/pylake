"""Track active published Arena versions without rewriting historical evidence.

Revision ID: 20261205_0024
Revises: 20261205_0023
"""

import sqlalchemy as sa
from alembic import op

revision = "20261205_0024"
down_revision = "20261205_0023"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "arena_mission_selections",
        sa.Column("slug", sa.String(100), primary_key=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["slug", "version"], ["arena_mission_versions.slug", "arena_mission_versions.version"],
            name="fk_arena_selection_published_version",
        ),
    )
    op.create_table(
        "arena_mission_selection_events",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("slug", sa.String(100), nullable=False),
        sa.Column("previous_version", sa.Integer(), nullable=False),
        sa.Column("selected_version", sa.Integer(), nullable=False),
        sa.Column("actor_clerk_id", sa.String(64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_arena_mission_selection_events_slug", "arena_mission_selection_events", ["slug"])
    dialect = op.get_bind().dialect.name
    if dialect == "postgresql":
        op.execute(
            "CREATE TRIGGER arena_mission_selection_events_immutable "
            "BEFORE UPDATE OR DELETE ON arena_mission_selection_events "
            "FOR EACH ROW EXECUTE FUNCTION arena_reject_evidence_mutation()"
        )
    elif dialect == "sqlite":
        for action in ("UPDATE", "DELETE"):
            op.execute(
                f"CREATE TRIGGER arena_mission_selection_events_no_{action.lower()} "
                f"BEFORE {action} ON arena_mission_selection_events "
                "BEGIN SELECT RAISE(ABORT, 'Arena evidence is append-only'); END"
            )


def downgrade():
    bind = op.get_bind()
    active = bind.execute(sa.text("SELECT count(*) FROM arena_mission_selections")).scalar()
    events = bind.execute(sa.text("SELECT count(*) FROM arena_mission_selection_events")).scalar()
    if active or events:
        raise RuntimeError("Arena version selections cannot be downgraded; preserve publication history.")
    if bind.dialect.name == "postgresql":
        op.execute("DROP TRIGGER arena_mission_selection_events_immutable ON arena_mission_selection_events")
    elif bind.dialect.name == "sqlite":
        op.execute("DROP TRIGGER arena_mission_selection_events_no_update")
        op.execute("DROP TRIGGER arena_mission_selection_events_no_delete")
    op.drop_table("arena_mission_selection_events")
    op.drop_table("arena_mission_selections")
