"""Append-only Arena evidence and optimistic draft revisions.

Revision ID: 20261204_0021
Revises: 20261204_0020
"""
from alembic import op
import sqlalchemy as sa
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
from uuid import uuid4

revision = "20261204_0021"
down_revision = "20261204_0020"
branch_labels = None
depends_on = None

EVIDENCE_TABLES = ("arena_mission_versions", "arena_draft_revisions", "arena_submissions", "arena_audit_events")


def upgrade():
    op.add_column("arena_attempts", sa.Column("revision", sa.Integer(), nullable=False, server_default="0"))
    op.create_table("arena_mission_versions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("slug", sa.String(100), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("definition", sa.JSON(), nullable=False),
        sa.Column("fingerprint", sa.String(64), nullable=False),
        sa.Column("evaluator_version", sa.String(40), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("slug", "version", name="uq_arena_mission_version"))
    op.create_index("ix_arena_mission_versions_slug", "arena_mission_versions", ["slug"])
    op.create_table("arena_draft_revisions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("attempt_id", sa.Uuid(), sa.ForeignKey("arena_attempts.id"), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("sql_text", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("attempt_id", "revision", name="uq_arena_draft_revision"))
    op.create_index("ix_arena_draft_revisions_attempt_id", "arena_draft_revisions", ["attempt_id"])
    op.create_table("arena_submissions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("attempt_id", sa.Uuid(), sa.ForeignKey("arena_attempts.id"), nullable=False),
        sa.Column("mission_version_id", sa.Uuid(), sa.ForeignKey("arena_mission_versions.id"), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("sql_text", sa.Text(), nullable=False),
        sa.Column("fingerprint", sa.String(64), nullable=False),
        sa.Column("evaluation_seed", sa.String(64), nullable=False),
        sa.Column("evaluator_version", sa.String(40), nullable=False),
        sa.Column("assisted", sa.Boolean(), nullable=False),
        sa.Column("hint_level", sa.Integer(), nullable=False),
        sa.Column("result", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("attempt_id", "revision", name="uq_arena_submission_revision"))
    op.create_index("ix_arena_submissions_attempt_id", "arena_submissions", ["attempt_id"])
    op.create_index("ix_arena_submissions_fingerprint", "arena_submissions", ["fingerprint"])
    op.create_table("arena_audit_events",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("attempt_id", sa.Uuid(), sa.ForeignKey("arena_attempts.id"), nullable=False),
        sa.Column("kind", sa.String(40), nullable=False),
        sa.Column("details", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False))
    op.create_index("ix_arena_audit_events_attempt_id", "arena_audit_events", ["attempt_id"])
    # Freeze the original two definitions for existing attempts before future
    # catalog edits. This migration uses an adjacent immutable data artifact,
    # never imports the mutable application catalog.
    catalog = json.loads(Path(__file__).with_name("arena_v1_catalog.json").read_text(encoding="utf-8"))
    versions = sa.table("arena_mission_versions", sa.column("id", sa.Uuid()),
        sa.column("slug"), sa.column("version"), sa.column("definition", sa.JSON()),
        sa.column("fingerprint"), sa.column("evaluator_version"), sa.column("created_at", sa.DateTime(timezone=True)))
    for definition in catalog:
        digest = hashlib.sha256(json.dumps(definition, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        op.bulk_insert(versions, [{"id": uuid4(), "slug": definition["slug"], "version": definition["version"],
            "definition": definition, "fingerprint": digest, "evaluator_version": "sql-result-v2",
            "created_at": datetime.now(timezone.utc)}])
    # Defence in depth: application bugs or SQL updates cannot rewrite evidence.
    dialect = op.get_bind().dialect.name
    if dialect == "postgresql":
        op.execute("""CREATE FUNCTION arena_reject_evidence_mutation() RETURNS trigger
        LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Arena evidence is append-only'; END $$""")
    for table in EVIDENCE_TABLES:
        if dialect == "postgresql":
            op.execute(f"CREATE TRIGGER {table}_immutable BEFORE UPDATE OR DELETE ON {table} FOR EACH ROW EXECUTE FUNCTION arena_reject_evidence_mutation()")
        elif dialect == "sqlite":
            for action in ("UPDATE", "DELETE"):
                op.execute(f"CREATE TRIGGER {table}_no_{action.lower()} BEFORE {action} ON {table} BEGIN SELECT RAISE(ABORT, 'Arena evidence is append-only'); END")
    if dialect == "postgresql":
        op.execute("""CREATE FUNCTION arena_guard_final_attempt() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF OLD.status IN ('COMPLETED', 'SURRENDERED') AND
            (NEW.sql_text IS DISTINCT FROM OLD.sql_text OR NEW.revision IS DISTINCT FROM OLD.revision
             OR NEW.status IS DISTINCT FROM OLD.status OR NEW.score IS DISTINCT FROM OLD.score
             OR NEW.feedback_json::text IS DISTINCT FROM OLD.feedback_json::text) THEN
            RAISE EXCEPTION 'Finalized Arena attempts are read-only';
          END IF;
          RETURN NEW;
        END $$""")
        op.execute("CREATE TRIGGER arena_attempt_final BEFORE UPDATE ON arena_attempts FOR EACH ROW EXECUTE FUNCTION arena_guard_final_attempt()")
    elif dialect == "sqlite":
        op.execute("""CREATE TRIGGER arena_attempt_final BEFORE UPDATE ON arena_attempts
        WHEN OLD.status IN ('COMPLETED', 'SURRENDERED') AND
            (NEW.sql_text IS NOT OLD.sql_text OR NEW.revision IS NOT OLD.revision OR NEW.status IS NOT OLD.status
             OR NEW.score IS NOT OLD.score OR NEW.feedback_json IS NOT OLD.feedback_json)
        BEGIN SELECT RAISE(ABORT, 'Finalized Arena attempts are read-only'); END""")


def downgrade():
    # A schema rollback must never erase earned assessment evidence.
    for table in EVIDENCE_TABLES:
        # The two seed definitions can be recreated exactly from the migration
        # artifact. Any additional definition or user evidence must be retained.
        predicate = " WHERE NOT (version=1 AND slug IN ('customer-retention-sql','payment-duplicate-audit'))" if table == "arena_mission_versions" else ""
        if op.get_bind().execute(sa.text(f"SELECT count(*) FROM {table}{predicate}")).scalar():
            raise RuntimeError("Export and retain Arena evidence before an offline rollback; populated evidence cannot be downgraded.")
    for table in reversed(EVIDENCE_TABLES):
        op.drop_table(table)
    op.execute("DROP TRIGGER arena_attempt_final" + (" ON arena_attempts" if op.get_bind().dialect.name == "postgresql" else ""))
    if op.get_bind().dialect.name == "postgresql":
        op.execute("DROP FUNCTION arena_reject_evidence_mutation()")
        op.execute("DROP FUNCTION arena_guard_final_attempt()")
    op.drop_column("arena_attempts", "revision")
