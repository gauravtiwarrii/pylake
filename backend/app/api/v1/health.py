from datetime import datetime, timedelta, timezone
from pathlib import Path

from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import APIRouter, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import get_settings
from app.core.db import SessionLocal, engine
from app.models.entities import WorkerHeartbeat
from app.storage.factory import get_storage

router = APIRouter()
MIGRATIONS = ScriptDirectory(
    str(Path(__file__).resolve().parents[3] / "alembic")
)
HEAD_REVISION = MIGRATIONS.get_current_head()


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "pylake-backend"}


@router.get("/health/live")
def liveness() -> dict[str, str]:
    return {"status": "ok", "service": "pylake-backend"}


@router.get("/health/ready")
def readiness() -> dict[str, object]:
    checks = {
        "database": "unavailable",
        "migrations": "unknown",
        "storage": "unavailable",
        "worker": "unknown",
    }
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
            current_revision = MigrationContext.configure(
                connection
            ).get_current_revision()
        checks["database"] = "ok"
        checks["migrations"] = (
            "ok" if current_revision == HEAD_REVISION else "required"
        )
        if checks["migrations"] == "ok":
            cutoff = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(
                seconds=get_settings().worker_stale_seconds
            )
            with SessionLocal() as db:
                active_worker = (
                    db.query(WorkerHeartbeat.id)
                    .filter(
                        WorkerHeartbeat.status == "ONLINE",
                        WorkerHeartbeat.last_seen_at >= cutoff,
                    )
                    .first()
                )
            checks["worker"] = "ok" if active_worker else "stale"
    except SQLAlchemyError:
        checks["database"] = "unavailable"

    try:
        checks["storage"] = "ok" if get_storage().healthcheck() else "unavailable"
    except (BotoCoreError, ClientError, OSError, RuntimeError):
        checks["storage"] = "unavailable"

    if any(value != "ok" for value in checks.values()):
        raise HTTPException(
            status_code=503,
            detail={"status": "not_ready", "checks": checks},
        )
    return {"status": "ready", "checks": checks}
