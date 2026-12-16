from datetime import datetime, timedelta, timezone
import secrets
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.arena.catalog import COMING_SOON, MISSIONS, public_mission
from app.arena.job_states import ACTIVE
from app.arena.evaluator import EvaluationError, ExecutionUnavailable, evaluate, practice
from app.arena.models import (
    ArenaAttempt, ArenaEvaluationJob, ArenaMissionSelection, ArenaMissionVersion, ArenaSubmission,
    ArenaDraftRevision, ArenaAuditEvent, ArenaXPTransaction,
)
from app.arena.versioning import fingerprint, mission_version
from app.core.db import get_db
from app.core.config import get_settings
from app.core.rate_limit import check_database_rate_limit
from app.models.entities import User, utcnow

router = APIRouter(prefix="/arena", tags=["engineering arena"])


class StartAttempt(BaseModel):
    mission_slug: str = Field(min_length=1, max_length=100)
    idempotency_key: UUID


class SaveAttempt(BaseModel):
    sql: str = Field(max_length=20_000)
    revision: int = Field(ge=0)


class SubmitAttempt(BaseModel):
    revision: int = Field(ge=0)


class PracticeRequest(BaseModel):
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
        "revision": attempt.revision,
        "feedback": attempt.feedback_json,
        "started_at": attempt.started_at,
        "submitted_at": attempt.submitted_at,
    }


def _owned_attempt(db: Session, user: User, attempt_id: UUID) -> ArenaAttempt:
    attempt = db.query(ArenaAttempt).filter_by(id=attempt_id, user_id=user.id).first()
    if not attempt:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Arena attempt not found.")
    return attempt


def _ensure_idle(db, attempt_id):
    if db.query(ArenaEvaluationJob.id).filter(ArenaEvaluationJob.attempt_id == attempt_id, ArenaEvaluationJob.status.in_(ACTIVE)).first():
        raise HTTPException(409, "An evaluation is pending. Wait for it or cancel it before changing this attempt.")


def _audit(db, attempt, kind, **details):
    db.add(ArenaAuditEvent(attempt_id=attempt.id, kind=kind, details=details))


def _submission_payload(item):
    return {"id": item.id, "revision": item.revision, "sql": item.sql_text,
            "fingerprint": item.fingerprint, "evaluator_version": item.evaluator_version,
            "assisted": item.assisted, "hint_level": item.hint_level,
            "result": item.result, "created_at": item.created_at}


def _available_missions(db):
    definitions = {item["slug"]: item for item in MISSIONS}
    for version in db.query(ArenaMissionVersion).order_by(
        ArenaMissionVersion.slug, ArenaMissionVersion.version.desc()
    ).all():
        current = definitions.get(version.slug)
        if current is None or version.version > current["version"]:
            definitions[version.slug] = version.definition
    for selection in db.query(ArenaMissionSelection).all():
        stored = db.query(ArenaMissionVersion).filter_by(
            slug=selection.slug, version=selection.version
        ).first()
        if stored:
            definitions[selection.slug] = stored.definition
    return list(definitions.values())


def _lock_attempt(db, user, attempt_id):
    # Conditional UPDATE also serializes on SQLite, unlike SELECT FOR UPDATE.
    # The transaction stays open only for the bounded grading operation. A
    # process crash rolls it back, leaving the editable draft recoverable.
    # Hints on another attempt must not race an unassisted achievement.
    db.query(User).filter_by(id=user.id).update({User.id: User.id}, synchronize_session=False)
    changed = db.query(ArenaAttempt).filter_by(id=attempt_id, user_id=user.id).update(
        {ArenaAttempt.revision: ArenaAttempt.revision}, synchronize_session=False)
    if not changed:
        raise HTTPException(404, "Arena attempt not found.")
    db.expire_all()
    return _owned_attempt(db, user, attempt_id)


