"""Fail-closed, versioned authoring workflow for SQL Arena missions."""

import json
import math
import re
import secrets
from copy import deepcopy
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.arena.catalog import COMING_SOON, get_mission
from app.arena.evaluator import EvaluationError, ExecutionUnavailable, evaluate
from app.arena.models import (
    ArenaMissionAuthoringEvent,
    ArenaMissionDraft,
    ArenaMissionSelection,
    ArenaMissionSelectionEvent,
    ArenaMissionVersion,
)
from app.arena.versioning import EVALUATOR_VERSION, fingerprint, mission_version, selected_version
from app.core.config import get_settings
from app.core.db import get_db
from app.models.entities import User, utcnow

router = APIRouter(prefix="/arena/authoring", tags=["engineering arena authoring"])
_IDENTIFIER = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,62}$")
_SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
_COLUMN_TYPES = {
    "VARCHAR",
    "DATE",
    "INTEGER",
    "BIGINT",
    "BOOLEAN",
    "DECIMAL",
    "TIMESTAMP",
    "DOUBLE",
}
_TEXT_FIELDS = (
    "title",
    "category",
    "summary",
    "business_context",
    "problem_statement",
    "resource_constraints",
)


class DraftCreate(BaseModel):
    definition: dict


class DraftUpdate(BaseModel):
    revision: int = Field(ge=1)
    definition: dict


class DraftRevision(BaseModel):
    revision: int = Field(ge=1)


class ReviewDecision(BaseModel):
    revision: int = Field(ge=1)
    approved: bool


class VersionSelection(BaseModel):
    version: int = Field(ge=1)
    expected_version: int = Field(ge=1)


def _author(user: User = Depends(get_current_user)) -> User:
    allowed = {
        item.strip()
        for item in get_settings().arena_author_ids.split(",")
        if item.strip()
    }
    if not user.clerk_user_id or user.clerk_user_id not in allowed:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Arena author access is not configured for this account.",
        )
    return user


def _json_scalar(value) -> bool:
    if value is None or isinstance(value, (str, bool, int)):
        return not isinstance(value, str) or len(value) <= 16_384
    return isinstance(value, float) and math.isfinite(value)


