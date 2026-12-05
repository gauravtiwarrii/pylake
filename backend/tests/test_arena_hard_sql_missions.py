"""Unpublished Hard SQL candidate grading and fixture matrix."""

import pytest

from app.arena import evaluator
from app.arena.hard_sql_missions import (
    GENERATOR_VERSION, HARD_SQL_MISSIONS, generate_hard_rows,
)
from app.arena.medium_missions import reference_result


@pytest.fixture(autouse=True)
def hard_generator_dispatch(monkeypatch):
    """Exercise the real evaluator while the candidate remains unregistered."""
    original = evaluator._generated_rows

    def generated(mission, seed):
        if mission.get("generator_version") == GENERATOR_VERSION:
            return generate_hard_rows(mission["slug"], seed)
        return original(mission, seed)

    monkeypatch.setattr(evaluator, "_generated_rows", generated)


def _sql_literal(value):
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, str):
        return "'" + value.replace("'", "''") + "'"
    return str(value)


@pytest.mark.parametrize("mission", HARD_SQL_MISSIONS, ids=lambda mission: mission["slug"])
def test_hard_candidate_contract_and_seeded_cases(mission):
    assert mission["generator_version"] == GENERATOR_VERSION
    assert mission["evaluator_type"] == "sql-result-v2"
    assert len(mission["tables"]) >= 1
    assert len(mission["hint_levels"]) == 5
    assert mission["reference_sql"] not in mission["starter_code"]
    assert mission["xp_reward"] > 0
    assert all(source["rows"] for source in mission["tables"])
    public_columns, public_rows = reference_result(mission["tables"], mission["reference_sql"])
    assert public_columns == mission["expected_columns"]
    assert public_rows == mission["expected_rows"]
    assert public_rows

    protected_outputs = []
    for seed in ("alpha", "beta"):
        rows = generate_hard_rows(mission["slug"], seed)
        assert rows == generate_hard_rows(mission["slug"], seed)
        assert set(rows) == {source["table"] for source in mission["tables"]}
        tables = [{**source, "rows": rows[source["table"]]} for source in mission["tables"]]
        columns, expected = reference_result(tables, mission["reference_sql"])
        assert columns == public_columns
        assert expected and expected != public_rows
        protected_outputs.append(expected)
    assert protected_outputs[0] != protected_outputs[1]


@pytest.mark.parametrize("mission", HARD_SQL_MISSIONS, ids=lambda mission: mission["slug"])
def test_hard_reference_grades_and_is_reproducible(mission):
    first = evaluator.evaluate(mission["slug"], mission["reference_sql"],
                               seed="hard-matrix-seed", mission=mission)
    second = evaluator.evaluate(mission["slug"], mission["reference_sql"],
                                seed="hard-matrix-seed", mission=mission)
    for result in (first, second):
        assert result["passed"] is True
        assert result["score"] == 100
        assert result["criteria"]["protected_cases"] is True
        assert result["xp_awarded"] == 0
    assert first["criteria"] == second["criteria"]
    assert first["rows"] == second["rows"]


@pytest.mark.parametrize("mission", HARD_SQL_MISSIONS, ids=lambda mission: mission["slug"])
def test_hardcoded_public_output_fails_protected_cases(mission):
    values = ",".join("(" + ",".join(_sql_literal(cell) for cell in row) + ")"
                      for row in mission["expected_rows"])
    columns = ",".join(f'"{name}"' for name in mission["expected_columns"])
    sql = (f"SELECT v.* FROM (VALUES {values}) AS v({columns}) "
           f"WHERE EXISTS (SELECT 1 FROM {mission['table']})")
    result = evaluator.evaluate(mission["slug"], sql, seed="hard-matrix-seed", mission=mission)
    assert result["criteria"]["public_example"] is True
    assert result["criteria"]["protected_cases"] is False
    assert result["passed"] is False
    assert "Seeded protected cases" in result["feedback"]
    assert "seed-" not in result["feedback"]


@pytest.mark.parametrize("mission", HARD_SQL_MISSIONS, ids=lambda mission: mission["slug"])
def test_hard_untransformed_source_and_unsafe_sql_fail(mission):
    result = evaluator.evaluate(mission["slug"], f"SELECT * FROM {mission['table']}",
                                seed="hard-matrix-seed", mission=mission)
    assert result["passed"] is False
    assert result["criteria"]["public_example"] is False
    with pytest.raises(evaluator.EvaluationError):
        evaluator.evaluate(mission["slug"], "SELECT * FROM read_csv('secret.csv')",
                           seed="hard-matrix-seed", mission=mission)


def test_unknown_hard_generator_fails_closed():
    with pytest.raises(ValueError, match="Unknown Hard SQL mission"):
        generate_hard_rows("arena-h999", "seed")


def test_seeded_edge_cases_cover_business_boundaries():
    by_slug = {mission["slug"]: mission for mission in HARD_SQL_MISSIONS}
    rows = generate_hard_rows("arena-h072", "edge")
    changes = rows["customer_changes"]
    assert any(sum(1 for other in changes if other[1] == row[1] and other[3] == row[3]) > 1
               for row in changes)

    rows = generate_hard_rows("arena-h073", "edge")
    events = rows["cdc_events"]
    assert {"insert", "update", "delete"}.issubset({row[3] for row in events})
    assert any(sum(1 for other in events if other[1] == row[1]) >= 3 for row in events)

    rows = generate_hard_rows("arena-h074", "edge")
    assert len(rows["settlements"]) > len(by_slug["arena-h074"]["tables"][1]["rows"])
    assert {"settled", "failed"}.issubset({row[3] for row in rows["settlements"]})

    rows = generate_hard_rows("arena-h085", "edge")
    assert any(row[3] is None for row in rows["customer_region_history"])
    assert any(row[2] == "2026-02-01 00:00:00" for row in rows["order_facts"])

    rows = generate_hard_rows("arena-h086", "edge")
    assert any(row[3] > "2026-10-02 12:00:00" for row in rows["account_transactions"])
    assert any(row[4] < 0 for row in rows["account_transactions"])
