from datetime import timedelta
from uuid import uuid4

import pytest

from app.arena import evaluator
from app.arena.execution_policy import worker_execution_allowed
from app.core.config import get_settings
from app.models.entities import User, WorkerHeartbeat, utcnow
from test_arena_integrity import start, save

pytest_plugins = ('test_arena_integrity',)


@pytest.mark.parametrize('environment,enabled,account,fresh,mission,expected', [
    ('staging', True, True, True, True, 202),
    ('staging', False, True, True, True, 503),
    ('staging', True, False, True, True, 503),
    ('staging', True, True, False, True, 503),
    ('staging', True, True, True, False, 503),
    ('production', True, True, True, True, 503),
])
def test_queue_requires_staging_opt_in_identity_and_live_worker(client, monkeypatch, environment, enabled, account, fresh, mission, expected):
    url = start(client)
    save(client, url).raise_for_status()
    with client.arena_factory() as db:
        identity = db.query(User).one().clerk_user_id
        db.add(WorkerHeartbeat(worker_id='arena-v4-staging', status='ONLINE',
            last_seen_at=utcnow() - timedelta(seconds=0 if fresh else 151)))
        db.commit()
    settings = get_settings()
    monkeypatch.setattr(settings, 'app_env', environment)
    monkeypatch.setattr(settings, 'arena_staging_execution_enabled', enabled)
    monkeypatch.setattr(settings, 'arena_staging_test_account_ids', identity if account else 'other')
    monkeypatch.setattr(settings, 'arena_staging_mission_slugs', 'payment-duplicate-audit' if mission else 'unverified-mission')
    response = client.post(url+'/jobs', json={'mode':'run','revision':1,'request_key':str(uuid4())})
    assert response.status_code == expected
    # Direct API execution remains disabled even when the queue is admitted.
    assert client.post(url+'/submit', json={'revision':1}).status_code == 503


@pytest.mark.parametrize('environment,worker,mode,expected', [
    ('staging', '1', 'isolated', True),
    ('staging', '0', 'isolated', False),
    ('staging', '1', 'process', False),
    ('production', '1', 'isolated', False),
])
def test_only_separate_isolated_staging_worker_can_evaluate(monkeypatch, environment, worker, mode, expected):
    settings=get_settings()
    monkeypatch.setattr(settings, 'app_env', environment)
    monkeypatch.setattr(settings, 'arena_staging_execution_enabled', True)
    monkeypatch.setenv('ARENA_WORKER_PROCESS', worker)
    monkeypatch.setenv('ARENA_SQL_EXECUTION_MODE', mode)
    assert worker_execution_allowed() is expected
    if not expected:
        with pytest.raises(evaluator.ExecutionUnavailable):
            evaluator._require_development_execution()
