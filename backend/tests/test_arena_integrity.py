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
from app.arena.evaluator import EvaluationError, evaluate, practice
from app.arena.models import (
    ArenaAuditEvent,
    ArenaMissionAuthoringEvent,
    ArenaMissionSelectionEvent,
    ArenaMissionVersion,
    ArenaSubmission,
)
from app.core.config import Settings, get_settings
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


def test_public_catalog_search_filters_pagination_and_cache_boundary(client):
    client.headers.clear()
    first = client.get("/api/v1/arena/catalog", params={"limit": 1})
    assert first.status_code == 200
    assert first.headers["cache-control"] == "public, max-age=30"
    assert first.json()["total"] >= 2
    assert first.json()["next_offset"] == 1
    second = client.get("/api/v1/arena/catalog", params={"limit": 1, "offset": 1})
    assert second.status_code == 200
    expected_next = 2 if second.json()["total"] > 2 else None
    assert second.json()["next_offset"] == expected_next
    assert first.json()["missions"][0]["slug"] != second.json()["missions"][0]["slug"]
    filtered = client.get("/api/v1/arena/catalog", params={
        "q": "DUPLICATE", "category": "data quality", "difficulty": "junior engineer",
    })
    assert filtered.status_code == 200
    assert [item["slug"] for item in filtered.json()["missions"]] == ["payment-duplicate-audit"]
    assert client.get("/api/v1/arena/catalog", params={"offset": -1}).status_code == 422
    assert client.get("/api/v1/arena/catalog", params={"limit": 51}).status_code == 422
    for result in (first, second, filtered):
        body = result.json()
        for item in body["missions"]:
            assert not {"latest_attempt", "completed", "protected_cases",
                        "expected_rows", "reference_sql"}.intersection(item)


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
        db.execute(text("""INSERT INTO arena_mission_selections (slug,version,updated_at)
            VALUES ('test',1,CURRENT_TIMESTAMP)"""))
        db.execute(text("""INSERT INTO arena_mission_selection_events
            (id,slug,previous_version,selected_version,actor_clerk_id,created_at)
            VALUES ('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb','test',1,1,'author',CURRENT_TIMESTAMP)"""))
        with pytest.raises(Exception, match="append-only"):
            db.execute(text("UPDATE arena_mission_selection_events SET selected_version=2"))
    with pytest.raises(RuntimeError, match="cannot be downgraded"):
        command.downgrade(config, "20261204_0020")
    engine.dispose()


def test_empty_selection_migration_downgrades_and_reupgrades(tmp_path, monkeypatch):
    from alembic import command
    from alembic.config import Config

    url = f"sqlite:///{tmp_path / 'empty-selection.db'}"
    monkeypatch.setattr(get_settings(), "database_url", url)
    config = Config("alembic.ini")
    command.upgrade(config, "head")
    command.downgrade(config, "20261205_0023")
    command.upgrade(config, "head")
    engine = create_engine(url)
    with engine.connect() as db:
        assert db.execute(text("SELECT count(*) FROM arena_mission_selections")).scalar() == 0
    engine.dispose()


def _authoring_definition():
    return {
        "slug": "duplicate-reference-count",
        "evaluator_type": "sql-result-v2",
        "title": "Count duplicated references",
        "category": "Data quality",
        "difficulty": "Easy",
        "difficulty_rank": 1,
        "estimated_minutes": 15,
        "xp_reward": 80,
        "summary": "Find references repeated in the supplied payment rows.",
        "business_context": "The finance team needs duplicate references before reconciliation.",
        "problem_statement": "Return every payment reference appearing more than once and its row count.",
        "requirements": ["Group by payment_ref.", "Keep only references with more than one row."],
        "acceptance_criteria": ["Return payment_ref and row_count.", "Sort by payment_ref ascending."],
        "resource_constraints": "Read-only SQL over the supplied synthetic table.",
        "table": "authoring_payments",
        "columns": [
            {"name": "payment_id", "type": "VARCHAR", "description": "Synthetic row identifier."},
            {"name": "payment_ref", "type": "VARCHAR", "description": "Payment reference."},
        ],
        "rows": [["p1", "ref-a"], ["p2", "ref-a"], ["p3", "ref-b"]],
        "expected_columns": ["payment_ref", "row_count"],
        "expected_rows": [["ref-a", 2]],
        "required_columns": ["payment_ref"],
        "hint_levels": [
            "Group rows by the reference.",
            "Count the rows in each group.",
            "Filter groups after aggregation.",
            "Use HAVING COUNT(*) > 1.",
            "Order the output by payment_ref.",
        ],
        "reference_sql": (
            "SELECT payment_ref, COUNT(*) AS row_count FROM authoring_payments "
            "GROUP BY payment_ref HAVING COUNT(*) > 1 ORDER BY payment_ref"
        ),
        "protected_cases": [
            {
                "rows": [["x1", "ref-x"], ["x2", "ref-x"], ["y1", "ref-y"]],
                "expected_columns": ["payment_ref", "row_count"],
                "expected_rows": [["ref-x", 2]],
            },
            {
                "rows": [["z1", "ref-z"], ["a1", "ref-a"], ["z2", "ref-z"], ["a2", "ref-a"]],
                "expected_columns": ["payment_ref", "row_count"],
                "expected_rows": [["ref-a", 2], ["ref-z", 2]],
            },
        ],
    }