def validate_definition(raw: dict) -> dict:
    definition = deepcopy(raw)
    try:
        encoded = json.dumps(definition, allow_nan=False, separators=(",", ":"))
    except (TypeError, ValueError) as error:
        raise ValueError(
            "Mission definition must contain finite JSON values."
        ) from error
    if len(encoded.encode("utf-8")) > 256_000:
        raise ValueError("Mission definition exceeds the 256 KiB limit.")
    if "version" in definition:
        raise ValueError("Mission versions are assigned by the publishing service.")
    definition.setdefault("evaluator_type", EVALUATOR_VERSION)
    if definition["evaluator_type"] != EVALUATOR_VERSION:
        raise ValueError(
            "Only the versioned SQL result evaluator is currently available."
        )
    slug = definition.get("slug")
    if not isinstance(slug, str) or len(slug) > 100 or not _SLUG.fullmatch(slug):
        raise ValueError(
            "Mission slug must use lowercase letters, digits, and single hyphens."
        )
    if any(item["slug"] == slug for item in COMING_SOON):
        raise ValueError("A reserved coming-soon mission slug cannot be authored.")
    if any(
        not isinstance(definition.get(field), str) or not definition[field].strip()
        for field in _TEXT_FIELDS
    ):
        raise ValueError("Mission text fields must be non-empty strings.")
    if not isinstance(definition.get("difficulty"), str) or definition[
        "difficulty"
    ] not in {"Easy", "Medium", "Hard"}:
        raise ValueError("Mission difficulty must be Easy, Medium, or Hard.")
    for field, lower, upper in (
        ("difficulty_rank", 1, 10),
        ("estimated_minutes", 1, 240),
        ("xp_reward", 0, 5000),
    ):
        value = definition.get(field)
        if (
            not isinstance(value, int)
            or isinstance(value, bool)
            or not lower <= value <= upper
        ):
            raise ValueError(f"{field} is outside its supported range.")
    table = definition.get("table")
    if not isinstance(table, str) or not _IDENTIFIER.fullmatch(table):
        raise ValueError("Mission table must be a simple SQL identifier.")
    columns = definition.get("columns")
    if not isinstance(columns, list) or not 1 <= len(columns) <= 20:
        raise ValueError("Mission must define between 1 and 20 columns.")
    names = []
    for column in columns:
        if not isinstance(column, dict):
            raise ValueError("Each mission column must be an object.")
        name, kind, description = (
            column.get("name"),
            column.get("type"),
            column.get("description"),
        )
        if (
            not isinstance(name, str)
            or not _IDENTIFIER.fullmatch(name)
            or name.lower() in {item.lower() for item in names}
        ):
            raise ValueError(
                "Mission column names must be unique simple SQL identifiers."
            )
        if (
            not isinstance(kind, str)
            or kind not in _COLUMN_TYPES
            or not isinstance(description, str)
            or not description.strip()
            or len(description) > 1000
        ):
            raise ValueError("Mission column type or description is invalid.")
        names.append(name)

    def validate_rows(rows, label, maximum):
        if not isinstance(rows, list) or not 1 <= len(rows) <= maximum:
            raise ValueError(f"{label} must contain between 1 and {maximum} rows.")
        for row in rows:
            if (
                not isinstance(row, list)
                or len(row) != len(columns)
                or not all(_json_scalar(value) for value in row)
            ):
                raise ValueError(
                    f"Every {label} row must match the column count and contain bounded scalar values."
                )

    expected_columns = definition.get("expected_columns")
    if (
        not isinstance(expected_columns, list)
        or not 1 <= len(expected_columns) <= 20
        or not all(
            isinstance(item, str) and 1 <= len(item) <= 128 for item in expected_columns
        )
        or len({item.lower() for item in expected_columns}) != len(expected_columns)
    ):
        raise ValueError("Expected output columns must be a non-empty list of names.")
    validate_rows(definition.get("rows"), "Public fixture", 500)

    def validate_output_rows(rows, label):
        if not isinstance(rows, list) or len(rows) > 200:
            raise ValueError(f"{label} must be a list of at most 200 rows.")
        for row in rows:
            if (
                not isinstance(row, list)
                or len(row) != len(expected_columns)
                or not all(_json_scalar(value) for value in row)
            ):
                raise ValueError(
                    f"Every {label} row must match the expected output columns."
                )

    validate_output_rows(definition.get("expected_rows"), "Expected output")
    required = definition.get("required_columns")
    if not isinstance(required, list) or not all(item in names for item in required):
        raise ValueError("Required columns must refer to supplied source columns.")
    for field in ("requirements", "acceptance_criteria"):
        values = definition.get(field)
        if (
            not isinstance(values, list)
            or not 1 <= len(values) <= 20
            or not all(
                isinstance(item, str) and item.strip() and len(item) <= 1000
                for item in values
            )
        ):
            raise ValueError(f"{field} must contain between 1 and 20 bounded strings.")
    hints = definition.get("hint_levels")
    if (
        not isinstance(hints, list)
        or len(hints) != 5
        or not all(
            isinstance(item, str) and item.strip() and len(item) <= 1000
            for item in hints
        )
    ):
        raise ValueError("Exactly five non-empty progressive hints are required.")
    reference_sql = definition.get("reference_sql")
    if (
        not isinstance(reference_sql, str)
        or not reference_sql.strip()
        or len(reference_sql) > 20_000
    ):
        raise ValueError("A bounded private reference SQL solution is required.")
    starter = definition.get("starter_code", "-- Write your solution here.\n")
    if not isinstance(starter, str) or not 1 <= len(starter) <= 20_000:
        raise ValueError("Starter code must contain bounded scaffolding.")
    if starter.strip() == reference_sql.strip():
        raise ValueError("Starter code must not contain the reference solution.")
    definition["starter_code"] = starter
    cases = definition.get("protected_cases")
    if not isinstance(cases, list) or not 2 <= len(cases) <= 20:
        raise ValueError(
            "At least two and at most twenty protected fixture cases are required."
        )
    for case in cases:
        if (
            not isinstance(case, dict)
            or case.get("expected_columns") != expected_columns
        ):
            raise ValueError(
                "Each protected case must use the mission's expected output columns."
            )
        validate_rows(case.get("rows"), "Protected fixture", 500)
        validate_output_rows(case.get("expected_rows"), "Protected expected output")
    return definition


