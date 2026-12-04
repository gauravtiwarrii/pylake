"""Foundation regression tests exercise signed authentication and real SQL workers."""
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
import json
import os
import subprocess
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from app.arena.catalog import MISSIONS, public_mission
from app.arena.evaluator import EvaluationError, ExecutionUnavailable, evaluate, practice
from app.arena.models import ArenaSubmission, ArenaAuditEvent
from app.core.config import get_settings
from app.core.db import Base, get_db
from app.main import app
from clerk_sessions import bearer
from test_arena_evaluation import DUPLICATES_SQL


@pytest.fixture()
def client(tmp_path):
    postgres = os.environ.get("ARENA_TEST_DATABASE_URL")
    admin = None
    schema = "arena_test_" + uuid4().hex
    if postgres:
        admin = create_engine(postgres)
        with admin.begin() as connection:
            connection.execute(text(f'CREATE SCHEMA "{schema}"'))
        engine = create_engine(postgres, connect_args={"options": f"-csearch_path={schema}"})
    else:
        engine = create_engine(f"sqlite:///{tmp_path / 'arena.db'}", connect_args={"check_same_thread": False, "timeout": 30})
    factory = sessionmaker(bind=engine)
    Base.metadata.create_all(engine)
    def database():
        with factory() as session:
            yield session
    app.dependency_overrides[get_db] = database
    with TestClient(app) as result:
        result.headers.update(bearer("integrity@example.com"))
        result.get("/api/v1/auth/me").raise_for_status()
        result.arena_factory = factory
        yield result
    app.dependency_overrides.clear()
    engine.dispose()
    if admin:
        with admin.begin() as connection:
            connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
        admin.dispose()


def start(client):
    response = client.post("/api/v1/arena/attempts", json={"mission_slug": "payment-duplicate-audit", "idempotency_key": str(uuid4())})
    response.raise_for_status()
    return "/api/v1/arena/attempts/" + response.json()["id"]


def save(client, url, sql=DUPLICATES_SQL, revision=0):
    return client.patch(url, json={"sql": sql, "revision": revision})


def test_public_serialization_is_allowlist():
    mission = deepcopy(MISSIONS[0])
    mission["new_private_field"] = "secret"
    public = public_mission(mission)
    assert "new_private_field" not in public
    assert not {"hint_levels", "expected_rows", "required_columns"}.intersection(public)


def test_public_execution_never_generates_private_cases_or_rewards(client, monkeypatch):
    url = start(client)
    monkeypatch.setattr("app.arena.evaluator.generate_cases", lambda *a: pytest.fail("Practice accessed private fixtures"))
    for action in ("run", "tests"):
        response = client.post(url + "/" + action, json={"sql": DUPLICATES_SQL})
        assert response.status_code == 200, response.text
        assert response.json()["score"] is None
        assert response.json()["xp_awarded"] == 0
        assert "protected_cases" not in response.json()["criteria"]
    assert client.get("/api/v1/arena/dashboard").json()["xp"] == 0
    assert client.get(url).json()["status"] == "IN_PROGRESS"
    assert client.get(url + "/submissions").json()["submissions"] == []


def test_stale_save_and_lost_response_retry(client):
    url = start(client)
    assert save(client, url).json()["revision"] == 1
    assert save(client, url).json()["revision"] == 1  # response lost, same request
    assert save(client, url, "SELECT * FROM payments").status_code == 409
    assert client.patch(url, json={"sql": "SELECT 1"}).status_code == 422
    assert client.post(url + "/submit", json={"revision": 0}).status_code == 409
    assert client.get(url).json()["sql"] == DUPLICATES_SQL


def test_concurrent_drafts_have_one_winner(client):
    url = start(client)
    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(lambda sql: save(client, url, sql), ["SELECT * FROM payments", DUPLICATES_SQL]))
    assert sorted(item.status_code for item in results) == [200, 409]
    assert len(client.get(url + "/revisions").json()["revisions"]) == 1


def test_concurrent_submit_replays_single_evidence_and_reward(client):
    url = start(client)
    save(client, url).raise_for_status()
    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(lambda _: client.post(url + "/submit", json={"revision": 1}), range(2)))
    assert [r.status_code for r in results] == [200, 200]
    assert results[0].json()["submission"]["id"] == results[1].json()["submission"]["id"]
    assert results[0].json()["submission"]["assisted"] is False
    assert client.get("/api/v1/arena/dashboard").json()["xp"] == 100
    assert save(client, url, "SELECT * FROM payments", 1).status_code == 409
    assert len(client.get(url + "/submissions").json()["submissions"]) == 1


