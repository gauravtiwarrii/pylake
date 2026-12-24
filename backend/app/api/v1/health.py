import logging

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.db import get_db

router = APIRouter()
logger = logging.getLogger("pylake.health")


@router.get("/health")
def health() -> dict[str, str]:
    """The process is up. Safe to call often: it never touches the database."""
    return {"status": "ok", "service": "pylake-backend"}


@router.get("/health/database")
def database_health(db: Session = Depends(get_db)):
    """The database answers. Call it after a release, not on a timer: each call wakes the database."""
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError:
        logger.exception("Database health check failed")
        return JSONResponse(status_code=503, content={"status": "unavailable", "database": "unavailable"})
    return {"status": "ok", "database": "ok"}