def _draft_payload(draft: ArenaMissionDraft) -> dict:
    return {
        "id": draft.id,
        "slug": draft.slug,
        "definition": draft.definition,
        "revision": draft.revision,
        "status": draft.status,
        "author_clerk_id": draft.author_clerk_id,
        "reviewer_clerk_id": draft.reviewer_clerk_id,
        "created_at": draft.created_at,
        "updated_at": draft.updated_at,
    }


def _event(
    db: Session, draft: ArenaMissionDraft, actor: str, kind: str, **details
) -> None:
    db.add(
        ArenaMissionAuthoringEvent(
            draft_id=draft.id,
            actor_clerk_id=actor,
            kind=kind,
            details=details,
        )
    )


def _owned_draft(db: Session, draft_id: UUID, user: User) -> ArenaMissionDraft:
    draft = db.get(ArenaMissionDraft, draft_id)
    if not draft or draft.author_clerk_id != user.clerk_user_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Arena draft not found.")
    return draft


@router.get("/drafts")
def list_drafts(db: Session = Depends(get_db), user: User = Depends(_author)):
    drafts = (
        db.query(ArenaMissionDraft)
        .filter_by(author_clerk_id=user.clerk_user_id)
        .order_by(ArenaMissionDraft.updated_at.desc())
        .all()
    )
    return {"drafts": [_draft_payload(item) for item in drafts]}


@router.get("/reviews")
def list_reviews(db: Session = Depends(get_db), user: User = Depends(_author)):
    drafts = (
        db.query(ArenaMissionDraft)
        .filter(ArenaMissionDraft.status == "IN_REVIEW", ArenaMissionDraft.author_clerk_id != user.clerk_user_id)
        .order_by(ArenaMissionDraft.updated_at.asc())
        .limit(100)
        .all()
    )
    return {"drafts": [_draft_payload(item) for item in drafts]}


@router.get("/versions/{slug}")
def list_versions(slug: str, db: Session = Depends(get_db), user: User = Depends(_author)):
    active = selected_version(db, slug)
    if not active:
        raise HTTPException(404, "Mission is unavailable.")
    # Adopt the frozen built-in version if it has not been read before.
    mission_version(db, slug, active)
    versions = db.query(ArenaMissionVersion).filter_by(slug=slug).order_by(ArenaMissionVersion.version.desc()).all()
    db.commit()
    return {"slug": slug, "selected_version": active, "versions": [
        {"version": item.version, "fingerprint": item.fingerprint,
         "evaluator_version": item.evaluator_version, "created_at": item.created_at}
        for item in versions
    ]}


@router.post("/versions/{slug}/select")
def select_version(
    slug: str, body: VersionSelection, db: Session = Depends(get_db), user: User = Depends(_author)
):
    current = selected_version(db, slug)
    if not current:
        raise HTTPException(404, "Mission is unavailable.")
    if body.expected_version != current:
        raise HTTPException(409, "Active version changed. Reload the version history.")
    if body.version == current:
        return {"slug": slug, "selected_version": current}
    target = db.query(ArenaMissionVersion).filter_by(slug=slug, version=body.version).first()
    if not target:
        # Only the frozen built-in version may be adopted lazily.
        builtin = get_mission(slug)
        if not builtin or builtin["version"] != body.version:
            raise HTTPException(404, "Published mission version not found.")
        target = mission_version(db, slug, body.version)
    pointer = db.get(ArenaMissionSelection, slug)
    if pointer:
        changed = db.query(ArenaMissionSelection).filter_by(slug=slug, version=current).update(
            {ArenaMissionSelection.version: body.version, ArenaMissionSelection.updated_at: utcnow()},
            synchronize_session=False,
        )
        if changed != 1:
            db.rollback()
            raise HTTPException(409, "Active version changed. Reload the version history.")
    else:
        db.add(ArenaMissionSelection(slug=slug, version=body.version))
    db.add(ArenaMissionSelectionEvent(
        slug=slug, previous_version=current, selected_version=body.version,
        actor_clerk_id=user.clerk_user_id,
    ))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Active version changed. Reload the version history.") from None
    return {"slug": slug, "selected_version": body.version}


