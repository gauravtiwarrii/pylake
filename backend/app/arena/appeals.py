"""Owner-scoped Arena grading appeals with independent, append-only review."""

from __future__ import annotations

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.arena.appeal_models import ArenaAppealDecision, ArenaAssessmentAppeal
from app.arena.models import ArenaAttempt, ArenaMissionVersion, ArenaSubmission
from app.core.config import get_settings
from app.core.db import get_db
from app.core.rate_limit import check_database_rate_limit
from app.models.entities import User

router = APIRouter(prefix="/arena/appeals", tags=["engineering arena appeals"])
DB = Annotated[Session, Depends(get_db)]
Learner = Annotated[User, Depends(get_current_user)]


class AppealCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    submission_id: UUID
    reason: str = Field(min_length=20, max_length=2000)

    @field_validator("submission_id", mode="before")
    @classmethod
    def json_uuid(cls, value):
        if isinstance(value, str):
            try:
                return UUID(value)
            except ValueError:
                raise ValueError("Submission ID must be a UUID.") from None
        return value

    @model_validator(mode="after")
    def valid_reason(self):
        if len(self.reason.strip()) < 20:
            raise ValueError("Appeal reason must explain the grading concern.")
        self.reason = self.reason.strip()
        return self


class AppealResolution(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    decision: Literal["UPHELD", "DENIED"]
    rationale: str = Field(min_length=20, max_length=2000)

    @model_validator(mode="after")
    def valid_rationale(self):
        if len(self.rationale.strip()) < 20:
            raise ValueError("Resolution rationale must explain the decision.")
        self.rationale = self.rationale.strip()
        return self


def _reviewer(user: Learner) -> User:
    allowed = {item.strip() for item in get_settings().arena_author_ids.split(",") if item.strip()}
    if not user.clerk_user_id or user.clerk_user_id not in allowed:
        raise HTTPException(403, "Arena assessment reviewer access is unavailable.")
    return user


Reviewer = Annotated[User, Depends(_reviewer)]


def _payload(appeal: ArenaAssessmentAppeal, decision: ArenaAppealDecision | None) -> dict:
    return {
        "id": appeal.id, "submission_id": appeal.submission_id,
        "reason": appeal.reason, "created_at": appeal.created_at,
        "status": "OPEN" if decision is None else decision.decision,
        "decision": None if decision is None else {
            "outcome": decision.decision, "rationale": decision.rationale,
            "reviewed_at": decision.created_at,
        },
        "grading_evidence_unchanged": True,
    }


@router.post("", status_code=status.HTTP_201_CREATED)
def file_appeal(body: AppealCreate, response: Response, db: DB, user: Learner):
    response.headers["Cache-Control"] = "private, no-store"
    check_database_rate_limit(db, str(user.id), "arena_appeal", attempts=10,
                              window_seconds=86400, commit=False)
    submission = (db.query(ArenaSubmission)
                  .join(ArenaAttempt, ArenaSubmission.attempt_id == ArenaAttempt.id)
                  .filter(ArenaSubmission.id == body.submission_id,
                          ArenaAttempt.user_id == user.id).first())
    if submission is None:
        raise HTTPException(404, "Submission not found.")
    appeal = ArenaAssessmentAppeal(user_id=user.id, submission_id=submission.id, reason=body.reason)
    db.add(appeal)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This submission already has an assessment appeal.") from None
    return _payload(appeal, None)


@router.get("")
def my_appeals(response: Response, db: DB, user: Learner,
               limit: Annotated[int, Query(ge=1, le=50)] = 20,
               offset: Annotated[int, Query(ge=0)] = 0):
    response.headers["Cache-Control"] = "private, no-store"
    query = db.query(ArenaAssessmentAppeal).filter_by(user_id=user.id)
    total = query.count()
    appeals = query.order_by(ArenaAssessmentAppeal.created_at.desc(), ArenaAssessmentAppeal.id.desc()).offset(offset).limit(limit).all()
    decisions = {item.appeal_id: item for item in db.query(ArenaAppealDecision).filter(
        ArenaAppealDecision.appeal_id.in_([item.id for item in appeals])
    ).all()} if appeals else {}
    return {"appeals": [_payload(item, decisions.get(item.id)) for item in appeals],
            "total": total, "limit": limit, "offset": offset}


@router.get("/eligible")
def eligible_submissions(response: Response, db: DB, user: Learner,
                         limit: Annotated[int, Query(ge=1, le=50)] = 20,
                         offset: Annotated[int, Query(ge=0)] = 0):
    """List this learner's graded records without SQL or private fixtures."""
    response.headers["Cache-Control"] = "private, no-store"
    query = (db.query(ArenaSubmission, ArenaMissionVersion)
             .join(ArenaAttempt, ArenaSubmission.attempt_id == ArenaAttempt.id)
             .join(ArenaMissionVersion, ArenaSubmission.mission_version_id == ArenaMissionVersion.id)
             .filter(ArenaAttempt.user_id == user.id))
    total = query.count()
    rows = query.order_by(ArenaSubmission.created_at.desc(), ArenaSubmission.id.desc()).offset(offset).limit(limit).all()
    appeals = {item.submission_id: item.id for item in db.query(ArenaAssessmentAppeal).filter(
        ArenaAssessmentAppeal.user_id == user.id,
        ArenaAssessmentAppeal.submission_id.in_([submission.id for submission, _ in rows]),
    ).all()} if rows else {}
    return {"submissions": [{
        "id": submission.id,
        "mission_slug": version.slug,
        "mission_title": version.definition.get("title", version.slug),
        "mission_version": version.version,
        "score": submission.result.get("score"),
        "passed": submission.result.get("passed"),
        "evaluated_at": submission.created_at,
        "appeal_id": appeals.get(submission.id),
    } for submission, version in rows], "total": total, "limit": limit, "offset": offset}


@router.get("/reviews")
def review_queue(response: Response, db: DB, reviewer: Reviewer,
                 limit: Annotated[int, Query(ge=1, le=50)] = 20,
                 offset: Annotated[int, Query(ge=0)] = 0):
    response.headers["Cache-Control"] = "private, no-store"
    query = (db.query(ArenaAssessmentAppeal)
             .outerjoin(ArenaAppealDecision, ArenaAppealDecision.appeal_id == ArenaAssessmentAppeal.id)
             .filter(ArenaAppealDecision.id.is_(None),
                     ArenaAssessmentAppeal.user_id != reviewer.id))
    total = query.count()
    appeals = query.order_by(ArenaAssessmentAppeal.created_at, ArenaAssessmentAppeal.id).offset(offset).limit(limit).all()
    return {"appeals": [_payload(item, None) for item in appeals],
            "total": total, "limit": limit, "offset": offset}


@router.post("/{appeal_id}/decision")
def decide_appeal(appeal_id: UUID, body: AppealResolution, response: Response,
                  db: DB, reviewer: Reviewer):
    response.headers["Cache-Control"] = "private, no-store"
    appeal = db.query(ArenaAssessmentAppeal).filter_by(id=appeal_id).with_for_update().first()
    if appeal is None:
        raise HTTPException(404, "Appeal not found.")
    if appeal.user_id == reviewer.id:
        raise HTTPException(403, "A learner cannot decide their own appeal.")
    if db.query(ArenaAppealDecision).filter_by(appeal_id=appeal.id).first():
        raise HTTPException(409, "Appeal already has a decision.")
    decision = ArenaAppealDecision(
        appeal_id=appeal.id, reviewer_clerk_id=reviewer.clerk_user_id,
        decision=body.decision, rationale=body.rationale,
    )
    db.add(decision)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Appeal already has a decision.") from None
    return _payload(appeal, decision)
