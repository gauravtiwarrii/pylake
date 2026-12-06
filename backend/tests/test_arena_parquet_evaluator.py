"""Typed m060 evaluator contract and public/private separation."""

import json

import pytest
from pydantic import ValidationError

from app.arena import evaluator, parquet_artifact, parquet_evaluator, parquet_m060, parquet_worker
from app.arena.isolated_runtime import SandboxPolicy, SandboxUnavailable
from app.core.config import Settings

pytest_plugins = ("test_arena_integrity",)


@pytest.fixture
def adapter(monkeypatch, tmp_path):
    profile = tmp_path / "seccomp.json"
    profile.write_text("{}")
    policy = SandboxPolicy(image="registry.example/parquet@sha256:" + "a" * 64,
                           seccomp_profile=profile)
    monkeypatch.setattr(parquet_evaluator, "_policy", lambda: policy)
    monkeypatch.setattr(parquet_evaluator, "run_sql", lambda _policy, payload: parquet_worker.evaluate(payload))
    monkeypatch.setattr(parquet_artifact, "run_sql", lambda _policy, payload: parquet_worker.evaluate(payload))
    return policy


def test_public_run_and_tests_never_grade_or_award_xp(adapter):
    mission = parquet_m060.PARQUET_MISSION
    answer = json.dumps(parquet_artifact.REFERENCE_PLAN)
    run = parquet_evaluator.practice(mission, answer, tests=False)
    assert run["mode"] == "run" and run["score"] is None and run["passed"] is None
    assert run["criteria"] == {} and run["xp_awarded"] == 0
    tests = parquet_evaluator.practice(mission, answer, tests=True)
    assert tests["mode"] == "tests" and tests["score"] is None and tests["passed"] is True
    assert tests["xp_awarded"] == 0


def test_submit_uses_protected_fixtures_without_leaking_seed(adapter):
    mission = parquet_m060.PARQUET_MISSION
    answer = json.dumps(parquet_artifact.REFERENCE_PLAN)
    result = parquet_evaluator.grade(mission["slug"], answer, seed="private-m060", mission=mission)
    assert result["score"] == 100 and result["passed"] and result["xp_awarded"] == 0
    assert "private-m060" not in json.dumps(result)
    assert result == parquet_evaluator.grade(mission["slug"], answer, seed="private-m060", mission=mission)
    for change in ({"compression": "snappy"}, {"deduplicate": True}, {"drop_null_amount": True}):
        bad = parquet_evaluator.grade(mission["slug"], json.dumps({**parquet_artifact.REFERENCE_PLAN, **change}),
                                      seed="private-m060", mission=mission)
        assert not bad["passed"] and bad["score"] < 100


def test_typed_outcomes_reject_tampered_scores(adapter):
    mission = parquet_m060.PARQUET_MISSION
    result = parquet_evaluator.grade(mission["slug"], json.dumps(parquet_artifact.REFERENCE_PLAN),
                                     seed="private-m060", mission=mission)
    with pytest.raises(ValidationError, match="Inconsistent"):
        parquet_evaluator.ParquetSubmissionOutcome.model_validate({**result, "score": 0})
    with pytest.raises(ValidationError):
        parquet_evaluator.ParquetSubmissionOutcome.model_validate({**result, "protected_rows": []})


def test_policy_requires_reviewed_config_and_development(monkeypatch):
    monkeypatch.delenv("ARENA_PARQUET_SANDBOX_IMAGE", raising=False)
    monkeypatch.delenv("ARENA_PARQUET_SECCOMP_PROFILE", raising=False)
    monkeypatch.setattr(parquet_evaluator, "get_settings", lambda: Settings(app_env="test"))
    with pytest.raises(SandboxUnavailable, match="unavailable"):
        parquet_evaluator._policy()
    monkeypatch.setattr(parquet_evaluator, "get_settings", lambda: Settings(app_env="production"))
    with pytest.raises(SandboxUnavailable, match="disabled in production"):
        parquet_evaluator._policy()


def test_policy_resolves_configured_relative_seccomp_path(monkeypatch, tmp_path):
    profile = tmp_path / "seccomp.json"
    profile.write_text("{}")
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("ARENA_PARQUET_SANDBOX_IMAGE", "registry.example/parquet@sha256:" + "a" * 64)
    monkeypatch.setenv("ARENA_PARQUET_SECCOMP_PROFILE", "seccomp.json")
    monkeypatch.setattr(parquet_evaluator, "get_settings", lambda: Settings(app_env="test"))
    assert parquet_evaluator._policy().seccomp_profile == profile.resolve()


@pytest.mark.parametrize("answer", [
    '{"format":"parquet","format":"parquet"}',
    '{"types":{"order_id":"string","order_id":"string"}}',
    '{"format":NaN}',
    '[]',
    json.dumps({**parquet_artifact.REFERENCE_PLAN, "write_statistics": "true"}),
])
def test_parquet_plan_rejects_ambiguous_or_untyped_json(answer):
    with pytest.raises(ValueError, match="versioned contract"):
        parquet_artifact.parse_plan(answer)


def test_registered_version_dispatch_and_historical_sql_compatibility(adapter):
    mission = parquet_m060.PARQUET_MISSION
    answer = json.dumps(parquet_artifact.REFERENCE_PLAN)
    result = evaluator.evaluate(mission["slug"], answer, seed="versioned-m060",
                                mission=mission, evaluator_version="parquet-artifact-v1")
    assert result["passed"] and result["score"] == 100
    assert evaluator.practice(mission, answer, tests=False,
                              evaluator_version="parquet-artifact-v1")["score"] is None
    with pytest.raises(evaluator.ExecutionUnavailable, match="unavailable"):
        evaluator.evaluate(mission["slug"], answer, mission=mission,
                           evaluator_version="sql-result-v2")
    legacy = {"slug": "customer-retention-sql", "version": 1,
              "evaluator_type": "sql-result-v2", "table": "orders"}
    assert evaluator._resolve_contract(legacy, "sql-result-v2").evaluator_type == "sql-result-v2"


def test_m060_development_catalog_and_attempt_snapshot(client):
    missions = client.get("/api/v1/arena/missions")
    missions.raise_for_status()
    visible = next(item for item in missions.json()["missions"] if item["slug"] == "arena-m060")
    assert visible["evaluator_type"] == "parquet-artifact-v1"
    assert json.loads(visible["starter_code"]) != parquet_artifact.REFERENCE_PLAN
    assert "reference_plan" not in visible and "generator_version" not in visible
    attempt = client.post("/api/v1/arena/attempts", json={
        "mission_slug": "arena-m060", "idempotency_key": "0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c",
    })
    assert attempt.status_code == 201
    with client.arena_factory() as db:
        from app.arena.versioning import mission_version
        assert mission_version(db, "arena-m060").evaluator_version == "parquet-artifact-v1"
