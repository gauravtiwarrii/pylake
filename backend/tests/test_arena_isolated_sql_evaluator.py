"""Typed registration and fail-closed behavior for development Hard SQL."""

import json
import os
from uuid import uuid4

import pytest

from app.arena import evaluator, isolated_sql_evaluator
from app.arena.catalog import get_mission
from app.arena.hard_sql_missions import HARD_SQL_MISSIONS
from app.arena.isolated_runtime import SandboxDeadline, SandboxPolicy, SandboxUnavailable
from app.core.config import Settings

pytest_plugins = ("test_arena_integrity",)


@pytest.fixture
def isolated_adapter(monkeypatch, tmp_path):
    profile = tmp_path / "seccomp.json"
    profile.write_text("{}")
    policy = SandboxPolicy(image="registry.example/sql@sha256:" + "a" * 64,
                           seccomp_profile=profile)
    monkeypatch.setattr(isolated_sql_evaluator, "_policy", lambda: policy)
    original = HARD_SQL_MISSIONS[0]

    def transport(_policy, payload):
        columns, rows = evaluator._execute(original, payload["rows"], payload["sql"])
        return {"columns": columns, "rows": rows}

    monkeypatch.setattr(isolated_sql_evaluator, "run_sql", transport)
    return policy


def test_registered_hard_sql_contract_and_historical_version(isolated_adapter):
    mission = get_mission("arena-h072")
    assert mission["evaluator_type"] == "isolated-sql-v1"
    answer = mission["reference_sql"]
    public = evaluator.practice(mission, answer, tests=False, evaluator_version="isolated-sql-v1")
    assert public["score"] is None and public["passed"] is None and public["xp_awarded"] == 0
    assert public["criteria"] == {}
    result = evaluator.evaluate(mission["slug"], answer, seed="isolated-fixed", mission=mission,
                                evaluator_version="isolated-sql-v1")
    assert result["score"] == 100 and result["passed"]
    assert "isolated-fixed" not in json.dumps(result)
    with pytest.raises(evaluator.ExecutionUnavailable):
        evaluator.evaluate(mission["slug"], answer, mission=mission,
                           evaluator_version="sql-result-v2")
    legacy = {"slug": "customer-retention-sql", "version": 1,
              "evaluator_type": "sql-result-v2"}
    assert evaluator._resolve_contract(legacy, "sql-result-v2").evaluator_type == "sql-result-v2"


def test_hardcoded_public_answer_fails_protected_isolated_cases(isolated_adapter):
    mission = get_mission("arena-h072")
    result = evaluator.evaluate(mission["slug"], f"SELECT * FROM {mission['table']}",
                                seed="isolated-fixed", mission=mission,
                                evaluator_version="isolated-sql-v1")
    assert not result["passed"] and result["score"] < 100


def test_worker_deadline_fails_closed_without_grading(isolated_adapter, monkeypatch):
    mission = get_mission("arena-h072")
    def deadline(*_args):
        raise SandboxDeadline("Arena sandbox exceeded its deadline.")
    monkeypatch.setattr(isolated_sql_evaluator, "run_sql", deadline)
    with pytest.raises(evaluator.ExecutionUnavailable, match="deadline"):
        evaluator.evaluate(mission["slug"], mission["reference_sql"], mission=mission,
                           evaluator_version="isolated-sql-v1")
    with pytest.raises(evaluator.ExecutionUnavailable, match="deadline"):
        evaluator.practice(mission, mission["reference_sql"], evaluator_version="isolated-sql-v1")


