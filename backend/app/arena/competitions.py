"""Evidence-backed Arena competitions; no fabricated scores or user details."""

import re
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.arena.competition_models import ArenaCompetition, ArenaCompetitionEntry
from app.arena.models import ArenaAttempt, ArenaMissionVersion, ArenaSubmission
from app.arena.versioning import mission_version, selected_version
from app.core.config import get_settings
from app.core.db import get_db
from app.models.entities import User, utcnow

router = APIRouter(prefix="/arena/competitions", tags=["engineering arena competitions"])
_SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
Database = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]


class CompetitionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    slug: str = Field(min_length=3, max_length=80)
    title: str = Field(min_length=3, max_length=120)
    mission_slug: str = Field(min_length=3, max_length=100)
    mission_version: int = Field(ge=1)
    opens_at: datetime
    closes_at: datetime

    @model_validator(mode="after")
    def valid_window(self):
        if not _SLUG.fullmatch(self.slug) or not _SLUG.fullmatch(self.mission_slug):
            raise ValueError("Competition and mission slugs must use lowercase letters, digits, and hyphens.")
        if not self.title.strip():
            raise ValueError("Competition title cannot be blank.")
        if self.opens_at.tzinfo is None or self.closes_at.tzinfo is None:
            raise ValueError("Competition times must include a timezone.")
        if self.closes_at <= self.opens_at or self.closes_at - self.opens_at > timedelta(days=30):
            raise ValueError("Competition window must be positive and no longer than 30 days.")
        return self


def _organizer(user: CurrentUser) -> User:
    allowed = {item.strip() for item in get_settings().arena_author_ids.split(",") if item.strip()}
    if not user.clerk_user_id or user.clerk_user_id not in allowed:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Arena competition organizer access is unavailable.")
    return user


Organizer = Annotated[User, Depends(_organizer)]


def _competition(db: Session, slug: str) -> tuple[ArenaCompetition, ArenaMissionVersion]:
    competition = db.query(ArenaCompetition).filter_by(slug=slug).first()
    if not competition:
        raise HTTPException(404, "Competition not found.")
    version = db.get(ArenaMissionVersion, competition.mission_version_id)
    if not version:
        raise HTTPException(503, "Competition mission evidence is unavailable.")
    return competition, version


def _public(competition: ArenaCompetition, version: ArenaMissionVersion) -> dict:
    return {
        "slug": competition.slug, "title": competition.title,
        "mission_slug": version.slug, "mission_version": version.version,
        "opens_at": competition.opens_at, "closes_at": competition.closes_at,
    }


@router.post("", status_code=status.HTTP_201_CREATED)
def create_competition(body: CompetitionCreate, db: Database, organizer: Organizer):
    if get_settings().app_env.lower() not in {"local", "development", "test"}:
        raise HTTPException(503, "Competition creation requires a reviewed production Arena worker.")
    if body.opens_at <= utcnow():
        raise HTTPException(422, "Competition must open after creation.")
    if selected_version(db, body.mission_slug) != body.mission_version:
        raise HTTPException(409, "Competition must use the currently published mission version.")
    version = mission_version(db, body.mission_slug, body.mission_version)
    competition = ArenaCompetition(
        slug=body.slug, title=body.title.strip(), mission_version_id=version.id,
        opens_at=body.opens_at.astimezone(UTC),
        closes_at=body.closes_at.astimezone(UTC),
        created_by_clerk_id=organizer.clerk_user_id,
    )
    db.add(competition)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Competition slug already exists.") from None
    return _public(competition, version)


@router.get("")
def list_competitions(db: Database, _user: CurrentUser,
                      limit: Annotated[int, Query(ge=1, le=100)] = 20,
                      offset: Annotated[int, Query(ge=0)] = 0):
    query = db.query(ArenaCompetition)
    total = query.count()
    competitions = query.order_by(ArenaCompetition.opens_at.desc(), ArenaCompetition.slug).offset(offset).limit(limit).all()
    versions = {version.id: version for version in db.query(ArenaMissionVersion).filter(
        ArenaMissionVersion.id.in_([item.mission_version_id for item in competitions])
    ).all()} if competitions else {}
    return {"competitions": [_public(item, versions[item.mission_version_id]) for item in competitions
                             if item.mission_version_id in versions],
            "total": total, "limit": limit, "offset": offset}


@router.get("/{slug}")
def competition_details(slug: str, db: Database, _user: CurrentUser):
    competition, version = _competition(db, slug)
    return _public(competition, version)


