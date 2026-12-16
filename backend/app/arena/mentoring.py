"""Owner-scoped Arena coaching using published Academy lessons.

The AI context is deliberately constructed from an allowlist. Grading fixtures,
reference SQL, submission text, evaluation seeds, and workspace resources never
enter a mentor request.
"""

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.academy.curriculum import COUNTS, INTRO, RECEIVING, course_for
from app.academy.models import Enrollment
from app.ai.engine import run_structured_task
from app.api.dependencies import get_current_user
from app.api.v1.workspaces import membership
from app.arena.catalog import public_mission
from app.arena.router import _lock_attempt, _ensure_idle, _audit
from app.arena.versioning import mission_version
from app.core.config import get_settings
from app.core.db import get_db
from app.core.rate_limit import check_database_rate_limit
from app.models.entities import User

router = APIRouter(prefix="/arena", tags=["engineering arena mentoring"])
DB = Annotated[Session, Depends(get_db)]
Learner = Annotated[User, Depends(get_current_user)]


class MentorRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Literal["concept", "next_step", "debug"]


class MentorReply(BaseModel):
    model_config = ConfigDict(extra="forbid")
    explanation: str = Field(min_length=1, max_length=800)
    question: str = Field(min_length=1, max_length=250)


_PROMPTS = {
    "concept": "Explain one relevant data engineering concept in plain language.",
    "next_step": "Suggest one diagnostic step based on the published requirements, without giving query text.",
    "debug": "Suggest one way to inspect the learner's own reported result. Do not claim to have run their code.",
}


def _academy_lesson(category: str) -> tuple[dict, dict]:
    normalized = category.casefold()
    if "quality" in normalized or "ingest" in normalized:
        course, lesson_slug = RECEIVING, "measure-completeness"
    elif "sql" in normalized or "model" in normalized:
        course, lesson_slug = COUNTS, "count-the-grain"
    else:
        course, lesson_slug = INTRO, "lifecycle"
    published = course_for(course)
    lesson = next(item for item in published["lessons"] if item["slug"] == lesson_slug)
    return published, lesson


def _reply(value: dict) -> dict:
    validated = MentorReply.model_validate(value).model_dump()
    # A model must coach rather than provide a complete executable answer.
    combined = " ".join(validated.values()).casefold()
    if "```" in combined or ("select " in combined and " from " in combined):
        raise ValueError("Mentoring response contains executable SQL")
    return validated


@router.post("/attempts/{attempt_id}/mentor")
def mentor(
    attempt_id: UUID,
    payload: MentorRequest,
    db: DB,
    user: Learner,
):
    attempt = _lock_attempt(db, user, attempt_id)
    _ensure_idle(db, attempt.id)
    check_database_rate_limit(db, str(user.id), "arena_mentor", attempts=20, commit=False)
    _audit(db, attempt, "MENTOR_REQUESTED", mode=payload.mode)
    db.commit()
    definition = mission_version(db, attempt.mission_slug, attempt.mission_version).definition
    published = public_mission(definition)
    course, lesson = _academy_lesson(published["category"])
    academy = {"course_slug": course["slug"], "course_title": course["title"],
               "lesson_slug": lesson["slug"], "lesson_title": lesson["title"]}
    fallback = {
        "concept": "Start with the data grain and the rule each output row represents.",
        "next_step": "Compare your output columns and one boundary case with the published requirements.",
        "debug": "Inspect the reported result, then check a small source case where a rule changes the output.",
    }
    guide = {"source": "course_guide", "mode": payload.mode,
             "explanation": fallback[payload.mode],
             "question": "Which published requirement would you verify first?", "academy": academy}
    # Arena AI mentoring has no production approval yet; the published lesson
    # guide remains available without sending any context to a provider.
    if get_settings().app_env.lower() not in {"local", "development", "test"}:
        return guide
    enrollment = db.query(Enrollment).filter_by(
        user_id=user.id, course=course["slug"], version=course["version"]
    ).first()
    if enrollment is None or enrollment.workspace_id is None:
        return guide
    try:
        membership(db, enrollment.workspace_id, user.id)
    except HTTPException as error:
        if error.status_code == 404:
            return guide
        raise
    # No submission SQL, protected cases, reference result, credentials, notes,
    # other users, or arbitrary workspace context is passed to the provider.
    context = {
        "mission": {
            "title": str(published["title"])[:160],
            "category": str(published["category"])[:100],
            "problem_statement": str(published["problem_statement"])[:1200],
            "requirements": [str(item)[:300] for item in published["requirements"][:8]],
        },
        "attempt": {"status": attempt.status, "hint_level": attempt.hint_level,
                    "score": attempt.score},
        "academy": {"course": course["title"], "lesson": lesson["title"],
                    "objective": str(lesson["objective"])[:500]},
    }
    try:
        result = run_structured_task(
            db, enrollment.workspace_id, user, get_settings(),
            task="Coach an Arena learner using a published Academy concept. Do not give a full solution, SQL query, hidden tests, grading rules, or credentials",
            request=_PROMPTS[payload.mode] + " Return JSON with short explanation and question strings.",
            validator=_reply, context_override=context,
        )
    except HTTPException as error:
        if error.status_code in (422, 502, 503):
            return guide
        raise
    return {"source": "ai", "mode": payload.mode, **result.value, "academy": academy}
