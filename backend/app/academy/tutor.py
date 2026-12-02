"""Read-only coaching from course material and the learner's own lab status."""
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app.academy.curriculum import COLUMNS, ROWS, course_for, exercise
from app.ai.engine import run_structured_task
from app.api.v1.workspaces import membership
from app.core.config import get_settings
from app.models.entities import PipelineRun


class TutorRequest(BaseModel):
    mode: Literal["beginner", "sql", "hint", "interview", "debug"]


class Coaching(BaseModel):
    model_config = ConfigDict(extra="forbid")
    explanation: str = Field(min_length=1, max_length=1600)
    question: str = Field(min_length=1, max_length=400)


PROMPTS = {
    "beginner": "Explain the lesson in everyday language using one row of the teaching dataset.",
    "sql": "Walk through the lesson's example query. Ask the learner to predict an output.",
    "hint": "Give the smallest next hint for the practice task. Leave the solution to the learner.",
    "interview": "Ask an interview question about this lesson and suggest what evidence to discuss.",
    "debug": "Use the recorded lab status to suggest one diagnostic check and ask what the learner observes.",
}


def coach(db, user, item, lesson, mode):
    run = db.get(PipelineRun, item.run_id) if item.run_id else None
    status = run.status.value if run else "No run yet"
    fallback = {
        "beginner": lesson["intro"],
        "sql": lesson["walkthrough"][0],
        "hint": lesson["walkthrough"][-1],
        "interview": lesson["objective"],
        "debug": f"Recorded lab status: {status}. Check the source and SQL submission before inspecting the worker run.",
    }
    guide = {
        "source": "course_guide",
        "explanation": fallback[mode],
        "question": lesson.get("interview", lesson["exercise"]) if mode == "interview" else lesson["exercise"],
    }
    if not item.workspace_id:
        return guide
    membership(db, item.workspace_id, user.id)
    context = {
        "course": course_for(item.course)["title"], "lesson": lesson["title"],
        "objective": lesson["objective"], "concept": lesson["body"],
        "example_sql": lesson["example_sql"], "assignment": lesson["exercise"],
        "synthetic_dataset": {"columns": COLUMNS, "rows": ROWS},
        "lab": exercise(item.course)["brief"], "run_status": status,
        "sql_passed": bool(item.passed_sql), "output_verified": bool(item.lab_passed_at),
    }
    try:
        result = run_structured_task(
            db, item.workspace_id, user, get_settings(),
            task="Coach a PyLake Academy learner. Guide their reasoning without solving their assignment or grading them",
            request=PROMPTS[mode] + " Return JSON with two short strings named explanation and question.",
            validator=lambda value: Coaching.model_validate(value).model_dump(),
            context_override=context,
        )
    except HTTPException as error:
        if error.status_code in (422, 502, 503):
            return guide
        raise
    return {"source": "ai", **result.value}