@router.post("/drafts", status_code=status.HTTP_201_CREATED)
def create_draft(
    body: DraftCreate, db: Session = Depends(get_db), user: User = Depends(_author)
):
    try:
        definition = validate_definition(body.definition)
    except ValueError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(error)) from None
    draft = ArenaMissionDraft(
        slug=definition["slug"],
        definition=definition,
        author_clerk_id=user.clerk_user_id,
    )
    db.add(draft)
    db.flush()
    _event(
        db,
        draft,
        user.clerk_user_id,
        "DRAFT_CREATED",
        revision=draft.revision,
        definition_fingerprint=fingerprint(definition),
    )
    db.commit()
    db.refresh(draft)
    return _draft_payload(draft)


@router.patch("/drafts/{draft_id}")
def update_draft(
    draft_id: UUID,
    body: DraftUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(_author),
):
    draft = _owned_draft(db, draft_id, user)
    if draft.status != "DRAFT" or draft.revision != body.revision:
        raise HTTPException(
            409, "Draft changed or entered review. Reload before editing."
        )
    try:
        definition = validate_definition(body.definition)
    except ValueError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(error)) from None
    if definition["slug"] != draft.slug:
        raise HTTPException(422, "A draft's mission slug cannot be changed.")
    changed = (
        db.query(ArenaMissionDraft)
        .filter_by(
            id=draft.id,
            author_clerk_id=user.clerk_user_id,
            status="DRAFT",
            revision=body.revision,
        )
        .update(
            {
                ArenaMissionDraft.definition: definition,
                ArenaMissionDraft.revision: body.revision + 1,
                ArenaMissionDraft.updated_at: utcnow(),
            },
            synchronize_session=False,
        )
    )
    if changed != 1:
        db.rollback()
        raise HTTPException(409, "Draft changed. Reload before editing.")
    db.expire(draft)
    db.refresh(draft)
    _event(
        db,
        draft,
        user.clerk_user_id,
        "DRAFT_UPDATED",
        revision=draft.revision,
        definition_fingerprint=fingerprint(definition),
    )
    db.commit()
    db.refresh(draft)
    return _draft_payload(draft)


@router.post("/drafts/{draft_id}/request-review")
def request_review(
    draft_id: UUID,
    body: DraftRevision,
    db: Session = Depends(get_db),
    user: User = Depends(_author),
):
    draft = _owned_draft(db, draft_id, user)
    if draft.status != "DRAFT" or draft.revision != body.revision:
        raise HTTPException(409, "Draft changed or is not editable.")
    try:
        definition = validate_definition(draft.definition)
    except ValueError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(error)) from None
    changed = (
        db.query(ArenaMissionDraft)
        .filter_by(
            id=draft.id,
            author_clerk_id=user.clerk_user_id,
            status="DRAFT",
            revision=body.revision,
        )
        .update(
            {
                ArenaMissionDraft.status: "IN_REVIEW",
                ArenaMissionDraft.updated_at: utcnow(),
            },
            synchronize_session=False,
        )
    )
    if changed != 1:
        db.rollback()
        raise HTTPException(409, "Draft changed or is not editable.")
    db.expire(draft)
    db.refresh(draft)
    _event(
        db,
        draft,
        user.clerk_user_id,
        "REVIEW_REQUESTED",
        revision=draft.revision,
        definition_fingerprint=fingerprint(definition),
    )
    db.commit()
    db.refresh(draft)
    return _draft_payload(draft)