def test_authoring_fails_closed_without_configured_global_author(client, monkeypatch):
    import app.arena.authoring as authoring

    monkeypatch.setattr(authoring, "get_settings", lambda: Settings(arena_author_ids=""))
    response = client.post(
        "/api/v1/arena/authoring/drafts",
        json={"definition": _authoring_definition()},
    )
    assert response.status_code == 403


def test_authoring_requires_independent_review_and_publishes_private_fixtures(client, monkeypatch):
    import app.arena.authoring as authoring

    settings = Settings(arena_author_ids="user_integrity@example.com,user_reviewer@example.com")
    monkeypatch.setattr(authoring, "get_settings", lambda: settings)
    invalid = _authoring_definition()
    invalid["table"] = 'payments"; DROP TABLE users; --'
    invalid_response = client.post(
        "/api/v1/arena/authoring/drafts",
        json={"definition": invalid},
    )
    assert invalid_response.status_code == 422
    response = client.post(
        "/api/v1/arena/authoring/drafts",
        json={"definition": _authoring_definition()},
    )
    assert response.status_code == 201, response.text
    draft = response.json()
    draft_url = f"/api/v1/arena/authoring/drafts/{draft['id']}"
    requested = client.post(draft_url + "/request-review", json={"revision": 1})
    assert requested.status_code == 200, requested.text
    assert requested.json()["status"] == "IN_REVIEW"
    self_review = client.post(draft_url + "/review", json={"revision": 1, "approved": True})
    assert self_review.status_code == 403

    client.headers.update(bearer("reviewer@example.com", subject="user_reviewer@example.com"))
    approved = client.post(draft_url + "/review", json={"revision": 1, "approved": True})
    assert approved.status_code == 200, approved.text
    assert approved.json()["status"] == "APPROVED"

    client.headers.update(bearer("integrity@example.com", subject="user_integrity@example.com"))
    monkeypatch.setattr(
        authoring,
        "get_settings",
        lambda: Settings(
            app_env="production",
            arena_author_ids="user_integrity@example.com,user_reviewer@example.com",
        ),
    )
    assert client.post(draft_url + "/publish", json={"revision": 1}).status_code == 503
    monkeypatch.setattr(authoring, "get_settings", lambda: settings)
    with ThreadPoolExecutor(2) as pool:
        publish_responses = list(
            pool.map(
                lambda _: client.post(draft_url + "/publish", json={"revision": 1}),
                range(2),
            )
        )
    assert sorted(response.status_code for response in publish_responses) == [200, 409]
    published = next(response for response in publish_responses if response.status_code == 200)
    assert published.json()["version"] == 1
    mission_response = client.get("/api/v1/arena/missions")
    mission_response.raise_for_status()
    mission = next(item for item in mission_response.json()["missions"]
                   if item["slug"] == "duplicate-reference-count")
    assert mission["evaluator_type"] == "sql-result-v2"
    assert "reference_sql" not in mission
    assert "protected_cases" not in mission

    attempt = client.post("/api/v1/arena/attempts", json={
        "mission_slug": "duplicate-reference-count",
        "idempotency_key": str(uuid4()),
    })
    assert attempt.status_code == 201, attempt.text
    attempt_url = "/api/v1/arena/attempts/" + attempt.json()["id"]
    saved = client.patch(attempt_url, json={"sql": _authoring_definition()["reference_sql"], "revision": 0})
    assert saved.status_code == 200, saved.text
    submitted = client.post(attempt_url + "/submit", json={"revision": 1})
    assert submitted.status_code == 200, submitted.text
    assert submitted.json()["result"]["passed"] is True
    with client.arena_factory() as db:
        events = db.query(ArenaMissionAuthoringEvent).all()
        assert {event.kind for event in events} == {
            "DRAFT_CREATED", "REVIEW_REQUESTED", "DRAFT_APPROVED", "MISSION_PUBLISHED",
        }
        version = db.query(ArenaMissionVersion).filter_by(
            slug="duplicate-reference-count", version=1
        ).one()
        version.fingerprint = "changed"
        with pytest.raises(ValueError, match="append-only"):
            db.commit()


