import csv
from io import StringIO
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.academy import lab
from app.academy.tutor import TutorRequest, coach
from app.academy.certificates import certificate_pdf
from app.academy.curriculum import (
    CHECKS,
    COLUMNS,
    COUNTS,
    COURSES,
    ROWS,
    INTRO,
    PATHS,
    RECEIVING,
    QUESTIONS,
    course_for,
    lesson_for,
    public_course,
)
from app.academy.models import AssessmentAttempt, Credential, Enrollment
from app.api.dependencies import get_current_user
from app.core.rate_limit import check_database_rate_limit
from app.core.db import get_db
from app.models.entities import PipelineRun, User, utcnow

router = APIRouter(prefix="/academy", tags=["academy"])
DB = Annotated[Session, Depends(get_db)]
Learner = Annotated[User, Depends(get_current_user)]


class Check(BaseModel):
    answer: int = Field(ge=0, le=2)


class Note(BaseModel):
    text: str = Field(max_length=3000)
    bookmarked: bool = False


class Query(BaseModel):
    sql: str = Field(min_length=1, max_length=4000)
    submit: bool = False


class Submission(BaseModel):
    submission_key: UUID
    answers: dict[str, int] = Field(max_length=20)


class Visibility(BaseModel):
    public: bool


def enrollment(db, user, slug, *, write=False, required=True):
    course = course_for(slug)
    query = db.query(Enrollment).filter_by(
        user_id=user.id, course=slug, version=course["version"]
    )
    if write:
        # Serialize read/modify/write JSON progress and retries on SQLite and PostgreSQL.
        db.execute(
            update(User).where(User.id == user.id).values(updated_at=User.updated_at)
        )
    item = query.first()
    if not item and required:
        raise HTTPException(404, "Enroll in this course to save progress.")
    return item


def state(db, item):
    run = db.get(PipelineRun, item.run_id) if item.run_id else None
    credential = db.query(Credential).filter_by(enrollment_id=item.id).first()
    attempts = (
        db.query(AssessmentAttempt)
        .filter_by(enrollment_id=item.id)
        .order_by(AssessmentAttempt.created_at.desc())
        .all()
    )
    return {
        "course": item.course,
        "version": item.version,
        "lessons": item.lessons,
        "notes": item.notes,
        "passed_sql": item.passed_sql,
        "workspace_id": item.workspace_id,
        "dataset_id": item.dataset_id,
        "run_id": item.run_id,
        "run_status": run.status if run else None,
        "lab_passed": bool(item.lab_passed_at),
        "attempts": [
            {"score": a.score, "missed": a.missed, "date": a.created_at}
            for a in attempts
        ],
        "credential": {
            "id": credential.id,
            "public": credential.public,
            "revoked": bool(credential.revoked_at),
        }
        if credential
        else None,
    }


@router.get("/reference", include_in_schema=False)
def api_reference(request: Request):
    return request.app.openapi()


@router.get("/datasets/orders.csv", response_class=Response)
def orders_csv():
    content = StringIO()
    writer = csv.writer(content)
    writer.writerow(COLUMNS)
    writer.writerows(ROWS)
    return Response(
        content.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="orders.csv"'},
    )


@router.get("/catalog")
def catalog():
    return {
        "paths": PATHS,
        "courses": [
            {
                **{k: v for k, v in c.items() if k != "lessons"},
                "lesson_count": len(c["lessons"]),
                "lesson_index": [
                    {key: lesson[key] for key in ("slug", "title", "module")}
                    for lesson in c["lessons"]
                ],
                "minutes": sum(l["minutes"] for l in c["lessons"]),
            }
            for c in COURSES.values()
        ],
    }


@router.get("/courses/{slug}")
def course_detail(slug: str):
    return public_course(slug)


@router.get("/me")
def dashboard(db: DB, user: Learner):
    return [state(db, e) for e in db.query(Enrollment).filter_by(user_id=user.id).all()]


@router.post("/courses/{slug}/enroll")
def enroll(slug: str, db: DB, user: Learner):
    item = enrollment(db, user, slug, write=True, required=False)
    if not item:
        if (
            slug == COUNTS
            and not db.query(Credential)
            .join(Enrollment)
            .filter(
                Enrollment.user_id == user.id,
                Enrollment.course == INTRO,
                Credential.revoked_at.is_(None),
            )
            .first()
        ):
            raise HTTPException(409, "Complete Introduction to Data Engineering first.")
        item = Enrollment(
            user_id=user.id, course=slug, version=course_for(slug)["version"]
        )
        db.add(item)
    db.commit()
    return state(db, item)


@router.post("/courses/{slug}/lessons/{lesson}/check")
def check(slug: str, lesson: str, payload: Check, db: DB, user: Learner):
    item = enrollment(db, user, slug, write=True)
    index, content = lesson_for(slug, lesson)
    if content["prerequisite"] and content["prerequisite"] not in item.lessons:
        raise HTTPException(409, "Complete the previous lesson first.")
    passed = payload.answer == CHECKS[slug][index]
    if passed and lesson not in item.lessons:
        item.lessons = {**item.lessons, lesson: utcnow().isoformat()}
    db.commit()
    return {"passed": passed}


