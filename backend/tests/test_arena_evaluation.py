import pytest
import json
import uuid
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from clerk_sessions import current_headers, provision, sign_in
from app.core.db import Base, get_db
from app.main import app

from dataclasses import replace
from copy import deepcopy

from app.arena.catalog import MISSIONS
from app.arena.declarative_medium import DECLARATIVE_MISSIONS
from app.arena.evaluator import EvaluationError, ExecutionUnavailable, evaluate, practice
import app.arena.evaluator as evaluator
from app.arena.protected_cases import generate_cases


RETENTION_SQL = """
SELECT customer_id, COUNT(*) AS order_count, ROUND(SUM(amount), 2) AS total_spend
FROM orders
WHERE status = 'completed'
GROUP BY customer_id
HAVING COUNT(*) >= 2
ORDER BY total_spend DESC, customer_id ASC
"""

DUPLICATES_SQL = """
SELECT payment_ref, COUNT(*) AS row_count
FROM payments
GROUP BY payment_ref
HAVING COUNT(*) > 1
ORDER BY payment_ref ASC
"""


def test_protected_cases_are_reproducible_and_vary_by_seed():
    for slug in ("customer-retention-sql", "payment-duplicate-audit"):
        assert generate_cases(slug, "seed-one") == generate_cases(slug, "seed-one")
        assert generate_cases(slug, "seed-one") != generate_cases(slug, "seed-two")


def test_hardcoded_public_answers_fail_private_cases():
    sql = """SELECT payment_ref, COUNT(*) AS row_count FROM payments
             WHERE payment_ref IN ('ref-a', 'ref-b')
             GROUP BY payment_ref HAVING COUNT(*) > 1 ORDER BY payment_ref"""
    result = evaluate("payment-duplicate-audit", sql, seed="test-seed")
    assert result["criteria"]["public_example"] is True
    assert result["criteria"]["protected_cases"] is False
    assert not result["passed"]


@pytest.mark.parametrize(
    ("slug", "sql"),
    [
        ("customer-retention-sql", RETENTION_SQL),
        ("payment-duplicate-audit", DUPLICATES_SQL),
    ],
)
def test_reference_solutions_pass_public_and_protected_fixtures(slug, sql):
    result = evaluate(slug, sql)

    assert result["passed"] is True, result
    assert result["score"] == 100
    assert result["runtime_ms"] >= 0
    assert result["xp_awarded"] == 0
    assert result["criteria"] == {
        "public_example": True,
        "protected_cases": True,
        "output_contract": True,
        "safe_execution": True,
    }


def test_wrong_business_filter_fails_protected_cases():
    result = evaluate(
        "customer-retention-sql",
        RETENTION_SQL.replace("status = 'completed'", "status <> 'cancelled'"),
    )

    assert result["passed"] is False
    assert result["criteria"]["protected_cases"] is False


def test_evaluator_registry_fails_closed_and_preserves_legacy_replay(monkeypatch):
    mission = deepcopy(MISSIONS[1])
    original = evaluate(mission["slug"], DUPLICATES_SQL, seed="fixed-seed", mission=mission)
    replay = evaluate(mission["slug"], DUPLICATES_SQL, seed="fixed-seed", mission=mission)
    assert {key: value for key, value in original.items() if key != "runtime_ms"} == {
        key: value for key, value in replay.items() if key != "runtime_ms"
    }
    with pytest.raises(ExecutionUnavailable, match="version is unavailable"):
        evaluate(mission["slug"], DUPLICATES_SQL, mission=mission, evaluator_version="sql-result-v3")
    mission["evaluator_type"] = "unregistered"
    with pytest.raises(ExecutionUnavailable, match="version is unavailable"):
        evaluate(mission["slug"], DUPLICATES_SQL, mission=mission)
    with pytest.raises(ExecutionUnavailable, match="version is unavailable"):
        practice(mission, DUPLICATES_SQL)
    mission["evaluator_type"] = "sql-result-v2"
    with pytest.raises(EvaluationError, match="1 to 20,000"):
        evaluate(mission["slug"], "x" * 20_001, mission=mission)

    key = ("sql-result-v2", "sql-result-v2")
    contract = evaluator._REGISTRY[key]
    monkeypatch.setitem(evaluator._REGISTRY, key, replace(contract, run=lambda *args, **kwargs: {
        **original, "score": 999, "feedback": "private fixture leaked"
    }))
    with pytest.raises(EvaluationError, match="invalid result") as error:
        evaluate(mission["slug"], DUPLICATES_SQL, mission=mission)
    assert "private fixture" not in str(error.value)


