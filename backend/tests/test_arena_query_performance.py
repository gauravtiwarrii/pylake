"""Mission m070: measured equivalence, efficiency, and replay checks."""

from copy import deepcopy
from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from app.arena import performance_worker
from app.arena.evaluator import EvaluationError, ExecutionUnavailable
from app.arena.query_performance import (
    EVALUATOR_TYPE,
    PERFORMANCE_MISSION,
    PerformanceSubmissionInput,
    PerformanceSubmissionOutcome,
    _measured_case,
    grade,
    practice,
)


def _grade(sql, seed="performance-seed-1"):
    return grade("arena-m070", sql, seed=seed, mission=PERFORMANCE_MISSION)


def test_m070_has_complete_business_and_fixture_contract():
    mission = PERFORMANCE_MISSION
    assert mission["slug"] == "arena-m070"
    assert mission["evaluator_type"] == mission["generator_version"] == EVALUATOR_TYPE
    assert mission["business_context"] and mission["problem_statement"]
    assert len(mission["requirements"]) >= 4
    assert len(mission["hint_levels"]) == 5
    assert mission["tables"][0]["rows"] == mission["rows"]
    assert mission["starter_code"] == mission["baseline_sql"]
    assert mission["reference_sql"] != mission["baseline_sql"]


def test_reference_passes_measured_grading_and_public_practice():
    mission = PERFORMANCE_MISSION
    public = practice(mission, mission["reference_sql"], tests=True)
    run = practice(mission, mission["reference_sql"])
    result = _grade(mission["reference_sql"])
    assert public["passed"] is True
    assert run["passed"] is None and run["criteria"] == {}
    assert result["passed"] is True and result["score"] == 100
    assert all(result["criteria"].values())
    assert result["rows"] == mission["expected_rows"]
    assert result["measurement"]["candidate_rows_scanned"] <= result["measurement"]["budget_rows_scanned"]
    assert result["measurement"]["baseline_rows_scanned"] == 200_000
    PerformanceSubmissionOutcome.model_validate({**result, "runtime_ms": 0, "xp_awarded": 0})


def test_baseline_is_correct_but_exceeds_measured_scan_budget():
    result = _grade(PERFORMANCE_MISSION["baseline_sql"])
    assert result["criteria"]["public_example"] is True
    assert result["criteria"]["protected_cases"] is True
    assert result["criteria"]["performance_budget"] is False
    assert result["passed"] is False and result["score"] == 80
    assert result["measurement"]["candidate_rows_scanned"] == result["measurement"]["baseline_rows_scanned"]
    assert "60%" in result["feedback"]


@pytest.mark.parametrize("sql", [
    PERFORMANCE_MISSION["reference_sql"].replace("AND is_settled", ""),
    PERFORMANCE_MISSION["reference_sql"].replace("MAKE_DATE(2027, 4, 9)", "MAKE_DATE(2027, 4, 10)"),
    PERFORMANCE_MISSION["reference_sql"].replace("ORDER BY customer_id", "ORDER BY customer_id DESC"),
    PERFORMANCE_MISSION["reference_sql"].replace("SUM(net_amount)", "COUNT(*)"),
    PERFORMANCE_MISSION["reference_sql"].replace("AND is_settled", "AND is_settled AND event_id <= 12"),
])
def test_incorrect_edge_and_hardcoded_queries_fail(sql):
    result = _grade(sql)
    assert result["passed"] is False
    assert result["criteria"]["performance_budget"] is False
    assert result["score"] < 100


def test_seed_replay_and_randomized_hidden_rows():
    sql = PERFORMANCE_MISSION["reference_sql"]
    first = _grade(sql, seed="replay-a")
    second = _grade(sql, seed="replay-a")
    other = _grade(sql, seed="replay-b")
    assert first == second
    assert other["passed"] is True
    assert _measured_case(PERFORMANCE_MISSION, sql, "replay-a:0")["expected"] != _measured_case(
        PERFORMANCE_MISSION, sql, "replay-b:0")["expected"]


def test_input_and_outcome_contracts_fail_closed():
    with pytest.raises(ValidationError):
        PerformanceSubmissionInput.model_validate({"sql": "SELECT 1", "extra": "unexpected"})
    with pytest.raises(ValidationError):
        PerformanceSubmissionInput.model_validate({"sql": 7})
    result = _grade(PERFORMANCE_MISSION["reference_sql"])
    result["score"] = 99
    with pytest.raises(ValidationError):
        PerformanceSubmissionOutcome.model_validate({**result, "runtime_ms": 0, "xp_awarded": 0})
    with pytest.raises(EvaluationError):
        _grade("DELETE FROM order_events")


def test_unsupported_mission_and_production_execution_fail_closed(monkeypatch):
    mission = deepcopy(PERFORMANCE_MISSION)
    mission["generator_version"] = "unknown-v1"
    with pytest.raises(EvaluationError, match="unavailable"):
        grade("arena-m070", mission["reference_sql"], seed="x", mission=mission)
    monkeypatch.setattr("app.arena.query_performance.get_settings", lambda: SimpleNamespace(app_env="production"))
    with pytest.raises(ExecutionUnavailable, match="production sandbox"):
        _grade(PERFORMANCE_MISSION["reference_sql"])


def test_measurement_engine_version_fails_closed(monkeypatch):
    monkeypatch.setattr(performance_worker.duckdb, "__version__", "unsupported")
    with pytest.raises(ValueError, match="engine version"):
        performance_worker.main()
