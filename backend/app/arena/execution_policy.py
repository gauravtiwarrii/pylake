"""Explicit staging admission; no setting can enable production execution."""
import os
from datetime import timedelta

from app.core.config import get_settings
from app.models.entities import WorkerHeartbeat, utcnow

DEVELOPMENT = {"local", "development", "test"}
STAGING_EVALUATORS = {"sql-result-v2", "isolated-sql-v1", "private-sql-v4"}


def _items(value):
    return {item.strip() for item in value.split(',') if item.strip()}


def staging_enabled(settings=None):
    settings = settings if settings is not None else get_settings()
    return settings.app_env.lower() == 'staging' and settings.arena_staging_execution_enabled


def worker_execution_allowed(settings=None):
    settings = settings if settings is not None else get_settings()
    if settings.app_env.lower() in DEVELOPMENT:
        return True
    return (staging_enabled(settings) and os.getenv('ARENA_WORKER_PROCESS') == '1'
            and os.getenv('ARENA_SQL_EXECUTION_MODE') == 'isolated')


def staging_identity_allowed(user):
    return bool(user.clerk_user_id and user.clerk_user_id in
                _items(get_settings().arena_staging_test_account_ids))


def staging_mission_allowed(slug, evaluator):
    return slug in _items(get_settings().arena_staging_mission_slugs) and evaluator in STAGING_EVALUATORS


def queue_execution_allowed(db, user):
    if get_settings().app_env.lower() in DEVELOPMENT:
        return True
    if not staging_enabled() or not staging_identity_allowed(user):
        return False
    return db.query(WorkerHeartbeat.id).filter(
        WorkerHeartbeat.worker_id == 'arena-v4-staging', WorkerHeartbeat.status == 'ONLINE',
        WorkerHeartbeat.last_seen_at >= utcnow() - timedelta(seconds=150),
    ).first() is not None
