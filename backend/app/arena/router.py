from datetime import date, datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.arena.catalog import COMING_SOON, MISSIONS, get_mission, public_mission
from app.arena.evaluator import EvaluationError, evaluate
from app.arena.models import ArenaAttempt, ArenaXPTransaction
from app.core.db import get_db
from app.core.rate_limit import check_database_rate_limit
from app.models.entities import User, utcnow

router = APIRouter(prefix="/arena", tags=["engineering arena"])


class StartAttempt(BaseModel):
    mission_slug: str = Field(min_length=1, max_length=100)
    idempotency_key: UUID


class SaveAttempt(BaseModel):
    sql: str = Field(max_length=20_000)


class HintRequest(BaseModel):
    level: int = Field(ge=1, le=5)


def _attempt_payload(attempt: ArenaAttempt) -> dict:
    return {
        "id": attempt.id,
        "mission_slug": attempt.mission_slug,
        "mission_version": attempt.mission_version,
        "sql": attempt.sql_text,
        "status": attempt.status,
        "score": attempt.score,
        "hint_level": attempt.hint_level,
        "feedback": attempt.feedback_json,
        "started_at": attempt.started_at,
        "submitted_at": attempt.submitted_at,
    }


def _owned_attempt(db: Session, user: User, attempt_id: UUID) -> ArenaAttempt:
    attempt = db.query(ArenaAttempt).filter_by(id=attempt_id, user_id=user.id).first()
    if not attempt:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Arena attempt not found.")
    return attempt


