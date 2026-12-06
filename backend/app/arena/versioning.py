"""Immutable catalog snapshots and public serialization boundaries."""
from copy import deepcopy
import hashlib
import json

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError

from app.arena.catalog import get_mission
from app.arena.models import ArenaMissionSelection, ArenaMissionVersion

EVALUATOR_VERSION = "sql-result-v2"


def selected_version(db, slug):
    selection = db.get(ArenaMissionSelection, slug)
    if selection:
        return selection.version
    latest = db.query(ArenaMissionVersion.version).filter_by(slug=slug).order_by(
        ArenaMissionVersion.version.desc()
    ).first()
    current = get_mission(slug)
    return max(latest[0] if latest else 0, current["version"] if current else 0)


def fingerprint(value) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def mission_version(db, slug, version=None):
    current = get_mission(slug)
    if version is None:
        version = selected_version(db, slug)
        if not version:
            raise HTTPException(404, "Mission is unavailable.")
    stored = db.query(ArenaMissionVersion).filter_by(slug=slug, version=version).first()
    if stored:
        return stored
    if not current or current["version"] != version:
        raise HTTPException(409, "The mission version for this attempt is unavailable.")
    # Existing v1 attempts are adopted without altering their SQL, score or XP.
    snapshot = deepcopy(current)
    evaluator_version = snapshot.get("evaluator_type", EVALUATOR_VERSION)
    stored = ArenaMissionVersion(slug=slug, version=version, definition=snapshot,
                                 fingerprint=fingerprint(snapshot), evaluator_version=evaluator_version)
    try:
        with db.begin_nested():
            db.add(stored)
            db.flush()
    except IntegrityError:
        stored = db.query(ArenaMissionVersion).filter_by(slug=slug, version=version).one()
    return stored
