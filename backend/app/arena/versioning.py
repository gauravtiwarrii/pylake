"""Immutable catalog snapshots and public serialization boundaries."""
from copy import deepcopy
import hashlib
import json

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError

from app.arena.catalog import get_mission
from app.arena.models import ArenaMissionVersion

EVALUATOR_VERSION = "sql-result-v2"


def fingerprint(value) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def mission_version(db, slug, version=None):
    current = get_mission(slug)
    if version is None:
        latest = db.query(ArenaMissionVersion).filter_by(slug=slug).order_by(
            ArenaMissionVersion.version.desc()
        ).first()
        if latest and (not current or latest.version >= current["version"]):
            return latest
        if not current:
            raise HTTPException(404, "Mission is unavailable.")
        version = current["version"]
    stored = db.query(ArenaMissionVersion).filter_by(slug=slug, version=version).first()
    if stored:
        return stored
    if not current or current["version"] != version:
        raise HTTPException(409, "The mission version for this attempt is unavailable.")
    # Existing v1 attempts are adopted without altering their SQL, score or XP.
    snapshot = deepcopy(current)
    stored = ArenaMissionVersion(slug=slug, version=version, definition=snapshot,
                                 fingerprint=fingerprint(snapshot), evaluator_version=EVALUATOR_VERSION)
    try:
        with db.begin_nested():
            db.add(stored)
            db.flush()
    except IntegrityError:
        stored = db.query(ArenaMissionVersion).filter_by(slug=slug, version=version).one()
    return stored