@router.get("/missions")
def missions(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rewards = db.query(ArenaXPTransaction).filter_by(user_id=user.id).all()
    completed = {reward.mission_slug for reward in rewards}
    latest = {}
    for attempt in db.query(ArenaAttempt).filter_by(user_id=user.id).order_by(ArenaAttempt.started_at.desc()).all():
        latest.setdefault(attempt.mission_slug, attempt)
    published = []
    for mission in MISSIONS:
        public = public_mission(mission)
        public["completed"] = mission["slug"] in completed
        recent = latest.get(mission["slug"])
        public["latest_attempt"] = _attempt_payload(recent) if recent else None
        published.append(public)
    return {"missions": published, "coming_soon": COMING_SOON}


@router.get("/dashboard")
def dashboard(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    earned = db.query(ArenaXPTransaction).filter_by(user_id=user.id).all()
    active_count = db.query(ArenaAttempt).filter_by(user_id=user.id, status="IN_PROGRESS").count()
    attempts = (
        db.query(ArenaAttempt)
        .filter_by(user_id=user.id)
        .order_by(ArenaAttempt.started_at.desc())
        .limit(12)
        .all()
    )
    xp = sum(item.amount for item in earned)
    days = {
        (item.created_at.date() if item.created_at.tzinfo else item.created_at.date())
        for item in earned
    }
    today = date.today()
    cursor = today if today in days else today - timedelta(days=1)
    streak = 0
    while cursor in days:
        streak += 1
        cursor -= timedelta(days=1)
    heatmap = []
    since = datetime.now(timezone.utc).date() - timedelta(days=83)
    grouped = {}
    for item in db.query(ArenaAttempt).filter(
        ArenaAttempt.user_id == user.id,
        ArenaAttempt.started_at >= datetime.now(timezone.utc) - timedelta(days=84),
    ).all():
        activity_day = item.started_at.date()
        grouped[activity_day] = grouped.get(activity_day, 0) + 1
    for offset in range(84):
        day = since + timedelta(days=offset)
        heatmap.append({"date": day.isoformat(), "attempts": grouped.get(day, 0)})
    level = min(7, 1 + xp // 500)
    thresholds = [0, 500, 1000, 1500, 2000, 2500, 3000]
    next_xp = thresholds[level] if level < 7 else None
    return {
        "engineer_level": level,
        "rank": ["Apprentice", "Junior Engineer", "Data Engineer", "Senior Engineer", "Lead Engineer", "Staff Engineer", "Principal Engineer"][level - 1],
        "xp": xp,
        "xp_to_next_level": max(0, next_xp - xp) if next_xp is not None else 0,
        "completed_missions": len(earned),
        "streak_days": streak,
        "active_missions": active_count,
        "recent_attempts": [
            {"mission_slug": item.mission_slug, "mission_title": get_mission(item.mission_slug)["title"] if get_mission(item.mission_slug) else item.mission_slug,
             "status": item.status, "score": item.score, "started_at": item.started_at}
            for item in attempts
        ],
        "activity": heatmap,
        "skill_ratings": [],
        "leaderboard": None,
        "achievements": [],
        "recommendation": next((public_mission(item) for item in MISSIONS if item["slug"] not in {e.mission_slug for e in earned}), None),
    }


@router.post("/attempts", status_code=status.HTTP_201_CREATED)
def start_attempt(payload: StartAttempt, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    mission = get_mission(payload.mission_slug)
    if not mission:
        if any(item["slug"] == payload.mission_slug for item in COMING_SOON):
            raise HTTPException(status.HTTP_409_CONFLICT, "This mission is coming soon and is not available yet.")
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Mission not found.")
    existing = db.query(ArenaAttempt).filter_by(user_id=user.id, idempotency_key=payload.idempotency_key).first()
    if existing:
        if existing.mission_slug != mission["slug"]:
            raise HTTPException(status.HTTP_409_CONFLICT, "This idempotency key belongs to another mission.")
        return _attempt_payload(existing)
    attempt = ArenaAttempt(
        user_id=user.id,
        mission_slug=mission["slug"],
        mission_version=mission["version"],
        idempotency_key=payload.idempotency_key,
    )
    db.add(attempt)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = db.query(ArenaAttempt).filter_by(user_id=user.id, idempotency_key=payload.idempotency_key).first()
        if not existing:
            raise HTTPException(status.HTTP_409_CONFLICT, "Attempt could not be created.") from None
        return _attempt_payload(existing)
    db.refresh(attempt)
    return _attempt_payload(attempt)


@router.get("/attempts/{attempt_id}")
def get_attempt(attempt_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return _attempt_payload(_owned_attempt(db, user, attempt_id))


@router.patch("/attempts/{attempt_id}")
def save_attempt(attempt_id: UUID, payload: SaveAttempt, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    attempt = _owned_attempt(db, user, attempt_id)
    if attempt.status == "SURRENDERED":
        raise HTTPException(status.HTTP_409_CONFLICT, "A surrendered attempt is read-only.")
    attempt.sql_text = payload.sql
    db.commit()
    db.refresh(attempt)
    return _attempt_payload(attempt)


@router.post("/attempts/{attempt_id}/submit")
def submit_attempt(attempt_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    attempt = _owned_attempt(db, user, attempt_id)
    if attempt.status == "SURRENDERED":
        raise HTTPException(status.HTTP_409_CONFLICT, "This attempt was surrendered.")
    check_database_rate_limit(db, str(user.id), "arena_sql_submit", attempts=30)
    try:
        result = evaluate(attempt.mission_slug, attempt.sql_text)
    except EvaluationError as error:
        result = {
            "score": 0,
            "passed": False,
            "feedback": str(error),
            "criteria": {"public_example": False, "protected_cases": False, "output_contract": False, "safe_execution": False},
            "columns": [],
            "rows": [],
        }
    attempt.score = max(attempt.score or 0, result["score"])
    attempt.feedback_json = result
    attempt.submitted_at = utcnow()
    if result["passed"]:
        attempt.status = "COMPLETED"
        reward = db.query(ArenaXPTransaction).filter_by(
            user_id=user.id, mission_slug=attempt.mission_slug, mission_version=attempt.mission_version
        ).first()
        if not reward:
            mission = get_mission(attempt.mission_slug)
            db.add(ArenaXPTransaction(
                user_id=user.id,
                attempt_id=attempt.id,
                mission_slug=attempt.mission_slug,
                mission_version=attempt.mission_version,
                amount=mission["xp_reward"],
            ))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        attempt = _owned_attempt(db, user, attempt_id)
        attempt.status = "COMPLETED" if result["passed"] else attempt.status
        attempt.feedback_json = result
        db.commit()
    return {**_attempt_payload(attempt), "result": result}


@router.post("/attempts/{attempt_id}/hints")
def get_hint(attempt_id: UUID, payload: HintRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    attempt = _owned_attempt(db, user, attempt_id)
    mission = get_mission(attempt.mission_slug)
    if not mission:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Mission not found.")
    if payload.level == 5 and attempt.status not in {"COMPLETED", "SURRENDERED"}:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Complete or surrender the mission to reveal the full explanation.")
    final_reveal = payload.level == 5 and attempt.status in {"COMPLETED", "SURRENDERED"}
    if payload.level > attempt.hint_level + 1 and not final_reveal:
        raise HTTPException(status.HTTP_409_CONFLICT, "Hints unlock one level at a time.")
    attempt.hint_level = max(attempt.hint_level, payload.level)
    db.commit()
    return {"level": payload.level, "hint": mission["hint_levels"][payload.level - 1]}


@router.post("/attempts/{attempt_id}/surrender")
def surrender(attempt_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    attempt = _owned_attempt(db, user, attempt_id)
    if attempt.status != "COMPLETED":
        attempt.status = "SURRENDERED"
        db.commit()
    return _attempt_payload(attempt)
