from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta, timezone
from threading import Event
from uuid import uuid4

from app.arena import jobs
from app.arena.models import ArenaEvaluationJob
from app.models.entities import utcnow
from app.core.config import get_settings
from clerk_sessions import bearer
from test_arena_integrity import start, save

pytest_plugins = ("test_arena_integrity",)


def enqueue(client, url, mode="submit", key=None):
    return client.post(url + "/jobs", json={"revision": 1, "mode": mode, "request_key": key or str(uuid4())})


def test_job_submission_is_durable_idempotent_and_private(client):
    url = start(client)
    save(client, url).raise_for_status()
    key = str(uuid4())
    response = enqueue(client, url, key=key)
    assert response.status_code == 202, response.text
    job = response.json()
    assert job["status"] == "QUEUED"
    assert not {"sql_text", "evaluation_seed", "claim_token"}.intersection(job)
    assert enqueue(client, url, key=key).json()["id"] == job["id"]
    assert enqueue(client, url, "run", key).status_code == 409
    assert save(client, url, "SELECT 1", revision=1).status_code == 409
    assert client.post(url + "/submit", json={"revision": 1}).status_code == 409
    assert client.post(url + "/hints", json={"level": 1}).status_code == 409
    assert client.post(url + "/surrender").status_code == 409
    assert jobs.work_once(client.arena_factory)
    result = client.get("/api/v1/arena/jobs/" + job["id"]).json()
    assert result["status"] == "SUCCEEDED"
    assert result["result"]["passed"] is True
    assert client.get(url).json()["status"] == "COMPLETED"
    assert client.get("/api/v1/arena/dashboard").json()["xp"] == 100
    assert not jobs.work_once(client.arena_factory)
    assert len(client.get(url + "/submissions").json()["submissions"]) == 1


def test_cancel_fences_inflight_worker_and_owner_access(client, monkeypatch):
    url = start(client)
    save(client, url).raise_for_status()
    job = enqueue(client, url).json()
    endpoint = "/api/v1/arena/jobs/" + job["id"]
    assert client.get(endpoint, headers=bearer("other@example.com")).status_code == 404
    assert client.post(endpoint + "/cancel", headers=bearer("other@example.com")).status_code == 404
    def cancelled_evaluation(*args, **kwargs):
        assert client.post(endpoint + "/cancel").json()["status"] == "CANCELLED"
        return {"passed": True, "score": 100}
    monkeypatch.setattr(jobs, "evaluate", cancelled_evaluation)
    assert jobs.work_once(client.arena_factory)
    assert client.get(endpoint).json()["status"] == "CANCELLED"
    assert client.get(url + "/submissions").json()["submissions"] == []
    assert client.get("/api/v1/arena/dashboard").json()["xp"] == 0


def test_concurrent_enqueue_only_admits_one_job(client):
    url = start(client)
    save(client, url).raise_for_status()
    with ThreadPoolExecutor(2) as pool:
        responses = list(pool.map(lambda _: enqueue(client, url), range(2)))
    assert sorted(r.status_code for r in responses) == [202, 409]


def test_expired_claim_retries_and_exhaustion_is_terminal(client):
    url = start(client)
    save(client, url).raise_for_status()
    job = enqueue(client, url, "tests").json()
    with client.arena_factory() as db:
        record = db.query(ArenaEvaluationJob).one()
        record.status = "RUNNING"
        record.claim_token = "dead-worker"
        record.lease_until = utcnow() - timedelta(seconds=1)
        record.tries = 3
        db.commit()
    assert jobs.work_once(client.arena_factory)
    result = client.get("/api/v1/arena/jobs/" + job["id"]).json()
    assert result["status"] == "FAILED"
    assert result["error_code"] == "WORKER_RETRY_EXHAUSTED"
    assert save(client, url, "SELECT 1", revision=1).status_code == 200


def test_reclaimed_job_rejects_old_worker_result(client, monkeypatch):
    url = start(client)
    save(client, url).raise_for_status()
    job = enqueue(client, url, "run").json()
    original = jobs.practice
    def reclaim(*args, **kwargs):
        with client.arena_factory() as db:
            record = db.query(ArenaEvaluationJob).one()
            record.lease_until = utcnow() - timedelta(seconds=1)
            db.commit()
        monkeypatch.setattr(jobs, "practice", original)
        assert jobs.work_once(client.arena_factory)
        return {"feedback": "stale worker result"}
    monkeypatch.setattr(jobs, "practice", reclaim)
    assert jobs.work_once(client.arena_factory)
    result = client.get("/api/v1/arena/jobs/" + job["id"]).json()
    assert result["status"] == "SUCCEEDED"
    assert result["result"]["feedback"] != "stale worker result"
    assert client.get(url + "/submissions").json()["submissions"] == []
    assert client.get("/api/v1/arena/dashboard").json()["xp"] == 0


