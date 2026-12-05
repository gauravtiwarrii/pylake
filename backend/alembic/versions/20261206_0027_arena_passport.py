"""Add Passport consent and immutable assessment appeal records.

Revision ID: 20261206_0027
Revises: 20261205_0026
"""

import sqlalchemy as sa

from alembic import op

revision = "20261206_0027"
down_revision = "20261205_0026"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "arena_passport_shares",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("display_name", sa.String(80), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("expires_at > created_at", name="ck_arena_passport_expiry"),
    )
    op.create_index("ix_arena_passport_shares_user_id", "arena_passport_shares", ["user_id"])
    if op.get_bind().dialect.name == "postgresql":
        op.execute("CREATE TRIGGER arena_passport_shares_no_delete BEFORE DELETE ON arena_passport_shares "
                   "FOR EACH ROW EXECUTE FUNCTION arena_reject_evidence_mutation()")
        op.execute("""CREATE FUNCTION arena_passport_revoke_only() RETURNS trigger AS $$
            BEGIN
              IF NEW.id IS DISTINCT FROM OLD.id
                 OR NEW.user_id IS DISTINCT FROM OLD.user_id
                 OR NEW.token_hash IS DISTINCT FROM OLD.token_hash
                 OR NEW.display_name IS DISTINCT FROM OLD.display_name
                 OR NEW.created_at IS DISTINCT FROM OLD.created_at
                 OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
                 OR OLD.revoked_at IS NOT NULL
                 OR NEW.revoked_at IS NULL
                 OR NEW.revoked_at < OLD.created_at THEN
                RAISE EXCEPTION 'Arena Passport consent is immutable except for one-way revocation';
              END IF;
              RETURN NEW;
            END;
            $$ LANGUAGE plpgsql""")
        op.execute("CREATE TRIGGER arena_passport_shares_revoke_only BEFORE UPDATE ON arena_passport_shares "
                   "FOR EACH ROW EXECUTE FUNCTION arena_passport_revoke_only()")
    elif op.get_bind().dialect.name == "sqlite":
        op.execute("CREATE TRIGGER arena_passport_shares_no_delete BEFORE DELETE ON arena_passport_shares "
                   "BEGIN SELECT RAISE(ABORT, 'Arena Passport consent history cannot be deleted'); END")
        op.execute("""CREATE TRIGGER arena_passport_shares_revoke_only BEFORE UPDATE ON arena_passport_shares
            WHEN NEW.id IS NOT OLD.id OR NEW.user_id IS NOT OLD.user_id
              OR NEW.token_hash IS NOT OLD.token_hash OR NEW.display_name IS NOT OLD.display_name
              OR NEW.created_at IS NOT OLD.created_at OR NEW.expires_at IS NOT OLD.expires_at
              OR OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL
              OR NEW.revoked_at < OLD.created_at
            BEGIN SELECT RAISE(ABORT, 'Arena Passport consent is immutable except for one-way revocation'); END""")

    op.create_table(
        "arena_assessment_appeals",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("submission_id", sa.Uuid(), sa.ForeignKey("arena_submissions.id"), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("submission_id", name="uq_arena_appeal_submission"),
    )
    op.create_index("ix_arena_assessment_appeals_user_id", "arena_assessment_appeals", ["user_id"])
    op.create_table(
        "arena_appeal_decisions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("appeal_id", sa.Uuid(), sa.ForeignKey("arena_assessment_appeals.id"), nullable=False),
        sa.Column("reviewer_clerk_id", sa.String(64), nullable=False),
        sa.Column("decision", sa.String(8), nullable=False),
        sa.Column("rationale", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("appeal_id", name="uq_arena_appeal_decision"),
        sa.CheckConstraint("decision IN ('UPHELD','DENIED')", name="ck_arena_appeal_decision"),
    )
    for table in ("arena_assessment_appeals", "arena_appeal_decisions"):
        if op.get_bind().dialect.name == "postgresql":
            op.execute(f"CREATE TRIGGER {table}_immutable BEFORE UPDATE OR DELETE ON {table} "
                       "FOR EACH ROW EXECUTE FUNCTION arena_reject_evidence_mutation()")
        elif op.get_bind().dialect.name == "sqlite":
            for action in ("UPDATE", "DELETE"):
                op.execute(f"CREATE TRIGGER {table}_no_{action.lower()} BEFORE {action} ON {table} "
                           "BEGIN SELECT RAISE(ABORT, 'Arena appeal evidence is append-only'); END")


def downgrade():
    bind = op.get_bind()
    for table in ("arena_passport_shares", "arena_assessment_appeals", "arena_appeal_decisions"):
        if bind.execute(sa.text(f"SELECT count(*) FROM {table}")).scalar():
            raise RuntimeError("Arena Passport or appeal history cannot be downgraded.")
    for table in ("arena_appeal_decisions", "arena_assessment_appeals"):
        if bind.dialect.name == "postgresql":
            op.execute(f"DROP TRIGGER {table}_immutable ON {table}")
        elif bind.dialect.name == "sqlite":
            for action in ("update", "delete"):
                op.execute(f"DROP TRIGGER {table}_no_{action}")
        op.drop_table(table)
    if bind.dialect.name == "postgresql":
        op.execute("DROP TRIGGER arena_passport_shares_no_delete ON arena_passport_shares")
        op.execute("DROP TRIGGER arena_passport_shares_revoke_only ON arena_passport_shares")
        op.execute("DROP FUNCTION arena_passport_revoke_only()")
    elif bind.dialect.name == "sqlite":
        op.execute("DROP TRIGGER arena_passport_shares_no_delete")
        op.execute("DROP TRIGGER arena_passport_shares_revoke_only")
    op.drop_table("arena_passport_shares")
