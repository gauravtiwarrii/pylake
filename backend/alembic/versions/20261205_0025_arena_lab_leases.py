"""Add durable, owner-scoped Arena lab leases and append-only lifecycle events.

Revision ID: 20261205_0025
Revises: 20261205_0024
"""
import sqlalchemy as sa
from alembic import op

revision = "20261205_0025"
down_revision = "20261205_0024"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "arena_lab_leases",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("attempt_id", sa.Uuid(), sa.ForeignKey("arena_attempts.id"), nullable=False),
        sa.Column("mission_slug", sa.String(100), nullable=False),
        sa.Column("namespace", sa.String(80), nullable=False, unique=True),
        sa.Column("claim_token", sa.String(64), nullable=False),
        sa.Column("status", sa.String(8), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("closed_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("status IN ('ACTIVE','CLOSED')", name="ck_arena_lab_lease_status"),
    )
    for column in ("user_id", "attempt_id", "expires_at"):
        op.create_index(f"ix_arena_lab_leases_{column}", "arena_lab_leases", [column])
    op.create_index("uq_arena_lab_active_attempt", "arena_lab_leases", ["attempt_id"],
                    unique=True, postgresql_where=sa.text("status = 'ACTIVE'"),
                    sqlite_where=sa.text("status = 'ACTIVE'"))
    op.create_table(
        "arena_lab_events",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("lease_id", sa.Uuid(), sa.ForeignKey("arena_lab_leases.id"), nullable=False),
        sa.Column("kind", sa.String(24), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_arena_lab_events_lease_id", "arena_lab_events", ["lease_id"])
    dialect = op.get_bind().dialect.name
    if dialect == "postgresql":
        op.execute("CREATE TRIGGER arena_lab_events_immutable BEFORE UPDATE OR DELETE "
                   "ON arena_lab_events FOR EACH ROW EXECUTE FUNCTION arena_reject_evidence_mutation()")
    elif dialect == "sqlite":
        for action in ("UPDATE", "DELETE"):
            op.execute(f"CREATE TRIGGER arena_lab_events_no_{action.lower()} "
                       f"BEFORE {action} ON arena_lab_events "
                       "BEGIN SELECT RAISE(ABORT, 'Arena evidence is append-only'); END")


def downgrade():
    bind = op.get_bind()
    leases = bind.execute(sa.text("SELECT count(*) FROM arena_lab_leases")).scalar()
    events = bind.execute(sa.text("SELECT count(*) FROM arena_lab_events")).scalar()
    if leases or events:
        raise RuntimeError("Arena lab lease history cannot be downgraded; preserve lifecycle evidence.")
    if bind.dialect.name == "postgresql":
        op.execute("DROP TRIGGER arena_lab_events_immutable ON arena_lab_events")
    elif bind.dialect.name == "sqlite":
        op.execute("DROP TRIGGER arena_lab_events_no_update")
        op.execute("DROP TRIGGER arena_lab_events_no_delete")
    op.drop_table("arena_lab_events")
    op.drop_table("arena_lab_leases")