def test_policy_requires_pinned_image_and_development(monkeypatch, tmp_path):
    monkeypatch.delenv("ARENA_SQL_SANDBOX_IMAGE", raising=False)
    monkeypatch.delenv("ARENA_SQL_SECCOMP_PROFILE", raising=False)
    monkeypatch.setattr(isolated_sql_evaluator, "get_settings", lambda: Settings(app_env="test"))
    with pytest.raises(SandboxUnavailable, match="unavailable"):
        isolated_sql_evaluator._policy()
    profile = tmp_path / "profile.json"
    profile.write_text("{}")
    monkeypatch.setenv("ARENA_SQL_SANDBOX_IMAGE", "sql:latest")
    monkeypatch.setenv("ARENA_SQL_SECCOMP_PROFILE", str(profile))
    with pytest.raises(SandboxUnavailable, match="invalid"):
        isolated_sql_evaluator._policy()
    monkeypatch.setattr(isolated_sql_evaluator, "get_settings", lambda: Settings(app_env="production"))
    with pytest.raises(SandboxUnavailable, match="disabled in production"):
        isolated_sql_evaluator._policy()


def test_development_catalog_attempt_snapshot_and_unavailable_runtime(client, monkeypatch):
    monkeypatch.delenv("ARENA_SQL_SANDBOX_IMAGE", raising=False)
    monkeypatch.delenv("ARENA_SQL_SECCOMP_PROFILE", raising=False)
    missions = client.get("/api/v1/arena/missions").json()["missions"]
    published = {item["slug"] for item in missions if item.get("evaluator_type") == "isolated-sql-v1"}
    assert published == {mission["slug"] for mission in HARD_SQL_MISSIONS}
    public = next(item for item in missions if item["slug"] == "arena-h072")
    assert public["evaluator_type"] == "isolated-sql-v1"
    assert "reference_sql" not in public and "generator_version" not in public
    created = client.post("/api/v1/arena/attempts", json={
        "mission_slug": "arena-h072", "idempotency_key": str(uuid4()),
    })
    assert created.status_code == 201, created.text
    url = "/api/v1/arena/attempts/" + created.json()["id"]
    attempt = client.get(url).json()
    assert attempt["mission_slug"] == "arena-h072"
    assert client.post(url + "/run", json={"sql": "SELECT * FROM customer_changes"}).status_code == 503
    saved = client.patch(url, json={"sql": "SELECT * FROM customer_changes", "revision": 0})
    assert saved.status_code == 200, saved.text
    assert client.post(url + "/submit", json={"revision": 1}).status_code == 503
    assert client.get("/api/v1/arena/dashboard").json()["xp"] == 0


@pytest.mark.skipif(not (os.getenv("ARENA_SQL_SANDBOX_IMAGE") and
                         os.getenv("ARENA_SQL_SECCOMP_PROFILE")),
                    reason="Opt-in digest-pinned SQL container not configured")
def test_real_container_http_submit_grants_xp_once(client):
    mission = get_mission("arena-h072")
    created = client.post("/api/v1/arena/attempts", json={
        "mission_slug": mission["slug"], "idempotency_key": str(uuid4()),
    })
    assert created.status_code == 201, created.text
    url = "/api/v1/arena/attempts/" + created.json()["id"]
    saved = client.patch(url, json={"sql": mission["reference_sql"], "revision": 0})
    assert saved.status_code == 200, saved.text
    first = client.post(url + "/submit", json={"revision": 1})
    assert first.status_code == 200, first.text
    assert first.json()["result"]["passed"] is True
    assert first.json()["result"]["xp_awarded"] == mission["xp_reward"]
    assert first.json()["submission"]["evaluator_version"] == "isolated-sql-v1"
    replay = client.post(url + "/submit", json={"revision": 1})
    assert replay.status_code == 200 and replay.json()["result"]["xp_awarded"] == 0


@pytest.mark.skipif(not (os.getenv("ARENA_SQL_SANDBOX_IMAGE") and
                         os.getenv("ARENA_SQL_SECCOMP_PROFILE")),
                    reason="Opt-in digest-pinned SQL container not configured")
def test_real_container_rejects_invalid_column_as_input_error():
    mission = get_mission("arena-h072")
    with pytest.raises(evaluator.EvaluationError, match="Check syntax, column names"):
        evaluator.evaluate(mission["slug"], "SELECT missing FROM customer_changes",
                           mission=mission, evaluator_version="isolated-sql-v1")
