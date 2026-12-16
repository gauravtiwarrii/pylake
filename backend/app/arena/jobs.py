"""Persistent practice jobs with bounded admission and fenced worker claims."""
from datetime import timedelta
import logging
import secrets
from threading import Event, Thread
from time import monotonic
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import or_, text
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.arena.evaluator import (
    evaluate, practice, EvaluationError, ExecutionUnavailable,
    ExecutionTimedOut, ExecutionCancelled,
)
from app.arena.execution_control import execution_scope
from app.arena.execution_policy import queue_execution_allowed, staging_enabled, staging_mission_allowed
from app.arena.job_states import ACTIVE, LEASED
from app.arena.models import ArenaEvaluationJob as Job, ArenaMissionVersion, ArenaSubmission
from app.arena.router import _lock_attempt, complete_submission
from app.arena.versioning import mission_version
from app.core.config import get_settings
from app.core.db import get_db, SessionLocal
from app.core.rate_limit import check_database_rate_limit
from app.models.entities import User, utcnow

router = APIRouter(prefix="/arena", tags=["engineering arena jobs"])
logger = logging.getLogger("pylake.arena.jobs")
JOB_LEASE_SECONDS = 60
JOB_HEARTBEAT_SECONDS = 20
JOB_WALL_SECONDS = 120


class Enqueue(BaseModel):
    mode: Literal["run", "tests", "submit"]
    revision: int = Field(ge=0)
    request_key: UUID


def payload(job):
    return {"id": job.id, "attempt_id": job.attempt_id, "revision": job.revision,
            "mode": job.mode, "status": job.status, "result": job.result,
            "error_code": job.error_code, "created_at": job.created_at,
            "finished_at": job.finished_at}


def ensure_idle(db, attempt_id):
    if db.query(Job.id).filter(Job.attempt_id == attempt_id, Job.status.in_(ACTIVE)).first():
        raise HTTPException(409, "An evaluation is pending. Wait for it or cancel it before changing this attempt.")