@router.put("/courses/{slug}/lessons/{lesson}/note")
def note(slug: str, lesson: str, payload: Note, db: DB, user: Learner):
    lesson_for(slug, lesson)
    item = enrollment(db, user, slug, write=True)
    item.notes = {**item.notes, lesson: payload.model_dump()}
    db.commit()
    return {"saved": True}


@router.post("/courses/{slug}/lessons/{lesson}/tutor")
def lesson_tutor(slug: str, lesson: str, payload: TutorRequest, db: DB, user: Learner):
    item = enrollment(db, user, slug)
    _, content = lesson_for(slug, lesson)
    return coach(db, user, item, content, payload.mode)


@router.post("/courses/{slug}/sql")
def sql(slug: str, payload: Query, db: DB, user: Learner):
    enrollment(db, user, slug)
    check_database_rate_limit(db, str(user.id), "academy_sql", attempts=180)
    result = lab.practice(payload.sql, slug, payload.submit)
    if result["passed"]:
        item = enrollment(db, user, slug, write=True)
        if item.passed_sql != payload.sql and item.run_id:
            raise HTTPException(
                409,
                "The lab already has a submitted query. Use Run SQL to explore alternatives.",
            )
        item.passed_sql = payload.sql
        db.commit()
    return result


@router.post("/courses/{slug}/lab")
def start_lab(slug: str, db: DB, user: Learner):
    item = enrollment(db, user, slug, write=True)
    run = lab.queue(db, item)
    db.commit()
    return {"run_id": run.id, "status": run.status}


@router.post("/courses/{slug}/receiving-workspace")
def receiving_workspace(slug: str, db: DB, user: Learner):
    if slug != RECEIVING:
        raise HTTPException(404, "Receiving lab not found")
    item = enrollment(db, user, slug, write=True)
    if not item.workspace_id:
        lab.provision_workspace(db, item)
    db.commit()
    return {"workspace_id": item.workspace_id}


@router.post("/courses/{slug}/lab/verify")
def verify_lab(slug: str, db: DB, user: Learner):
    item = enrollment(db, user, slug, write=True)
    result = lab.verify_output(db, item)
    db.commit()
    return result


@router.post("/courses/{slug}/assessment")
def assess(slug: str, payload: Submission, db: DB, user: Learner):
    item = enrollment(db, user, slug, write=True)
    if not item.lab_passed_at or not all(
        l["slug"] in item.lessons for l in course_for(slug)["lessons"]
    ):
        raise HTTPException(
            409, "Complete every lesson and verify the pipeline output first."
        )
    questions = QUESTIONS[slug]
    if set(payload.answers) != {q[0] for q in questions} or any(
        x not in (0, 1, 2) for x in payload.answers.values()
    ):
        raise HTTPException(400, "Select an answer for every question.")
    attempt = (
        db.query(AssessmentAttempt)
        .filter_by(enrollment_id=item.id, submission_key=payload.submission_key)
        .first()
    )
    if not attempt:
        missed = [k for k, _, _, correct in questions if payload.answers[k] != correct]
        score = 100 * (len(questions) - len(missed)) // len(questions)
        attempt = AssessmentAttempt(
            enrollment_id=item.id,
            submission_key=payload.submission_key,
            score=score,
            missed=missed,
        )
        db.add(attempt)
        if (
            score >= 80
            and not db.query(Credential).filter_by(enrollment_id=item.id).first()
        ):
            db.add(
                Credential(
                    enrollment_id=item.id,
                    recipient=user.full_name,
                    title=course_for(slug)["title"],
                )
            )
    db.commit()
    return {"score": attempt.score, "missed": attempt.missed}


def owned(db, user, identifier):
    credential = (
        db.query(Credential)
        .join(Enrollment)
        .filter(Credential.id == identifier, Enrollment.user_id == user.id)
        .first()
    )
    if not credential:
        raise HTTPException(404, "Credential not found")
    return credential


@router.patch("/certificates/{identifier}")
def visibility(identifier: UUID, payload: Visibility, db: DB, user: Learner):
    credential = owned(db, user, identifier)
    credential.public = payload.public
    db.commit()
    return {"public": credential.public}


@router.get("/certificates/{identifier}/pdf")
def download(identifier: UUID, db: DB, user: Learner):
    credential = owned(db, user, identifier)
    if credential.revoked_at:
        raise HTTPException(410, "This credential was revoked.")
    return Response(
        certificate_pdf(
            credential, db.get(Enrollment, credential.enrollment_id).version
        ),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="pylake-{identifier}.pdf"',
            "Cache-Control": "private, no-store",
        },
    )


@router.get("/verify/{identifier}")
def verify(identifier: UUID, db: DB, response: Response):
    response.headers["Cache-Control"] = "no-store"
    credential = db.get(Credential, identifier)
    if not credential or not credential.public:
        raise HTTPException(
            404, "No public credential is available for this identifier."
        )
    return {
        "id": credential.id,
        "recipient": credential.recipient,
        "course": credential.title,
        "curriculum_version": db.get(Enrollment, credential.enrollment_id).version,
        "issued_at": credential.issued_at,
        "status": "Revoked" if credential.revoked_at else "Valid",
    }