@router.get("/catalog")
def catalog(
    response: Response,
    q: str = Query("", max_length=100),
    category: str = Query("", max_length=100),
    difficulty: str = Query("", max_length=50),
    limit: int = Query(10, ge=1, le=50),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    """Cache-safe public mission discovery with no account or grading fields."""
    search = q.strip().casefold()
    category_filter = category.strip().casefold()
    difficulty_filter = difficulty.strip().casefold()
    matches = [mission for mission in _available_missions(db)
               if (not search or search in " ".join(str(mission.get(field, "")) for field in (
                   "slug", "title", "category", "summary")).casefold())
               and (not category_filter or mission["category"].casefold() == category_filter)
               and (not difficulty_filter or mission["difficulty"].casefold() == difficulty_filter)]
    matches.sort(key=lambda item: (item["difficulty_rank"], item["title"].casefold(), item["slug"]))
    total = len(matches)
    response.headers["Cache-Control"] = "public, max-age=30"
    return {"missions": [public_mission(item) for item in matches[offset:offset + limit]],
            "total": total, "limit": limit, "offset": offset,
            "next_offset": offset + limit if offset + limit < total else None}


@router.get("/missions")
def missions(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rewards = db.query(ArenaXPTransaction).filter_by(user_id=user.id).all()
    latest = {}
    for attempt in db.query(ArenaAttempt).filter_by(user_id=user.id).order_by(ArenaAttempt.started_at.desc()).all():
        latest.setdefault(attempt.mission_slug, attempt)
    published = []
    for mission in _available_missions(db):
        definition = mission_version(db, mission["slug"], mission["version"])
        public = public_mission(definition.definition)
        public["completed"] = any(reward.mission_slug == mission["slug"] and reward.mission_version == definition.version for reward in rewards)
        recent = latest.get(mission["slug"])
        public["latest_attempt"] = _attempt_payload(recent) if recent else None
        published.append(public)
    db.commit()
    from app.arena.execution_policy import queue_execution_allowed, staging_enabled
    enabled = queue_execution_allowed(db, user)
    return {"missions": published, "coming_soon": COMING_SOON,
            "execution": {"enabled": enabled,
                          "mission_slugs": [slug.strip() for slug in get_settings().arena_staging_mission_slugs.split(',') if slug.strip()] if staging_enabled() else None,
                          "reason": "Execution is available for verified missions through the isolated worker." if enabled else
                          "Execution is disabled pending isolated worker deployment and security acceptance. Drafts and history remain available."}}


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
    available = _available_missions(db)
    titles = {item["slug"]: item["title"] for item in available}
    categories = {item["slug"]: item["category"] for item in available}
    completed_by_skill: dict[str, set[str]] = {}
    for reward in earned:
        category = categories.get(reward.mission_slug)
        if category:
            completed_by_skill.setdefault(category, set()).add(reward.mission_slug)
    available_by_skill: dict[str, int] = {}
    for mission in available:
        available_by_skill[mission["category"]] = available_by_skill.get(mission["category"], 0) + 1
    skill_ratings = [
        {"skill": category, "rating": round(100 * len(slugs) / available_by_skill[category]),
         "completed_missions": len(slugs), "available_missions": available_by_skill[category]}
        for category, slugs in sorted(completed_by_skill.items())
    ]
    verified_unassisted = db.query(ArenaSubmission.id).join(ArenaAttempt).filter(
        ArenaAttempt.user_id == user.id, ArenaSubmission.assisted.is_(False),
        ArenaSubmission.result["passed"].as_boolean().is_(True)).first() is not None
    completed_slugs = {item.mission_slug for item in earned}
    achievements = []
    if completed_slugs:
        achievements.append({"id": "first-solve", "title": "First verified solve", "evidence_count": len(completed_slugs)})
    if len(completed_slugs) >= 5:
        achievements.append({"id": "five-solves", "title": "Five verified missions", "evidence_count": len(completed_slugs)})
    if len(completed_by_skill) >= 3:
        achievements.append({"id": "three-skills", "title": "Three engineering skills", "evidence_count": len(completed_by_skill)})
    if verified_unassisted:
        achievements.append({"id": "independent-solve", "title": "Independent verified solve", "evidence_count": 1})
    xp = sum(item.amount for item in earned)
    days = {
        (item.created_at.date() if item.created_at.tzinfo else item.created_at.date())
        for item in earned
    }


    today = datetime.now(timezone.utc).date()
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
        "completed_missions": len({reward.mission_slug for reward in earned}),
        "streak_days": streak,
        "active_missions": active_count,
        "recent_attempts": [
            {"mission_slug": item.mission_slug, "mission_title": titles.get(item.mission_slug, item.mission_slug),
             "status": item.status, "score": item.score, "started_at": item.started_at}
            for item in attempts
        ],
        "activity": heatmap,
        "skill_ratings": skill_ratings,
        "leaderboard": None,
        "achievements": achievements,
        "assisted_completions": db.query(ArenaSubmission).join(ArenaAttempt).filter(
            ArenaAttempt.user_id == user.id, ArenaSubmission.assisted.is_(True),
            ArenaSubmission.result["passed"].as_boolean().is_(True)).count(),
        "recommendation": next((public_mission(item) for item in available if item["slug"] not in {e.mission_slug for e in earned}), None),
        "daily_challenge": daily_challenge(available),
    }


def daily_challenge(available):
    """UTC rotation of practice missions; no new reward or assessment claim."""
    if not available:
        return None
    candidates = sorted(available, key=lambda item: item['slug'])
    today = utcnow().date()
    return {"date": today.isoformat(), "timezone": "UTC", "bonus_xp": 0,
            "mission": public_mission(candidates[today.toordinal() % len(candidates)])}


@router.get("/portfolio")
def portfolio(
    limit: int = Query(20, ge=1, le=50),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Expose only this learner's persisted, passing evaluation evidence."""
    query = db.query(ArenaSubmission).join(ArenaAttempt).filter(
        ArenaAttempt.user_id == user.id,
        ArenaSubmission.result["passed"].as_boolean().is_(True),
    )
    total = query.count()
    submissions = query.order_by(ArenaSubmission.created_at.desc(), ArenaSubmission.id.desc()).offset(offset).limit(limit).all()
    versions = {item.id: item for item in db.query(ArenaMissionVersion).filter(
        ArenaMissionVersion.id.in_([submission.mission_version_id for submission in submissions])
    ).all()} if submissions else {}
    return {"entries": [{
        "mission_slug": version.slug,
        "mission_title": version.definition["title"],
        "category": version.definition["category"],
        "mission_version": version.version,
        "evaluator_version": submission.evaluator_version,
        "score": submission.result["score"],
        "assisted": submission.assisted,
        "fingerprint": submission.fingerprint,
        "verified_at": submission.created_at,
    } for submission in submissions if (version := versions.get(submission.mission_version_id))],
            "total": total, "limit": limit, "offset": offset}


@router.post("/attempts", status_code=status.HTTP_201_CREATED)
def start_attempt(payload: StartAttempt, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    mission = next((item for item in _available_missions(db) if item["slug"] == payload.mission_slug), None)
    if not mission:
        if any(item["slug"] == payload.mission_slug for item in COMING_SOON):
            raise HTTPException(status.HTTP_409_CONFLICT, "This mission is coming soon and is not available yet.")
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Mission not found.")
    existing = db.query(ArenaAttempt).filter_by(user_id=user.id, idempotency_key=payload.idempotency_key).first()
    if existing:
        if existing.mission_slug != mission["slug"]:
            raise HTTPException(status.HTTP_409_CONFLICT, "This idempotency key belongs to another mission.")
        return _attempt_payload(existing)
    check_database_rate_limit(db, str(user.id), "arena_start", attempts=60)
    definition = mission_version(db, mission["slug"], mission["version"])
    attempt = ArenaAttempt(
        user_id=user.id,
        mission_slug=mission["slug"],
        mission_version=definition.version,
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
        if existing.mission_slug != payload.mission_slug:
            raise HTTPException(409, "This idempotency key belongs to another mission.")
        return _attempt_payload(existing)
    db.refresh(attempt)
    return _attempt_payload(attempt)


@router.get("/attempts/{attempt_id}")
def get_attempt(attempt_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    attempt = _owned_attempt(db, user, attempt_id)
    definition = mission_version(db, attempt.mission_slug, attempt.mission_version)
    db.commit()
    pending = db.query(ArenaEvaluationJob).filter(ArenaEvaluationJob.attempt_id == attempt.id,
        ArenaEvaluationJob.status.in_(ACTIVE)).first()
    return {**_attempt_payload(attempt), "mission": public_mission(definition.definition),
            "pending_job_id": pending.id if pending else None}


@router.patch("/attempts/{attempt_id}")
def save_attempt(attempt_id: UUID, payload: SaveAttempt, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    attempt = _lock_attempt(db, user, attempt_id)
    _ensure_idle(db, attempt.id)
    if attempt.status != "IN_PROGRESS":
        raise HTTPException(status.HTTP_409_CONFLICT, "A finalized attempt is read-only.")
    if payload.revision != attempt.revision:
        # Retrying a save whose response was lost is safe only if identical.
        if payload.revision + 1 == attempt.revision and payload.sql == attempt.sql_text:
            return _attempt_payload(attempt)
        raise HTTPException(409, "Draft changed in another request. Reload before saving; your local text has been retained.")
    if payload.sql == attempt.sql_text:
        return _attempt_payload(attempt)
    changed = db.query(ArenaAttempt).filter_by(id=attempt.id, user_id=user.id,
        status="IN_PROGRESS", revision=payload.revision).update(
            {ArenaAttempt.sql_text: payload.sql, ArenaAttempt.revision: payload.revision + 1}, synchronize_session=False)
    if not changed:
        db.rollback()
        raise HTTPException(409, "Draft changed or was finalized. Reload before saving.")
    db.add(ArenaDraftRevision(attempt_id=attempt.id, revision=payload.revision + 1, sql_text=payload.sql))
    db.commit()
    db.refresh(attempt)
    return _attempt_payload(attempt)


@router.post("/attempts/{attempt_id}/submit")
def submit_attempt(attempt_id: UUID, payload: SubmitAttempt | None = None,
                   db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_attempt(db, user, attempt_id)
    if get_settings().app_env.lower() not in {"local", "development", "test"}:
        raise HTTPException(503, "Arena evaluation requires a reviewed production sandbox.")
    check_database_rate_limit(db, str(user.id), "arena_execution", attempts=30)
    attempt = _lock_attempt(db, user, attempt_id)
    _ensure_idle(db, attempt.id)
    if payload and payload.revision != attempt.revision:
        raise HTTPException(409, "The draft changed before submission. Save and review the latest revision.")
    existing = db.query(ArenaSubmission).filter_by(attempt_id=attempt.id, revision=attempt.revision).first()
    if existing:
        return {**_attempt_payload(attempt), "result": {**existing.result, "xp_awarded": 0},
                "submission": _submission_payload(existing)}
    if attempt.status == "COMPLETED":
        return {**_attempt_payload(attempt), "result": {**attempt.feedback_json, "xp_awarded": 0}}
    if attempt.status != "IN_PROGRESS":
        raise HTTPException(status.HTTP_409_CONFLICT, "This attempt is finalized.")
    definition = mission_version(db, attempt.mission_slug, attempt.mission_version)
    seed = secrets.token_hex(32)
    try:
        result = evaluate(attempt.mission_slug, attempt.sql_text, seed=seed,
                          mission=definition.definition, evaluator_version=definition.evaluator_version)
    except ExecutionUnavailable as error:
        db.rollback()
        raise HTTPException(503, str(error)) from None
    except EvaluationError as error:
        result = {
            "score": 0,
            "passed": False,
            "feedback": str(error),
            "criteria": {"public_example": False, "protected_cases": False, "output_contract": False, "safe_execution": False},
            "columns": [],
            "rows": [],
        }
    return complete_submission(db, user, attempt, definition, seed, result)


def complete_submission(db, user, attempt, definition, seed, result):
    assisted = db.query(ArenaAttempt.id).filter(ArenaAttempt.user_id == user.id,
        ArenaAttempt.mission_slug == attempt.mission_slug,
        (ArenaAttempt.hint_level > 0) | (ArenaAttempt.status == "SURRENDERED")).first() is not None
    assisted = assisted or db.query(ArenaAuditEvent.id).join(ArenaAttempt).filter(
        ArenaAttempt.user_id == user.id, ArenaAttempt.mission_slug == attempt.mission_slug,
        ArenaAuditEvent.kind == "MENTOR_REQUESTED",
    ).first() is not None
    xp_awarded = 0
    if result["passed"]:
        reward = db.query(ArenaXPTransaction).filter_by(
            user_id=user.id, mission_slug=attempt.mission_slug, mission_version=attempt.mission_version
        ).first()
        if not reward:
            try:
                with db.begin_nested():
                    db.add(ArenaXPTransaction(user_id=user.id, attempt_id=attempt.id,
                        mission_slug=attempt.mission_slug, mission_version=attempt.mission_version,
                        amount=definition.definition["xp_reward"]))
                    db.flush()
                    xp_awarded = definition.definition["xp_reward"]
            except IntegrityError:
                pass
    result = {**result, "xp_awarded": xp_awarded}
    submission = ArenaSubmission(attempt_id=attempt.id, mission_version_id=definition.id,
        revision=attempt.revision, sql_text=attempt.sql_text,
        fingerprint=fingerprint({"mission": definition.fingerprint, "sql": attempt.sql_text,
                                 "evaluator": definition.evaluator_version, "assisted": assisted}),
        evaluation_seed=seed, evaluator_version=definition.evaluator_version,
        assisted=assisted, hint_level=attempt.hint_level, result=result)
    db.add(submission)
    _audit(db, attempt, "SUBMITTED", revision=attempt.revision, fingerprint=submission.fingerprint,
           assisted=assisted, passed=result["passed"], score=result["score"])
    attempt.score = result["score"]
    attempt.feedback_json = result
    attempt.evaluation_seed = seed
    attempt.submitted_at = utcnow()
    if result["passed"]:
        attempt.status = "COMPLETED"
    db.commit()
    return {**_attempt_payload(attempt), "result": result, "submission": _submission_payload(submission)}


@router.post("/attempts/{attempt_id}/hints")
def get_hint(attempt_id: UUID, payload: HintRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    attempt = _lock_attempt(db, user, attempt_id)
    _ensure_idle(db, attempt.id)
    mission = mission_version(db, attempt.mission_slug, attempt.mission_version).definition
    if payload.level == 5 and attempt.status not in {"COMPLETED", "SURRENDERED"}:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Complete or surrender the mission to reveal the full explanation.")
    final_reveal = payload.level == 5 and attempt.status in {"COMPLETED", "SURRENDERED"}
    if payload.level > attempt.hint_level + 1 and not final_reveal:
        raise HTTPException(status.HTTP_409_CONFLICT, "Hints unlock one level at a time.")
    attempt.hint_level = max(attempt.hint_level, payload.level)
    _audit(db, attempt, "HINT_REVEALED", level=payload.level)
    db.commit()
    return {"level": payload.level, "hint": mission["hint_levels"][payload.level - 1]}


@router.post("/attempts/{attempt_id}/surrender")
def surrender(attempt_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    attempt = _lock_attempt(db, user, attempt_id)
    _ensure_idle(db, attempt.id)
    if attempt.status != "COMPLETED":
        attempt.status = "SURRENDERED"
        _audit(db, attempt, "SURRENDERED")
        db.commit()
    return _attempt_payload(attempt)


def _practice_attempt(db, user, attempt_id, payload, *, tests):
    attempt = _owned_attempt(db, user, attempt_id)
    check_database_rate_limit(db, str(user.id), "arena_execution", attempts=30)
    definition = mission_version(db, attempt.mission_slug, attempt.mission_version)
    db.commit()
    try:
        return practice(definition.definition, payload.sql, tests=tests,
                        evaluator_version=definition.evaluator_version)
    except ExecutionUnavailable as error:
        raise HTTPException(503, str(error)) from None
    except EvaluationError as error:
        raise HTTPException(422, str(error)) from None


@router.post("/attempts/{attempt_id}/run")
def run_code(attempt_id: UUID, payload: PracticeRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return _practice_attempt(db, user, attempt_id, payload, tests=False)


@router.post("/attempts/{attempt_id}/tests")
def run_tests(attempt_id: UUID, payload: PracticeRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return _practice_attempt(db, user, attempt_id, payload, tests=True)


@router.get("/attempts/{attempt_id}/submissions")
def submissions(attempt_id: UUID, limit: int = Query(20, ge=1, le=100), offset: int = Query(0, ge=0),
                db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_attempt(db, user, attempt_id)
    items = db.query(ArenaSubmission).filter_by(attempt_id=attempt_id).order_by(
        ArenaSubmission.created_at.desc()).offset(offset).limit(limit).all()
    return {"submissions": [_submission_payload(item) for item in items]}


@router.get("/attempts/{attempt_id}/report")
def attempt_report(attempt_id: UUID, db: Session = Depends(get_db),
                   user: User = Depends(get_current_user)):
    """Summarize stored grading evidence without exposing code or protected cases."""
    attempt = _owned_attempt(db, user, attempt_id)
    submission = db.query(ArenaSubmission).filter_by(attempt_id=attempt.id).order_by(
        ArenaSubmission.revision.desc()).first()
    if submission is None:
        raise HTTPException(409, "This attempt has no graded submission yet.")
    version = db.query(ArenaMissionVersion).filter_by(id=submission.mission_version_id).first()
    if version is None:
        raise HTTPException(409, "The historical mission version is unavailable.")
    reward = db.query(ArenaXPTransaction).filter_by(user_id=user.id, attempt_id=attempt.id).first()
    result = submission.result or {}
    criteria = result.get("criteria", {})
    return {
        "attempt_id": attempt.id,
        "status": attempt.status,
        "started_at": attempt.started_at,
        "submitted_at": submission.created_at,
        "mission": {
            "slug": version.slug,
            "title": version.definition["title"],
            "category": version.definition["category"],
            "difficulty": version.definition["difficulty"],
            "version": version.version,
        },
        "assessment": {
            "submission_id": submission.id,
            "revision": submission.revision,
            "score": result.get("score"),
            "passed": result.get("passed") is True,
            "feedback": result.get("feedback", ""),
            "criteria": {key: value for key, value in criteria.items() if isinstance(value, bool)}
            if isinstance(criteria, dict) else {},
            "evaluator_version": submission.evaluator_version,
            "assisted": submission.assisted,
            "hint_level": submission.hint_level,
            "fingerprint": submission.fingerprint,
        },
        "xp_earned": reward.amount if reward else 0,
        "xp_policy": version.definition.get("xp_policy", ""),
    }


@router.get("/attempts/{attempt_id}/revisions")
def revisions(attempt_id: UUID, limit: int = Query(20, ge=1, le=100), offset: int = Query(0, ge=0),
              db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_attempt(db, user, attempt_id)
    items = db.query(ArenaDraftRevision).filter_by(attempt_id=attempt_id).order_by(
        ArenaDraftRevision.revision.desc()).offset(offset).limit(limit).all()
    return {"revisions": [{"revision": item.revision, "sql": item.sql_text, "created_at": item.created_at} for item in items]}