@pytest.mark.parametrize(
    "sql",
    [
        "SELECT * FROM read_csv('/etc/passwd')",
        "DROP TABLE orders",
        "SELECT * FROM other_table",
        "SELECT 1; SELECT 2",
    ],
)
def test_rejects_unsafe_or_unscoped_sql(sql):
    with pytest.raises(EvaluationError):
        evaluate("customer-retention-sql", sql)


@pytest.fixture()
def arena_client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    testing_session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(bind=engine)

    def override_db():
        with testing_session() as session:
            yield session

    app.dependency_overrides[get_db] = override_db
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def test_configuration_mission_is_versioned_and_awards_ledger_xp(arena_client):
    client = arena_client
    provision(client, "arena-config@example.com", "Config Learner")
    assert sign_in(client, "arena-config@example.com").status_code == 200
    headers = current_headers(client)
    mission = next(item for item in DECLARATIVE_MISSIONS if item["slug"] == "arena-m058")
    public = client.get("/api/v1/arena/missions", headers=headers).json()["missions"]
    published = next(item for item in public if item["slug"] == mission["slug"])
    assert published["evaluator_type"] == "pipeline-config-v1"
    assert "reference_config" not in published and "feedback_guidance" not in published
    started = client.post("/api/v1/arena/attempts", headers=headers, json={
        "mission_slug": mission["slug"], "idempotency_key": str(uuid.uuid4()),
    })
    assert started.status_code == 201
    attempt_id = started.json()["id"]
    content = json.dumps(mission["reference_config"])
    run = client.post(f"/api/v1/arena/attempts/{attempt_id}/run", headers=headers, json={"sql": content})
    assert run.status_code == 200 and run.json()["score"] is None
    saved = client.patch(f"/api/v1/arena/attempts/{attempt_id}", headers=headers,
                         json={"sql": content, "revision": 0})
    assert saved.status_code == 200
    submitted = client.post(f"/api/v1/arena/attempts/{attempt_id}/submit", headers=headers)
    assert submitted.status_code == 200
    assert submitted.json()["result"]["passed"] is True
    assert submitted.json()["result"]["xp_awarded"] == mission["xp_reward"]
    assert submitted.json()["submission"]["evaluator_version"] == "pipeline-config-v1"
    assert client.get("/api/v1/arena/dashboard", headers=headers).json()["xp"] == mission["xp_reward"]


