"""Assessment appeals preserve immutable grades and require independent review."""

from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from alembic.config import Config
from fastapi import HTTPException, Response
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session
from test_arena_integrity import save, start

from alembic import command
from app.arena.appeal_models import ArenaAppealDecision, ArenaAssessmentAppeal
from app.arena.appeals import (
    AppealCreate,
    AppealResolution,
    _reviewer,
    decide_appeal,
    eligible_submissions,
    file_appeal,
    my_appeals,
    review_queue,
)
from app.arena.models import ArenaAttempt, ArenaMissionVersion, ArenaSubmission
from app.core.config import get_settings
from app.models.entities import User

pytest_plugins = ("test_arena_integrity",)


def _user(db):
    return db.query(User).filter_by(email="integrity@example.com").one()


def _submission(client):
    attempt = start(client)
    save(client, attempt).raise_for_status()
    response = client.post(attempt + "/submit")
    response.raise_for_status()
    return UUID(response.json()["submission"]["id"])


def test_appeal_payload_validation():
    with pytest.raises(ValueError):
        AppealCreate(submission_id=UUID(int=1), reason="too short")
    with pytest.raises(ValueError):
        AppealResolution(decision="OVERRIDE", rationale="A sufficiently detailed rationale here.")
    with pytest.raises(ValueError):
        AppealResolution(decision="DENIED", rationale="  " * 15)


def test_appeal_owner_scope_duplicate_and_independent_resolution(client, monkeypatch):
    submission_id = _submission(client)
    with client.arena_factory() as db:
        owner = _user(db)
        reviewer = User(email="appeals-reviewer@example.com", full_name="Reviewer",
                        hashed_password="clerk-managed:no-local-password",
                        clerk_user_id="appeals-reviewer")
        outsider = User(email="appeals-outsider@example.com", full_name="Outsider",
                        hashed_password="clerk-managed:no-local-password",
                        clerk_user_id="appeals-outsider")
        db.add_all([reviewer, outsider])
        db.commit()
        original = db.get(ArenaSubmission, submission_id)
        original_result = dict(original.result)
        body = AppealCreate(submission_id=submission_id,
                            reason="The protected cases appear to reject an equivalent grouping approach.")
        eligible = eligible_submissions(response=Response(), db=db, user=owner)
        assert eligible["total"] == 1
        assert eligible["submissions"][0]["id"] == submission_id
        assert eligible["submissions"][0]["appeal_id"] is None
        assert eligible_submissions(response=Response(), db=db, user=outsider)["total"] == 0
        assert "sql_text" not in str(eligible)
        with pytest.raises(HTTPException) as error:
            file_appeal(body, response=Response(), db=db, user=outsider)
        assert error.value.status_code == 404
        response = Response()
        filed = file_appeal(body, response=response, db=db, user=owner)
        assert response.headers["cache-control"] == "private, no-store"
        assert filed["status"] == "OPEN"
        assert filed["grading_evidence_unchanged"]
        assert eligible_submissions(response=Response(), db=db, user=owner)["submissions"][0]["appeal_id"] == filed["id"]
        assert my_appeals(response=Response(), db=db, user=owner)["total"] == 1
        assert my_appeals(response=Response(), db=db, user=outsider)["total"] == 0
        with pytest.raises(HTTPException) as error:
            file_appeal(body, response=Response(), db=db, user=owner)
        assert error.value.status_code == 409
        monkeypatch.setattr("app.arena.appeals.get_settings", lambda: SimpleNamespace(
            arena_author_ids="appeals-reviewer," + owner.clerk_user_id,
        ))
        with pytest.raises(HTTPException) as error:
            _reviewer(outsider)
        assert error.value.status_code == 403
        assert review_queue(response=Response(), db=db, reviewer=owner)["total"] == 0
        assert review_queue(response=Response(), db=db, reviewer=reviewer)["total"] == 1
        resolution = AppealResolution(decision="UPHELD",
                                      rationale="The grading rubric needs review; the original result remains preserved.")
        with pytest.raises(HTTPException) as error:
            decide_appeal(filed["id"], resolution, response=Response(), db=db, reviewer=owner)
        assert error.value.status_code == 403
        decided = decide_appeal(filed["id"], resolution, response=Response(), db=db, reviewer=reviewer)
        assert decided["status"] == "UPHELD"
        assert "original result remains" in decided["decision"]["rationale"]
        assert review_queue(response=Response(), db=db, reviewer=reviewer)["total"] == 0
        assert my_appeals(response=Response(), db=db, user=owner)["appeals"][0]["status"] == "UPHELD"
        with pytest.raises(HTTPException) as error:
            decide_appeal(filed["id"], resolution, response=Response(), db=db, reviewer=reviewer)
        assert error.value.status_code == 409
        db.refresh(original)
        assert original.result == original_result
        assert db.query(ArenaAppealDecision).count() == 1
        appeal = db.get(ArenaAssessmentAppeal, filed["id"])
        appeal.reason = "rewritten"
        with pytest.raises(ValueError, match="append-only"):
            db.commit()


def test_appeal_migration_triggers_and_non_destructive_downgrade(tmp_path, monkeypatch):
    url = f"sqlite:///{tmp_path / 'appeal-migration.db'}"
    monkeypatch.setattr(get_settings(), "database_url", url)
    config = Config("alembic.ini")
    command.upgrade(config, "head")
    engine = create_engine(url)
    with Session(engine) as db:
        user = User(email="appeal-migration@example.com", full_name="Appeal",
                    hashed_password="clerk-managed:no-local-password", clerk_user_id="appeal-migration")
        version = ArenaMissionVersion(slug="appeal-test", version=1, definition={"title": "Appeal test"},
                                      fingerprint="test", evaluator_version="sql-result-v2")
        db.add_all([user, version])
        db.flush()
        attempt = ArenaAttempt(user_id=user.id, mission_slug="appeal-test", mission_version=1,
                               idempotency_key=uuid4(), status="COMPLETED")
        db.add(attempt)
        db.flush()
        submission = ArenaSubmission(attempt_id=attempt.id, mission_version_id=version.id,
                                     revision=0, sql_text="SELECT 1", fingerprint="test",
                                     evaluation_seed="test", evaluator_version="sql-result-v2",
                                     assisted=False, hint_level=0, result={"passed": False, "score": 0})
        db.add(submission)
        db.flush()
        appeal = ArenaAssessmentAppeal(user_id=user.id, submission_id=submission.id,
                                       reason="The expected output seems inconsistent with the prompt.")
        db.add(appeal)
        db.commit()
        appeal_id = appeal.id
    with engine.begin() as connection:
        with pytest.raises(Exception, match="append-only"):
            connection.execute(text("UPDATE arena_assessment_appeals SET reason='tampered'"))
        connection.execute(text("""INSERT INTO arena_appeal_decisions
            (id,appeal_id,reviewer_clerk_id,decision,rationale,created_at)
            VALUES (:id,:appeal,'reviewer','DENIED','The original grade remains valid.',CURRENT_TIMESTAMP)"""),
                           {"id": uuid4().hex, "appeal": appeal_id.hex})
        with pytest.raises(Exception, match="append-only"):
            connection.execute(text("DELETE FROM arena_appeal_decisions"))
    with pytest.raises(RuntimeError, match="cannot be downgraded"):
        command.downgrade(config, "20261205_0026")
    engine.dispose()