@router.post("/attempts/{attempt_id}/jobs", status_code=202)
def enqueue(attempt_id: UUID, body: Enqueue, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    attempt = _lock_attempt(db, user, attempt_id)
    if not queue_execution_allowed(db, user):
        raise HTTPException(503, "Arena execution is unavailable for this account or the worker is offline.")
    existing = db.query(Job).filter_by(user_id=user.id, request_key=body.request_key).first()
    if existing:
        if (existing.attempt_id, existing.mode, existing.revision) != (attempt.id, body.mode, body.revision):
            raise HTTPException(409, "This request key belongs to a different evaluation.")
        return payload(existing)
    if attempt.revision != body.revision:
        raise HTTPException(409, "Save and review the latest draft before evaluating.")
    if body.mode == "submit" and attempt.status != "IN_PROGRESS":
        raise HTTPException(409, "This attempt is finalized.")
    ensure_idle(db, attempt.id)
    if db.query(Job.id).filter(Job.user_id == user.id, Job.status.in_(ACTIVE)).count() >= 2:
        raise HTTPException(429, "You already have two pending evaluations.")
    check_database_rate_limit(db, str(user.id), "arena_execution", attempts=30, commit=False)
    # A shared admission lock bounds the queue across users and API processes.
    check_database_rate_limit(db, "arena-global", "arena_queue", attempts=200, window_seconds=600, commit=False)
    if db.query(Job.id).filter(Job.status.in_(ACTIVE)).count() >= 200:
        raise HTTPException(429, "The evaluation queue is full. Please try again later.")
    definition = mission_version(db, attempt.mission_slug, attempt.mission_version)
    if staging_enabled() and not staging_mission_allowed(definition.slug, definition.evaluator_version):
        raise HTTPException(503, "This mission is not enabled for controlled staging execution.")
    job = Job(user_id=user.id, attempt_id=attempt.id, mission_version_id=definition.id,
              request_key=body.request_key, mode=body.mode, revision=body.revision,
              sql_text=attempt.sql_text, evaluation_seed=secrets.token_hex(32))
    db.add(job)
    db.commit()
    db.refresh(job)
    return payload(job)


@router.get("/jobs/{job_id}")
def get_job(job_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    job = db.query(Job).filter_by(id=job_id, user_id=user.id).first()
    if not job:
        raise HTTPException(404, "Evaluation not found.")
    return payload(job)


@router.post("/jobs/{job_id}/cancel")
def cancel_job(job_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    job = db.query(Job).filter_by(id=job_id, user_id=user.id).first()
    if not job:
        raise HTTPException(404, "Evaluation not found.")
    _lock_attempt(db, user, job.attempt_id)
    db.query(Job).filter(Job.id == job_id, Job.status.in_(ACTIVE)).update(
        {Job.status: "CANCELLED", Job.claim_token: None, Job.finished_at: utcnow()}, synchronize_session=False)
    db.commit()
    db.refresh(job)
    return payload(job)


def renew_job_lease(factory, job_id: UUID, claim_token: str) -> bool:
    """Extend only the current, unexpired worker claim in a new transaction."""
    now = utcnow()
    with factory() as db:
        changed = db.query(Job).filter(
            Job.id == job_id, Job.status.in_(LEASED), Job.claim_token == claim_token,
            Job.lease_until >= now,
        ).update({Job.lease_until: now + timedelta(seconds=JOB_LEASE_SECONDS)},
                 synchronize_session=False)
        db.commit()
        return changed == 1


def transition_job(factory, job_id, token, status):
    """Every worker transition requires a current, unexpired claim."""
    with factory() as db:
        changed = db.query(Job).filter(
            Job.id == job_id, Job.status.in_(LEASED), Job.claim_token == token,
            Job.lease_until >= utcnow(),
        ).update({Job.status: status}, synchronize_session=False)
        db.commit()
        return changed == 1


def claim_cancelled(factory, job_id, token):
    """Fail closed on a lost claim or database connectivity failure."""
    try:
        with factory() as db:
            return not db.query(Job.id).filter(
                Job.id == job_id, Job.status.in_(LEASED), Job.claim_token == token,
                Job.lease_until >= utcnow(),
            ).first()
    except Exception:
        return True


def work_once(factory=SessionLocal):
    """Claim one job; compute outside a transaction; fence stale worker results."""
    now = utcnow()
    token = secrets.token_hex(32)
    with factory() as db:
        # Serialize admission across worker processes, not just Python threads.
        if db.bind.dialect.name == "postgresql":
            db.execute(text("SELECT pg_advisory_xact_lock(hashtext('arena-worker-capacity'))"))
        elif db.bind.dialect.name == "sqlite":
            db.execute(text("BEGIN IMMEDIATE"))
        # A cancelled job reserves its slot until the old physical execution's
        # lease expires. Cancellation must not immediately create free capacity.
        if db.query(Job.id).filter(Job.status.in_((*LEASED, "CANCELLED")), Job.lease_until >= now).count() >= 2:
            return False
        eligible = or_(Job.status == "QUEUED", Job.status.in_(LEASED) & (Job.lease_until < now))
        job = db.query(Job).filter(eligible).order_by(Job.created_at, Job.id).with_for_update(skip_locked=True).first()
        if not job:
            return False
        comparable_now = now.replace(tzinfo=None) if job.created_at.tzinfo is None else now
        if job.tries >= 3 or job.created_at < comparable_now - timedelta(minutes=10):
            db.query(Job).filter(Job.id == job.id, eligible).update(
                {Job.status: "FAILED", Job.error_code: "WORKER_RETRY_EXHAUSTED", Job.finished_at: now},
                synchronize_session=False)
            db.commit()
            return True
        changed = db.query(Job).filter(Job.id == job.id, eligible).update(
            {Job.status: "STARTING", Job.claim_token: token, Job.tries: Job.tries + 1,
             Job.lease_until: now + timedelta(seconds=JOB_LEASE_SECONDS)}, synchronize_session=False)
        if changed != 1:
            db.rollback()
            return True
        db.commit()
        db.refresh(job)
        job_id, attempt_id, user_id = job.id, job.attempt_id, job.user_id
        definition = db.get(ArenaMissionVersion, job.mission_version_id)
        mission, evaluator_version = definition.definition, definition.evaluator_version
        mode, sql, seed = job.mode, job.sql_text, job.evaluation_seed
    stopped = Event()
    lost_claim = Event()
    timed_out = Event()
    deadline = monotonic() + JOB_WALL_SECONDS
    last_check = 0.0

    def cancelled():
        nonlocal last_check
        if monotonic() >= deadline:
            timed_out.set()
        if timed_out.is_set():
            return True
        if lost_claim.is_set():
            return True
        # The sandbox checks frequently; bound database polling to twice/second.
        if monotonic() - last_check >= 0.5:
            last_check = monotonic()
            if claim_cancelled(factory, job_id, token):
                lost_claim.set()
        return lost_claim.is_set()

    def heartbeat():
        while not stopped.wait(JOB_HEARTBEAT_SECONDS):
            try:
                if not renew_job_lease(factory, job_id, token):
                    lost_claim.set()
                    return
            except Exception:
                # A missed renewal is recoverable through the existing fenced
                # claim path; never log the token, SQL, or fixture data.
                logger.error("evaluation_id=%s lease renewal failed", job_id)
                lost_claim.set()
                return

    keeper = Thread(target=heartbeat, name="arena-job-heartbeat", daemon=True)
    keeper.start()
    started = monotonic()
    error = None
    try:
        if not transition_job(factory, job_id, token, "RUNNING"):
            return True
        with execution_scope(cancelled):
            result = evaluate(mission["slug"], sql, seed=seed, mission=mission, evaluator_version=evaluator_version) if mode == "submit" else practice(mission, sql, tests=mode == "tests", evaluator_version=evaluator_version)
        if timed_out.is_set() or monotonic() >= deadline:
            raise ExecutionTimedOut("Arena evaluation exceeded its job deadline.")
        if lost_claim.is_set() or not transition_job(factory, job_id, token, "EVALUATING"):
            return True
    except ExecutionTimedOut:
        result, error = None, "EXECUTION_TIMED_OUT"
    except ExecutionCancelled:
        result, error = None, "EXECUTION_TIMED_OUT" if timed_out.is_set() else "EXECUTION_CANCELLED"
    except ExecutionUnavailable:
        result, error = None, "EXECUTION_UNAVAILABLE"
    except EvaluationError as exc:
        result = {"mode": mode, "score": 0 if mode == "submit" else None, "passed": False,
                  "feedback": str(exc), "criteria": {"safe_execution": False}, "columns": [], "rows": []}
    except Exception:
        # No SQL, fixtures, user content, or internal error text in job output/logs.
        result, error = None, "EVALUATION_FAILED"
    finally:
        stopped.set()
        keeper.join(timeout=5)
    with factory() as db:
        user = db.get(User, user_id)
        attempt = _lock_attempt(db, user, attempt_id)
        terminal = ("TIMED_OUT" if error == "EXECUTION_TIMED_OUT" else
                    "CANCELLED" if error == "EXECUTION_CANCELLED" else
                    "FAILED" if error else "COMPLETED")
        changed = db.query(Job).filter(
            Job.id == job_id, Job.status.in_(LEASED), Job.claim_token == token,
            Job.lease_until >= utcnow(),
        ).update(
            {Job.status: terminal, Job.finished_at: utcnow(), Job.claim_token: None,
             Job.lease_until: None, Job.error_code: error, Job.result: result}, synchronize_session=False)
        if changed != 1:
            db.rollback()
            return True
        job = db.get(Job, job_id)
        if not error and mode == "submit":
            existing = db.query(ArenaSubmission).filter_by(attempt_id=attempt.id, revision=job.revision).first()
            if existing:
                job.result = existing.result
            elif attempt.status != "IN_PROGRESS" or attempt.revision != job.revision:
                job.status, job.error_code, job.result = "FAILED", "DRAFT_CHANGED", None
            else:
                definition = db.get(ArenaMissionVersion, job.mission_version_id)
                completed = complete_submission(db, user, attempt, definition, seed, result)
                job.result = completed["result"]
        db.commit()
    logger.info("evaluation_id=%s mode=%s duration_ms=%s outcome=%s", job_id, mode,
                round((monotonic() - started) * 1000), error or "completed")
    return True