def test_authenticated_attempt_lifecycle_rewards_once_and_is_user_scoped(arena_client):
    client = arena_client
    provision(client, "arena-learner@example.com", "Arena Learner")
    assert sign_in(client, "arena-learner@example.com").status_code == 200
    learner_headers = current_headers(client)

    catalog = client.get("/api/v1/arena/missions", headers=learner_headers)
    assert catalog.status_code == 200
    assert len(catalog.json()["missions"]) >= 2
    assert {"customer-retention-sql", "payment-duplicate-audit"}.issubset(
        {item["slug"] for item in catalog.json()["missions"]}
    )
    assert catalog.json()["coming_soon"]

    import uuid

    key = str(uuid.uuid4())
    start = client.post(
        "/api/v1/arena/attempts",
        headers=learner_headers,
        json={"mission_slug": "customer-retention-sql", "idempotency_key": key},
    )
    assert start.status_code == 201
    attempt_id = start.json()["id"]
    report_url = f"/api/v1/arena/attempts/{attempt_id}/report"
    assert client.get(report_url, headers=learner_headers).status_code == 409
    retry = client.post(
        "/api/v1/arena/attempts",
        headers=learner_headers,
        json={"mission_slug": "customer-retention-sql", "idempotency_key": key},
    )
    assert retry.json()["id"] == attempt_id

    hint = client.post(f"/api/v1/arena/attempts/{attempt_id}/hints", headers=learner_headers, json={"level": 1})
    assert hint.status_code == 200
    skipped = client.post(f"/api/v1/arena/attempts/{attempt_id}/hints", headers=learner_headers, json={"level": 3})
    assert skipped.status_code == 409
    protected_answer = client.post(f"/api/v1/arena/attempts/{attempt_id}/hints", headers=learner_headers, json={"level": 5})
    assert protected_answer.status_code == 403

    saved = client.patch(
        f"/api/v1/arena/attempts/{attempt_id}",
        headers=learner_headers,
        json={"sql": RETENTION_SQL, "revision": 0},
    )
    assert saved.status_code == 200
    submitted = client.post(f"/api/v1/arena/attempts/{attempt_id}/submit", headers=learner_headers)
    assert submitted.status_code == 200
    assert submitted.json()["result"]["passed"] is True
    assert submitted.json()["result"]["xp_awarded"] == 120
    assert "evaluation_seed" not in submitted.json()
    report_response = client.get(report_url, headers=learner_headers)
    assert report_response.status_code == 200
    report = report_response.json()
    assert report["mission"]["slug"] == "customer-retention-sql"
    assert report["mission"]["version"] == 1
    assert report["assessment"]["passed"] is True
    assert report["assessment"]["score"] == 100
    assert report["assessment"]["assisted"] is True
    assert report["assessment"]["fingerprint"] == submitted.json()["submission"]["fingerprint"]
    assert report["xp_earned"] == 120
    assert "evaluation_seed" not in str(report) and "reference_sql" not in str(report)
    assert RETENTION_SQL not in str(report)
    assert client.get("/api/v1/arena/dashboard", headers=learner_headers).json()["xp"] == 120
    progress = client.get("/api/v1/arena/dashboard", headers=learner_headers).json()
    assert any(item["id"] == "first-solve" for item in progress["achievements"])
    assert progress["skill_ratings"] == [{"skill": "SQL engineering", "rating": 100,
                                          "completed_missions": 1, "available_missions": 1}]
    portfolio = client.get("/api/v1/arena/portfolio", headers=learner_headers).json()
    assert portfolio["total"] == 1
    assert portfolio["entries"][0]["mission_slug"] == "customer-retention-sql"
    assert portfolio["entries"][0]["score"] == 100

    edited = client.patch(f"/api/v1/arena/attempts/{attempt_id}", headers=learner_headers, json={"sql": "SELECT 1", "revision": 1})
    assert edited.status_code == 409
    assert client.get(f"/api/v1/arena/attempts/{attempt_id}", headers=learner_headers).json()["sql"] == RETENTION_SQL

    repeated = client.post(f"/api/v1/arena/attempts/{attempt_id}/submit", headers=learner_headers)
    assert repeated.status_code == 200
    assert repeated.json()["result"]["xp_awarded"] == 0
    assert client.get("/api/v1/arena/dashboard", headers=learner_headers).json()["xp"] == 120
    assert client.get(report_url, headers=learner_headers).json()["xp_earned"] == 120
    reveal = client.post(f"/api/v1/arena/attempts/{attempt_id}/hints", headers=learner_headers, json={"level": 5})
    assert reveal.status_code == 200

    provision(client, "arena-other@example.com", "Other Learner")
    assert sign_in(client, "arena-other@example.com").status_code == 200
    other_headers = current_headers(client)
    assert client.get(f"/api/v1/arena/attempts/{attempt_id}", headers=other_headers).status_code == 404
    assert client.get(report_url, headers=other_headers).status_code == 404
    assert client.get("/api/v1/arena/portfolio", headers=other_headers).json()["total"] == 0