def test_failed_submission_survives_new_draft_and_historical_catalog_change(client, monkeypatch):
    url = start(client)
    save(client, url, "SELECT * FROM payments").raise_for_status()
    first = client.post(url + "/submit").json()["submission"]
    assert first["result"]["passed"] is False
    # An edit to the live catalog cannot change the stored version's criteria.
    original = MISSIONS[1]
    changed = {**original, "version": 2, "expected_rows": [], "hint_levels": ["changed"] * 5}
    monkeypatch.setitem(__import__("app.arena.catalog", fromlist=["x"]).__dict__, "MISSIONS", [MISSIONS[0], changed])
    save(client, url, revision=1).raise_for_status()
    result = client.post(url + "/submit", json={"revision": 2})
    assert result.status_code == 200, result.text
    assert result.json()["result"]["passed"] is True
    assert client.get(url).json()["mission"]["version"] == 1
    history = client.get(url + "/submissions").json()["submissions"]
    assert history[1] == first
    assert "evaluation_seed" not in json.dumps(history)
    with client.arena_factory() as db:
        assert db.query(ArenaSubmission).count() == 2
        evidence = db.query(ArenaSubmission).first()
        assert len(evidence.evaluation_seed) == 64
        evidence.sql_text = "rewritten"
        with pytest.raises(ValueError, match="append-only"):
            db.commit()


def test_assistance_cannot_be_laundered_by_starting_new_attempt(client):
    old = start(client)
    client.post(old + "/hints", json={"level": 1}).raise_for_status()
    url = start(client)
    save(client, url).raise_for_status()
    result = client.post(url + "/submit").json()
    assert result["submission"]["assisted"] is True
    with client.arena_factory() as db:
        assert {event.kind for event in db.query(ArenaAuditEvent).all()} == {"HINT_REVEALED", "SUBMITTED"}


def test_all_attempt_operations_are_owner_scoped(client):
    url = start(client)
    client.headers.update(bearer("other-integrity@example.com"))
    for suffix in ("", "/revisions", "/submissions"):
        assert client.get(url + suffix).status_code == 404
    assert save(client, url).status_code == 404
    for action, payload in (("run", {"sql": DUPLICATES_SQL}), ("tests", {"sql": DUPLICATES_SQL}),
                            ("submit", {"revision": 0}), ("hints", {"level": 1}), ("surrender", {})):
        assert client.post(url + "/" + action, json=payload).status_code == 404


def test_equivalent_cte_and_window_query_passes():
    sql = """WITH x AS (SELECT *, count(*) OVER (PARTITION BY payment_ref) AS n FROM payments)
    SELECT DISTINCT payment_ref, n AS row_count FROM x WHERE n > 1 ORDER BY payment_ref"""
    assert evaluate("payment-duplicate-audit", sql, seed="alternative")["passed"]


def test_worker_limits_and_clean_environment(monkeypatch):
    import app.arena.evaluator as evaluator
    actual_run = subprocess.run
    monkeypatch.setenv("ARENA_TEST_SECRET", "must-not-enter-worker")
    def inspected(*args, **kwargs):
        assert "ARENA_TEST_SECRET" not in kwargs["env"]
        assert "DATABASE_URL" not in kwargs["env"]
        assert kwargs["cwd"].split("pylake-arena-")[-1]
        assert kwargs["timeout"] == 5
        return actual_run(*args, **kwargs)
    monkeypatch.setattr(evaluator.subprocess, "run", inspected)
    with pytest.raises(EvaluationError, match="output limits"):
        practice(MISSIONS[1], "SELECT repeat('x', 20000) FROM payments")
    def timeout(*args, **kwargs):
        raise subprocess.TimeoutExpired(args[0], 5)
    monkeypatch.setattr(evaluator.subprocess, "run", timeout)
    with pytest.raises(EvaluationError, match="deadline"):
        practice(MISSIONS[1], DUPLICATES_SQL)


def test_production_worker_unavailable_fails_closed(client, monkeypatch):
    url = start(client)
    save(client, url).raise_for_status()
    monkeypatch.setattr(get_settings(), "app_env", "production")
    assert client.post(url + "/submit").status_code == 503
    assert client.get(url + "/submissions").json()["submissions"] == []
    assert client.get(url).json()["status"] == "IN_PROGRESS"


def test_migration_evidence_triggers_and_non_destructive_rollback(tmp_path, monkeypatch):
    from alembic import command
    from alembic.config import Config
    url = f"sqlite:///{tmp_path / 'migration.db'}"
    monkeypatch.setattr(get_settings(), "database_url", url)
    config = Config("alembic.ini")
    command.upgrade(config, "head")
    engine = create_engine(url)
    with engine.begin() as db:
        db.execute(text("""INSERT INTO arena_mission_versions
            (id, slug, version, definition, fingerprint, evaluator_version, created_at)
            VALUES ('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','test',1,'{}','hash','v1',CURRENT_TIMESTAMP)"""))
        with pytest.raises(Exception, match="append-only"):
            db.execute(text("UPDATE arena_mission_versions SET fingerprint='tampered'"))
    with pytest.raises(RuntimeError, match="cannot be downgraded"):
        command.downgrade(config, "20261204_0020")
    engine.dispose()
