"""Regression evidence for lease expiry, cancellation propagation and timeouts."""
from datetime import timedelta
import os
from unittest.mock import patch

import pytest

from app.arena import jobs, evaluator
from app.arena.execution_control import execution_cancelled, execution_scope
from app.arena.isolated_runtime import run_sql, SandboxCancelled
from app.arena.models import ArenaEvaluationJob
from app.models.entities import utcnow
from test_arena_integrity import start, save
from test_arena_jobs import enqueue

pytest_plugins = ("test_arena_integrity",)


def test_expired_unreclaimed_worker_cannot_finalize_or_award_xp(client, monkeypatch):
    url = start(client)
    save(client, url).raise_for_status()
    job = enqueue(client, url).json()

    def expire(*args, **kwargs):
        with client.arena_factory() as db:
            record = db.query(ArenaEvaluationJob).one()
            record.lease_until = utcnow() - timedelta(seconds=1)
            db.commit()
        return {"passed": True, "score": 100}

    monkeypatch.setattr(jobs, "evaluate", expire)
    jobs.work_once(client.arena_factory)
    assert client.get('/api/v1/arena/jobs/' + job['id']).json()['status'] == 'RUNNING'
    assert client.get(url + '/submissions').json()['submissions'] == []
    assert client.get('/api/v1/arena/dashboard').json()['xp'] == 0


def test_owner_cancellation_reaches_evaluation_scope(client, monkeypatch):
    url = start(client)
    save(client, url).raise_for_status()
    job = enqueue(client, url).json()
    endpoint = '/api/v1/arena/jobs/' + job['id']

    def cancel(*args, **kwargs):
        assert client.post(endpoint + '/cancel').status_code == 200
        assert execution_cancelled()
        raise evaluator.ExecutionCancelled('Arena execution was cancelled.')

    monkeypatch.setattr(jobs, 'evaluate', cancel)
    jobs.work_once(client.arena_factory)
    assert client.get(endpoint).json()['status'] == 'CANCELLED'
    assert client.get(url + '/submissions').json()['submissions'] == []
    assert not execution_cancelled()  # context cannot leak into the next job


def test_timeout_is_terminal_without_submission_or_xp(client, monkeypatch):
    url = start(client)
    save(client, url).raise_for_status()
    job = enqueue(client, url).json()

    def timeout(*args, **kwargs):
        raise evaluator.ExecutionTimedOut('deadline')

    monkeypatch.setattr(jobs, 'evaluate', timeout)
    jobs.work_once(client.arena_factory)
    result = client.get('/api/v1/arena/jobs/' + job['id']).json()
    assert result['status'] == 'TIMED_OUT'
    assert result['error_code'] == 'EXECUTION_TIMED_OUT'
    assert result['result'] is None
    assert client.get(url + '/submissions').json()['submissions'] == []
    assert client.get('/api/v1/arena/dashboard').json()['xp'] == 0


@pytest.mark.parametrize('status', ['STARTING', 'EVALUATING'])
def test_intermediate_states_lock_drafts_and_allow_owner_cancellation(client, status):
    url = start(client)
    save(client, url).raise_for_status()
    job = enqueue(client, url).json()
    with client.arena_factory() as db:
        db.query(ArenaEvaluationJob).one().status = status
        db.commit()
    assert save(client, url, 'SELECT 1', revision=1).status_code == 409
    assert client.get(url).json()['pending_job_id'] == job['id']
    assert client.post('/api/v1/arena/jobs/' + job['id'] + '/cancel').json()['status'] == 'CANCELLED'


def test_cancelled_scope_never_starts_container():
    with execution_scope(lambda: True), patch('app.arena.isolated_runtime.subprocess.Popen') as popen:
        with pytest.raises(SandboxCancelled):
            run_sql(None, {})
        popen.assert_not_called()


def test_isolated_legacy_sql_has_no_host_fallback(monkeypatch):
    monkeypatch.setenv('ARENA_SQL_EXECUTION_MODE', 'isolated')
    monkeypatch.delenv('ARENA_SQL_SANDBOX_IMAGE', raising=False)
    from app.arena.catalog import MISSIONS
    with patch('app.arena.evaluator.subprocess.run') as host:
        with pytest.raises(evaluator.ExecutionUnavailable):
            evaluator._execute(MISSIONS[0], [], 'SELECT 1')
        host.assert_not_called()