def test_version_selection_preserves_historical_attempts_and_is_author_only(client, monkeypatch):
    import app.arena.authoring as authoring

    monkeypatch.setattr(authoring, "get_settings", lambda: Settings(
        arena_author_ids="user_integrity@example.com,user_reviewer@example.com"
    ))
    base = "/api/v1/arena/authoring"

    def publish(title):
        definition = _authoring_definition()
        definition["title"] = title
        draft = client.post(base + "/drafts", json={"definition": definition})
        assert draft.status_code == 201, draft.text
        url = base + "/drafts/" + draft.json()["id"]
        assert client.post(url + "/request-review", json={"revision": 1}).status_code == 200
        client.headers.update(bearer("reviewer@example.com", subject="user_reviewer@example.com"))
        queue = client.get(base + "/reviews")
        assert queue.status_code == 200
        assert any(item["id"] == draft.json()["id"] for item in queue.json()["drafts"])
        assert client.post(url + "/review", json={"revision": 1, "approved": True}).status_code == 200
        client.headers.update(bearer("integrity@example.com", subject="user_integrity@example.com"))
        result = client.post(url + "/publish", json={"revision": 1})
        assert result.status_code == 200, result.text
        return result.json()["version"]

    assert publish("Original published title") == 1
    first = client.post("/api/v1/arena/attempts", json={
        "mission_slug": "duplicate-reference-count", "idempotency_key": str(uuid4()),
    })
    assert first.status_code == 201
    assert first.json()["mission_version"] == 1
    assert publish("Second published title") == 2
    second = client.post("/api/v1/arena/attempts", json={
        "mission_slug": "duplicate-reference-count", "idempotency_key": str(uuid4()),
    })
    assert second.status_code == 201
    assert second.json()["mission_version"] == 2
    versions_url = base + "/versions/duplicate-reference-count"
    history = client.get(versions_url)
    assert history.status_code == 200
    assert history.json()["selected_version"] == 2
    assert {item["version"] for item in history.json()["versions"]} == {1, 2}
    assert "reference_sql" not in json.dumps(history.json())
    assert client.post(versions_url + "/select", json={"version": 3, "expected_version": 2}).status_code == 404
    client.headers.update(bearer("ordinary@example.com"))
    assert client.get(versions_url).status_code == 403
    assert client.post(versions_url + "/select", json={"version": 1, "expected_version": 2}).status_code == 403
    client.headers.update(bearer("integrity@example.com", subject="user_integrity@example.com"))
    with ThreadPoolExecutor(2) as pool:
        selections = list(pool.map(
            lambda _: client.post(versions_url + "/select", json={"version": 1, "expected_version": 2}),
            range(2),
        ))
    assert sorted(item.status_code for item in selections) == [200, 409]
    assert client.post(versions_url + "/select", json={"version": 2, "expected_version": 2}).status_code == 409
    catalog = client.get("/api/v1/arena/missions").json()["missions"]
    assert next(item for item in catalog if item["slug"] == "duplicate-reference-count")["title"] == "Original published title"
    discovery = client.get("/api/v1/arena/catalog", params={"q": "duplicate-reference-count"}).json()
    assert discovery["missions"][0]["title"] == "Original published title"
    third = client.post("/api/v1/arena/attempts", json={
        "mission_slug": "duplicate-reference-count", "idempotency_key": str(uuid4()),
    })
    assert third.status_code == 201
    assert third.json()["mission_version"] == 1
    assert client.get("/api/v1/arena/attempts/" + first.json()["id"]).json()["mission"]["version"] == 1
    assert client.get("/api/v1/arena/attempts/" + second.json()["id"]).json()["mission"]["version"] == 2
    with client.arena_factory() as db:
        events = db.query(ArenaMissionSelectionEvent).order_by(ArenaMissionSelectionEvent.created_at).all()
        assert [(item.previous_version, item.selected_version) for item in events] == [(0, 1), (1, 2), (2, 1)]
        events[-1].selected_version = 2
        with pytest.raises(ValueError, match="append-only"):
            db.commit()