@router.post("/drafts/{draft_id}/review")
def review_draft(
    draft_id: UUID,
    body: ReviewDecision,
    db: Session = Depends(get_db),
    user: User = Depends(_author),
):
    draft = db.get(ArenaMissionDraft, draft_id)
    if not draft or draft.status != "IN_REVIEW":
        raise HTTPException(404, "Arena draft awaiting review not found.")
    if body.revision != draft.revision:
        raise HTTPException(409, "Draft changed while awaiting review.")
    if draft.author_clerk_id == user.clerk_user_id:
        raise HTTPException(
            403, "A different authorized author must review this mission."
        )
    draft_id = draft.id
    revision = draft.revision
    if body.approved:
        try:
            definition = validate_definition(draft.definition)
            slug = draft.slug
            db.rollback()
            result = evaluate(
                slug,
                definition["reference_sql"],
                seed=secrets.token_hex(32),
                mission=definition,
                evaluator_version=EVALUATOR_VERSION,
            )
        except ExecutionUnavailable as error:
            raise HTTPException(503, str(error)) from None
        except (EvaluationError, ValueError) as error:
            raise HTTPException(
                422, f"Reference solution validation failed: {error}"
            ) from None
        if not result["passed"]:
            raise HTTPException(
                422, "Reference solution must pass the public and protected fixtures."
            )
        try:
            starter_result = evaluate(slug, definition["starter_code"],
                seed=secrets.token_hex(32), mission=definition,
                evaluator_version=EVALUATOR_VERSION)
        except ExecutionUnavailable as error:
            raise HTTPException(503, str(error)) from None
        except EvaluationError:
            starter_result = {"passed": False}
        if starter_result["passed"]:
            raise HTTPException(422, "Starter code already solves this mission; use incomplete scaffolding.")
        next_status = "APPROVED"
        kind = "DRAFT_APPROVED"
    else:
        next_status = "DRAFT"
        kind = "DRAFT_REJECTED"
    changed = (
        db.query(ArenaMissionDraft)
        .filter_by(id=draft_id, status="IN_REVIEW", revision=revision)
        .update(
            {
                ArenaMissionDraft.status: next_status,
                ArenaMissionDraft.reviewer_clerk_id: (
                    user.clerk_user_id if body.approved else None
                ),
                ArenaMissionDraft.updated_at: utcnow(),
            },
            synchronize_session=False,
        )
    )
    if changed != 1:
        db.rollback()
        raise HTTPException(409, "Draft changed while awaiting review.")
    draft = db.get(ArenaMissionDraft, draft_id)
    _event(db, draft, user.clerk_user_id, kind, revision=draft.revision)
    db.commit()
    db.refresh(draft)
    return _draft_payload(draft)


@router.post("/drafts/{draft_id}/publish")
def publish_draft(
    draft_id: UUID,
    body: DraftRevision,
    db: Session = Depends(get_db),
    user: User = Depends(_author),
):
    if get_settings().app_env.lower() not in {"local", "development", "test"}:
        raise HTTPException(
            503,
            "Arena mission publishing requires a reviewed author-validation runtime.",
        )
    draft = _owned_draft(db, draft_id, user)
    changed = (
        db.query(ArenaMissionDraft)
        .filter_by(
            id=draft.id,
            author_clerk_id=user.clerk_user_id,
            status="APPROVED",
            revision=body.revision,
        )
        .update(
            {
                ArenaMissionDraft.status: "PUBLISHED",
                ArenaMissionDraft.updated_at: utcnow(),
            },
            synchronize_session=False,
        )
    )
    if changed != 1:
        db.rollback()
        raise HTTPException(409, "Only the reviewed, unchanged draft can be published.")
    db.expire(draft)
    db.refresh(draft)
    definition = deepcopy(draft.definition)
    latest = (
        db.query(ArenaMissionVersion)
        .filter_by(slug=draft.slug)
        .order_by(ArenaMissionVersion.version.desc())
        .with_for_update()
        .first()
    )
    current = get_mission(draft.slug)
    latest_version = max(
        latest.version if latest else 0, current["version"] if current else 0
    )
    version = latest_version + 1
    definition["version"] = version
    definition["evaluator_type"] = EVALUATOR_VERSION
    published = ArenaMissionVersion(
        slug=draft.slug,
        version=version,
        definition=definition,
        fingerprint=fingerprint(definition),
        evaluator_version=EVALUATOR_VERSION,
    )
    previous = selected_version(db, draft.slug)
    db.add(published)
    pointer = db.get(ArenaMissionSelection, draft.slug)
    if pointer:
        pointer.version = version
        pointer.updated_at = utcnow()
    else:
        db.add(ArenaMissionSelection(slug=draft.slug, version=version))
    db.add(ArenaMissionSelectionEvent(
        slug=draft.slug, previous_version=previous,
        selected_version=version, actor_clerk_id=user.clerk_user_id,
    ))
    _event(
        db,
        draft,
        user.clerk_user_id,
        "MISSION_PUBLISHED",
        revision=draft.revision,
        version=version,
        definition_fingerprint=published.fingerprint,
    )
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            409, "A newer mission version was published concurrently."
        ) from None
    db.refresh(draft)
    return {"draft": _draft_payload(draft), "slug": draft.slug, "version": version}