@router.post("/{slug}/enrollment", status_code=status.HTTP_201_CREATED)
def enroll(slug: str, db: Database, user: CurrentUser):
    competition, version = _competition(db, slug)
    existing = db.query(ArenaCompetitionEntry).filter_by(
        competition_id=competition.id, user_id=user.id,
    ).first()
    if existing:
        return {"alias": existing.alias, "enrolled_at": existing.enrolled_at}
    if utcnow() >= _aware(competition.closes_at):
        raise HTTPException(409, "Competition enrollment is closed.")
    if selected_version(db, version.slug) != version.version:
        raise HTTPException(409, "Competition mission version is no longer available for new attempts.")
    entry = ArenaCompetitionEntry(
        competition_id=competition.id, user_id=user.id,
        alias=f"engineer-{secrets.token_hex(5)}",
    )
    db.add(entry)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = db.query(ArenaCompetitionEntry).filter_by(
            competition_id=competition.id, user_id=user.id,
        ).first()
        if existing:
            return {"alias": existing.alias, "enrolled_at": existing.enrolled_at}
        raise HTTPException(409, "Enrollment could not be reserved. Retry shortly.") from None
    return {"alias": entry.alias, "enrolled_at": entry.enrolled_at}


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo is not None else value.replace(tzinfo=UTC)


@router.get("/{slug}/me")
def my_enrollment(slug: str, db: Database, user: CurrentUser):
    competition, _ = _competition(db, slug)
    entry = db.query(ArenaCompetitionEntry).filter_by(
        competition_id=competition.id, user_id=user.id,
    ).first()
    if not entry:
        raise HTTPException(404, "Competition enrollment not found.")
    return {"alias": entry.alias, "enrolled_at": entry.enrolled_at}


@router.get("/{slug}/leaderboard")
def leaderboard(slug: str, db: Database, _user: CurrentUser,
                limit: Annotated[int, Query(ge=1, le=100)] = 50,
                offset: Annotated[int, Query(ge=0)] = 0):
    competition, version = _competition(db, slug)
    verified_at = func.min(ArenaSubmission.created_at).label("verified_at")
    evidence = (
        db.query(ArenaCompetitionEntry.alias, verified_at)
        .join(ArenaAttempt, ArenaAttempt.user_id == ArenaCompetitionEntry.user_id)
        .join(ArenaSubmission, ArenaSubmission.attempt_id == ArenaAttempt.id)
        .filter(
            ArenaCompetitionEntry.competition_id == competition.id,
            ArenaAttempt.mission_slug == version.slug,
            ArenaAttempt.mission_version == version.version,
            ArenaAttempt.status == "COMPLETED",
            ArenaAttempt.started_at >= ArenaCompetitionEntry.enrolled_at,
            ArenaAttempt.started_at >= competition.opens_at,
            ArenaSubmission.mission_version_id == version.id,
            ArenaSubmission.evaluator_version == version.evaluator_version,
            ArenaSubmission.created_at >= ArenaCompetitionEntry.enrolled_at,
            ArenaSubmission.created_at >= competition.opens_at,
            ArenaSubmission.created_at < competition.closes_at,
            ArenaSubmission.assisted.is_(False),
            ArenaSubmission.hint_level == 0,
            ArenaSubmission.result["mode"].as_string() == "submit",
            ArenaSubmission.result["passed"].as_boolean().is_(True),
            ArenaSubmission.result["score"].as_integer() == 100,
            ArenaSubmission.result["criteria"]["public_example"].as_boolean().is_(True),
            ArenaSubmission.result["criteria"]["protected_cases"].as_boolean().is_(True),
            ArenaSubmission.result["criteria"]["output_contract"].as_boolean().is_(True),
            ArenaSubmission.result["criteria"]["safe_execution"].as_boolean().is_(True),
        )
        .group_by(ArenaCompetitionEntry.id, ArenaCompetitionEntry.alias)
    )
    total_verified = evidence.count()
    rows = evidence.order_by(verified_at, ArenaCompetitionEntry.alias).offset(offset).limit(limit).all()
    enrolled_count = db.query(func.count(ArenaCompetitionEntry.id)).filter_by(
        competition_id=competition.id,
    ).scalar()
    return {
        "competition": _public(competition, version),
        "enrolled_count": enrolled_count,
        "verified_count": total_verified,
        "rankings": [{"rank": offset + index + 1, "alias": row.alias,
                      "verified_at": row.verified_at} for index, row in enumerate(rows)],
        "limit": limit, "offset": offset,
    }
