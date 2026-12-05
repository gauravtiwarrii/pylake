"""Public Engineering Passport links backed by learner consent and grading evidence."""

from __future__ import annotations

import hashlib
import re
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.arena.career import _evidence, _progress
from app.arena.passport_models import ArenaPassportShare
from app.arena.router import _available_missions
from app.core.db import get_db
from app.core.rate_limit import check_database_rate_limit
from app.models.entities import User, utcnow

router = APIRouter(prefix="/arena/passport", tags=["engineering arena passport"])
DB = Annotated[Session, Depends(get_db)]
Learner = Annotated[User, Depends(get_current_user)]
_TOKEN = re.compile(r"^[0-9a-f]{64}$")


class ShareCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    consent: bool
    display_name: str = Field(min_length=1, max_length=80)
    expires_in_days: int = Field(ge=1, le=90)

    @model_validator(mode="after")
    def validate_consent(self):
        if self.consent is not True:
            raise ValueError("Explicit consent is required to create a public Passport link.")
        if not self.display_name.strip() or any(ord(char) < 32 for char in self.display_name):
            raise ValueError("Display name must contain visible characters only.")
        self.display_name = self.display_name.strip()
        return self


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo is not None else value.replace(tzinfo=UTC)


def _metadata(item: ArenaPassportShare) -> dict:
    return {
        "id": item.id,
        "display_name": item.display_name,
        "created_at": item.created_at,
        "expires_at": item.expires_at,
        "revoked_at": item.revoked_at,
        "active": item.revoked_at is None and _aware(item.expires_at) > utcnow(),
    }


def _passport(db: Session, user_id: UUID, display_name: str) -> dict:
    published = {mission["slug"]: mission for mission in _available_missions(db)}
    progress = _progress(published, _evidence(db, user_id, published))
    return {
        "display_name": display_name,
        "basis": progress["basis"],
        "scope": progress["scope"],
        "verified_mission_count": progress["verified_mission_count"],
        "skill_coverage": progress["skill_coverage"],
        "pathways": [{"id": path["id"], "title": path["title"],
                      "ready_for_practice": path["ready_for_practice"]}
                     for path in progress["pathways"]],
        "evidence": [{key: item[key] for key in (
            "mission_slug", "mission_version", "title", "skill_category",
            "difficulty_rank", "score", "assisted", "verified_at",
        )} for item in progress["evidence"]],
    }


@router.get("")
def my_passport(response: Response, db: DB, user: Learner):
    response.headers["Cache-Control"] = "private, no-store"
    return _passport(db, user.id, user.full_name or "Engineer")


@router.post("/shares", status_code=status.HTTP_201_CREATED)
def create_share(body: ShareCreate, response: Response, db: DB, user: Learner):
    response.headers["Cache-Control"] = "private, no-store"
    check_database_rate_limit(db, str(user.id), "arena_passport_share", attempts=20,
                              window_seconds=86400, commit=False)
    # Serialize active-link caps for concurrent requests on PostgreSQL.
    db.query(User).filter(User.id == user.id).with_for_update().one()
    now = utcnow()
    active = db.query(ArenaPassportShare).filter(
        ArenaPassportShare.user_id == user.id,
        ArenaPassportShare.revoked_at.is_(None),
        ArenaPassportShare.expires_at > now,
    ).count()
    if active >= 5:
        raise HTTPException(409, "Revoke or wait for an existing Passport link before creating another.")
    token = secrets.token_hex(32)
    item = ArenaPassportShare(
        user_id=user.id,
        token_hash=hashlib.sha256(token.encode("ascii")).hexdigest(),
        display_name=body.display_name,
        created_at=now,
        expires_at=now + timedelta(days=body.expires_in_days),
    )
    db.add(item)
    db.commit()
    return {**_metadata(item), "token": token}


@router.get("/shares")
def list_shares(response: Response, db: DB, user: Learner,
                limit: Annotated[int, Query(ge=1, le=50)] = 20,
                offset: Annotated[int, Query(ge=0)] = 0):
    response.headers["Cache-Control"] = "private, no-store"
    query = db.query(ArenaPassportShare).filter_by(user_id=user.id)
    total = query.count()
    shares = query.order_by(ArenaPassportShare.created_at.desc(), ArenaPassportShare.id.desc()).offset(offset).limit(limit).all()
    return {"shares": [_metadata(item) for item in shares], "total": total, "limit": limit, "offset": offset}


@router.post("/shares/{share_id}/revoke")
def revoke_share(share_id: UUID, response: Response, db: DB, user: Learner):
    response.headers["Cache-Control"] = "private, no-store"
    item = db.query(ArenaPassportShare).filter_by(id=share_id, user_id=user.id).with_for_update().first()
    if item is None:
        raise HTTPException(404, "Passport link not found.")
    if item.revoked_at is None:
        item.revoked_at = utcnow()
        db.commit()
    return _metadata(item)


@router.get("/public/{token}")
def public_passport(token: str, response: Response, db: DB):
    response.headers["Cache-Control"] = "no-store"
    if not _TOKEN.fullmatch(token):
        raise HTTPException(404, "Passport link not found.")
    item = db.query(ArenaPassportShare).filter_by(
        token_hash=hashlib.sha256(token.encode("ascii")).hexdigest(),
    ).first()
    if item is None or item.revoked_at is not None or _aware(item.expires_at) <= utcnow():
        raise HTTPException(404, "Passport link not found.")
    return {**_passport(db, item.user_id, item.display_name),
            "shared_at": item.created_at, "expires_at": item.expires_at}