def test_lease_renewal_is_fenced_by_token_expiry_and_cancellation(client):
    url = start(client)
    save(client, url).raise_for_status()
    job = enqueue(client, url, "run").json()
    with client.arena_factory() as db:
        record = db.query(ArenaEvaluationJob).one()
        record.status = "RUNNING"
        record.claim_token = "current-worker"
        record.lease_until = utcnow() + timedelta(seconds=1)
        db.commit()
        record_id = record.id
    assert not jobs.renew_job_lease(client.arena_factory, record_id, "old-worker")
    assert jobs.renew_job_lease(client.arena_factory, record_id, "current-worker")
    with client.arena_factory() as db:
        current = db.get(ArenaEvaluationJob, record_id)
        assert current.lease_until.replace(tzinfo=timezone.utc) > utcnow() + timedelta(seconds=30)
        current.lease_until = utcnow() - timedelta(seconds=1)
        db.commit()
    assert not jobs.renew_job_lease(client.arena_factory, record_id, "current-worker")
    assert client.post("/api/v1/arena/jobs/" + job["id"] + "/cancel").status_code == 200
    assert not jobs.renew_job_lease(client.arena_factory, record_id, "current-worker")


def test_slow_evaluation_renews_lease_before_result(client, monkeypatch):
    url = start(client)
    save(client, url).raise_for_status()
    job = enqueue(client, url, "run").json()
    renewed = Event()
    real_renew = jobs.renew_job_lease
    monkeypatch.setattr(jobs, "JOB_HEARTBEAT_SECONDS", 0.01)

    def record_renewal(*args):
        result = real_renew(*args)
        if result:
            renewed.set()
        return result

    def slow_practice(*args, **kwargs):
        assert renewed.wait(5)
        return {"feedback": "renewed evaluation"}

    monkeypatch.setattr(jobs, "renew_job_lease", record_renewal)
    monkeypatch.setattr(jobs, "practice", slow_practice)
    assert jobs.work_once(client.arena_factory)
    result = client.get("/api/v1/arena/jobs/" + job["id"]).json()
    assert result["status"] == "SUCCEEDED"
    assert result["result"]["feedback"] == "renewed evaluation"


def test_global_worker_capacity_and_user_admission(client):
    urls = [start(client) for _ in range(3)]
    for url in urls:
        save(client, url).raise_for_status()
    for url in urls[:2]:
        assert enqueue(client, url, "run").status_code == 202
    assert enqueue(client, urls[2], "run").status_code == 429
    with client.arena_factory() as db:
        for record in db.query(ArenaEvaluationJob).all():
            record.status = "RUNNING"
            record.lease_until = utcnow() + timedelta(seconds=60)
        db.commit()
    assert jobs.work_once(client.arena_factory) is False


def test_production_admission_fails_closed(client, monkeypatch):
    url = start(client)
    save(client, url).raise_for_status()
    monkeypatch.setattr(get_settings(), "app_env", "production")
    assert enqueue(client, url).status_code == 503
    with client.arena_factory() as db:
        assert db.query(ArenaEvaluationJob).count() == 0


def test_global_queue_bound_includes_jobs_from_previous_rate_windows(client):
    url = start(client)
    save(client, url).raise_for_status()
    assert enqueue(client, url, "run").status_code == 202
    with client.arena_factory() as db:
        first = db.query(ArenaEvaluationJob).one()
        for _ in range(199):
            db.add(ArenaEvaluationJob(
                user_id=first.user_id, attempt_id=first.attempt_id,
                mission_version_id=first.mission_version_id, request_key=uuid4(),
                mode="run", revision=first.revision, sql_text=first.sql_text,
                evaluation_seed="old-job", created_at=utcnow() - timedelta(minutes=11),
            ))
        db.commit()
    client.headers.update(bearer("queue-other@example.com"))
    other = start(client)
    save(client, other).raise_for_status()
    response = enqueue(client, other, "run")
    assert response.status_code == 429
    assert "queue is full" in response.json()["detail"]
