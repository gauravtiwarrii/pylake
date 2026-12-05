"""Exact evaluator dispatch and multi-source fixture boundaries."""

from dataclasses import replace

import pytest

from app.arena import evaluator


def _joined_mission():
    return {
        "slug": "contract-join", "version": 1, "evaluator_type": "sql-result-v2",
        "generator_version": "easy-v1",
        "tables": [
            {"table": "orders", "columns": [
                {"name": "id", "type": "INTEGER"},
                {"name": "customer_id", "type": "VARCHAR"},
                {"name": "amount", "type": "INTEGER"},
            ], "rows": [[1, "a", 12], [2, "b", 25]]},
            {"table": "customers", "columns": [
                {"name": "id", "type": "VARCHAR"},
                {"name": "region", "type": "VARCHAR"},
            ], "rows": [["a", "east"], ["b", "west"]]},
        ],
        "expected_columns": ["region", "revenue"],
        "expected_rows": [["east", 12], ["west", 25]],
        "reference_sql": "SELECT c.region, SUM(o.amount) AS revenue FROM orders o JOIN customers c ON o.customer_id = c.id GROUP BY c.region ORDER BY c.region",
    }


def test_multitable_generated_cases_reject_public_answer(monkeypatch):
    mission = _joined_mission()
    private = {
        "orders": [[9, "new", 61], [10, "a", 3]],
        "customers": [["new", "north"], ["a", "east"]],
    }
    monkeypatch.setattr(evaluator, "_generated_rows", lambda mission, seed: private)
    correct = evaluator.evaluate(mission["slug"], mission["reference_sql"], seed="fixed", mission=mission)
    assert correct["passed"] and correct["score"] == 100
    hardcoded = evaluator.evaluate(mission["slug"], "SELECT DISTINCT 'east' AS region, 12 AS revenue FROM orders UNION ALL SELECT DISTINCT 'west', 25 FROM customers ORDER BY region", seed="fixed", mission=mission)
    assert hardcoded["criteria"]["public_example"]
    assert not hardcoded["criteria"]["protected_cases"]
    assert not hardcoded["passed"]


def test_multitable_scope_and_unknown_generator_fail_closed(monkeypatch):
    mission = _joined_mission()
    with pytest.raises(evaluator.EvaluationError, match="supplied mission tables"):
        evaluator.evaluate(mission["slug"], "SELECT * FROM secrets", mission=mission)
    mission["generator_version"] = "unregistered"
    with pytest.raises(evaluator.ExecutionUnavailable, match="fixture generator"):
        evaluator.evaluate(mission["slug"], mission["reference_sql"], mission=mission)


def test_registration_rejects_duplicate_and_invalid_contract():
    contract = evaluator._REGISTRY[("sql-result-v2", "sql-result-v2")]
    with pytest.raises(ValueError, match="already registered"):
        evaluator.register_evaluator(contract)
    with pytest.raises(ValueError, match="Invalid evaluator"):
        evaluator.register_evaluator(replace(contract, version=""))


def test_strict_input_and_output_contract(monkeypatch):
    mission = _joined_mission()
    with pytest.raises(evaluator.EvaluationError, match="1 to 20,000"):
        evaluator.evaluate(mission["slug"], 123, mission=mission)
    key = ("sql-result-v2", "sql-result-v2")
    contract = evaluator._REGISTRY[key]
    monkeypatch.setitem(evaluator._REGISTRY, key, replace(contract, run=lambda *args, **kwargs: {
        "mode": "submit", "score": 100, "passed": True, "feedback": "ok",
        "criteria": {"public_example": True, "protected_cases": True, "output_contract": True,
                     "safe_execution": True, "secret": True},
        "columns": [], "rows": [],
    }))
    with pytest.raises(evaluator.EvaluationError, match="invalid result"):
        evaluator.evaluate(mission["slug"], mission["reference_sql"], mission=mission)
