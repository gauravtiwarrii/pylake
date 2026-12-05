"""Persist reviewed Arena mission drafts and immutable authoring events.

Revision ID: 20261205_0023
Revises: 20261204_0022
"""

import sqlalchemy as sa

from alembic import op

revision = "20261205_0023"
down_revision = "20261204_0022"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "arena_mission_drafts",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("slug", sa.String(100), nullable=False),
        sa.Column("definition", sa.JSON(), nullable=False),
        sa.Column("revision", sa.Integer(), server_default="1", nullable=False),
        sa.Column("status", sa.String(16), server_default="DRAFT", nullable=False),
        sa.Column("author_clerk_id", sa.String(64), nullable=False),
        sa.Column("reviewer_clerk_id", sa.String(64)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('DRAFT','IN_REVIEW','APPROVED','PUBLISHED')",
            name="ck_arena_mission_draft_status",
        ),
        sa.CheckConstraint("revision >= 1", name="ck_arena_mission_draft_revision"),
    )
    op.create_index("ix_arena_mission_drafts_slug", "arena_mission_drafts", ["slug"])
    op.create_table(
        "arena_mission_authoring_events",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "draft_id",
            sa.Uuid(),
            sa.ForeignKey("arena_mission_drafts.id"),
            nullable=False,
        ),
        sa.Column("actor_clerk_id", sa.String(64), nullable=False),
        sa.Column("kind", sa.String(32), nullable=False),
        sa.Column("details", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_arena_mission_authoring_events_draft_id",
        "arena_mission_authoring_events",
        ["draft_id"],
    )
    dialect = op.get_bind().dialect.name
    if dialect == "postgresql":
        op.execute(
            "CREATE TRIGGER arena_mission_authoring_events_immutable "
            "BEFORE UPDATE OR DELETE ON arena_mission_authoring_events "
            "FOR EACH ROW EXECUTE FUNCTION arena_reject_evidence_mutation()"
        )
    elif dialect == "sqlite":
        for action in ("UPDATE", "DELETE"):
            op.execute(
                f"CREATE TRIGGER arena_mission_authoring_events_no_{action.lower()} "
                "BEFORE " + action + " ON arena_mission_authoring_events "
                "BEGIN SELECT RAISE(ABORT, 'Arena evidence is append-only'); END"
            )


def downgrade():
    bind = op.get_bind()
    drafts = bind.execute(sa.text("SELECT count(*) FROM arena_mission_drafts")).scalar()
    events = bind.execute(
        sa.text("SELECT count(*) FROM arena_mission_authoring_events")
    ).scalar()
    versions = bind.execute(
        sa.text(
            "SELECT count(*) FROM arena_mission_versions "
            "WHERE NOT (version=1 AND slug IN ('customer-retention-sql','payment-duplicate-audit'))"
        )
    ).scalar()
    if drafts or events or versions:
        raise RuntimeError(
            "Arena authoring state or additional published versions cannot be downgraded; preserve mission history."
        )
    dialect = bind.dialect.name
    if dialect == "postgresql":
        op.execute(
            "DROP TRIGGER arena_mission_authoring_events_immutable "
            "ON arena_mission_authoring_events"
        )
    elif dialect == "sqlite":
        op.execute("DROP TRIGGER arena_mission_authoring_events_no_update")
        op.execute("DROP TRIGGER arena_mission_authoring_events_no_delete")
    op.drop_table("arena_mission_authoring_events")
    op.drop_table("arena_mission_drafts")