def test_mentor_assistance_survives_new_attempt(client):
    first = start(client)
    assert client.post(first + '/mentor', json={'mode': 'concept'}).status_code == 200
    second = start(client)
    save(client, second).raise_for_status()
    result = client.post(second + '/submit', json={'revision': 1})
    assert result.status_code == 200, result.text
    assert result.json()['submission']['assisted'] is True


def test_mentor_cannot_race_pending_evaluation(client):
    url = start(client)
    save(client, url).raise_for_status()
    enqueue(client, url)
    assert client.post(url + '/mentor', json={'mode': 'concept'}).status_code == 409


def test_production_capability_is_explicit_and_daily_challenge_has_no_bonus(client, monkeypatch):
    from app.core.config import get_settings
    monkeypatch.setattr(get_settings(), 'app_env', 'production')
    response = client.get('/api/v1/arena/missions').json()
    assert response['execution']['enabled'] is False
    challenge = client.get('/api/v1/arena/dashboard').json()['daily_challenge']
    assert challenge['timezone'] == 'UTC' and challenge['bonus_xp'] == 0
    assert 'reference_sql' not in challenge['mission']


def test_overall_job_deadline_cannot_award_xp(client, monkeypatch):
    url = start(client)
    save(client, url).raise_for_status()
    job = enqueue(client, url).json()
    monkeypatch.setattr(jobs, 'JOB_WALL_SECONDS', -1)

    def cancelled(*args, **kwargs):
        assert execution_cancelled()
        raise evaluator.ExecutionCancelled('cancelled')

    monkeypatch.setattr(jobs, 'evaluate', cancelled)
    jobs.work_once(client.arena_factory)
    assert client.get('/api/v1/arena/jobs/' + job['id']).json()['status'] == 'TIMED_OUT'
    assert client.get('/api/v1/arena/dashboard').json()['xp'] == 0


@pytest.mark.skipif(not os.getenv('ARENA_SQL_SANDBOX_IMAGE'), reason='requires real SQL sandbox')
def test_legacy_queue_executes_in_real_container_and_awards_once(client, monkeypatch):
    monkeypatch.setenv('ARENA_SQL_EXECUTION_MODE', 'isolated')
    url = start(client)
    save(client, url).raise_for_status()
    job = enqueue(client, url).json()
    jobs.work_once(client.arena_factory)
    result = client.get('/api/v1/arena/jobs/' + job['id']).json()
    assert result['status'] == 'COMPLETED' and result['result']['passed']
    assert client.get('/api/v1/arena/dashboard').json()['xp'] == 100
    assert not jobs.work_once(client.arena_factory)
    assert client.get('/api/v1/arena/dashboard').json()['xp'] == 100


@pytest.mark.parametrize('environment', ['staging', 'production'])
@pytest.mark.parametrize('sql', ['', 'SELECT 1', 'not valid SQL'])
def test_disabled_execution_cannot_record_validation_failure(client, monkeypatch, environment, sql):
    from app.core.config import get_settings
    url = start(client)
    saved = save(client, url, sql)
    saved.raise_for_status()
    monkeypatch.setattr(get_settings(), 'app_env', environment)
    response = client.post(url + '/submit', json={'revision': saved.json()['revision']})
    assert response.status_code == 503
    assert client.get(url + '/submissions').json()['submissions'] == []
    assert client.get('/api/v1/arena/dashboard').json()['xp'] == 0
    with pytest.raises(evaluator.ExecutionUnavailable):
        evaluator.practice({'slug': 'not-resolved'}, sql)


def test_disabled_submission_gate_precedes_existing_result_replay(client, monkeypatch):
    from app.core.config import get_settings
    url = start(client)
    saved = save(client, url, 'SELECT 1').json()
    assert client.post(url + '/submit', json={'revision': saved['revision']}).status_code == 200
    before = client.get(url + '/submissions').json()
    monkeypatch.setattr(get_settings(), 'app_env', 'staging')
    assert client.post(url + '/submit', json={'revision': saved['revision']}).status_code == 503
    assert client.get(url + '/submissions').json() == before
