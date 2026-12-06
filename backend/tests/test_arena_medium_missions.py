"""Content and fixture matrix for the SQL-evaluable Medium catalog."""

import json
from pathlib import Path

import pytest

from app.arena.medium_missions import (
    MEDIUM_MISSIONS, UNSUPPORTED_MEDIUM, generate_medium_rows, reference_result,
)
from app.arena.declarative_medium import DECLARATIVE_MISSIONS
from app.arena.query_performance import PERFORMANCE_MISSION
from app.arena.evaluator import evaluate


@pytest.mark.parametrize("mission", MEDIUM_MISSIONS, ids=lambda mission: mission["slug"])
def test_medium_reference_matches_public_and_seeded_fixtures(mission):
    columns, rows = reference_result(mission["tables"], mission["reference_sql"])
    assert columns == mission["expected_columns"]
    assert rows == mission["expected_rows"]
    assert rows, "A public example must exercise the output contract"

    first = generate_medium_rows(mission["slug"], "private-seed-a")
    assert first == generate_medium_rows(mission["slug"], "private-seed-a")
    assert first != generate_medium_rows(mission["slug"], "private-seed-b")
    private_tables = [{**source, "rows": first[source["table"]]} for source in mission["tables"]]
    protected_columns, protected_rows = reference_result(private_tables, mission["reference_sql"])
    assert protected_columns == columns
    assert protected_rows != rows, "Memorizing public output must not solve the protected case"


def test_medium_manifest_coverage_and_unsupported_boundaries():
    manifest_path = Path(__file__).parents[2] / "docs" / "arena" / "ARENA_V3_MISSION_MANIFEST.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    planned = {item["slug"]: item for item in manifest["new_missions"] if item["difficulty"] == "medium"}
    implemented = {mission["slug"]: mission for mission in
                   [*MEDIUM_MISSIONS, *DECLARATIVE_MISSIONS, PERFORMANCE_MISSION]}
    assert len(planned) == 40
    assert len(implemented) == 39
    assert set(implemented) | set(UNSUPPORTED_MEDIUM) == set(planned)
    assert not set(implemented) & set(UNSUPPORTED_MEDIUM)
    for slug, mission in implemented.items():
        assert mission["title"] == planned[slug]["title"]
        assert mission["evaluator_type"] == planned[slug]["evaluator_type"]
        assert mission["generator_version"] == ("medium-v1" if slug in {
            item["slug"] for item in MEDIUM_MISSIONS} else mission["evaluator_type"])
        if mission["evaluator_type"] == "sql-result-v2":
            assert mission["reference_sql"] not in mission["starter_code"]
        assert len(mission["hint_levels"]) == 5
        assert len(mission["tables"]) >= 1
        assert all(source["rows"] for source in mission["tables"])


def test_unknown_medium_generator_fails_closed():
    with pytest.raises(ValueError, match="Unknown medium mission"):
        generate_medium_rows("arena-m999", "seed")


@pytest.mark.parametrize("mission", MEDIUM_MISSIONS, ids=lambda mission: mission["slug"])
def test_medium_reference_grades_through_actual_evaluator(mission):
    result = evaluate(mission["slug"], mission["reference_sql"],
                      seed="medium-integration-v1", mission=mission)
    assert result["passed"] is True, mission["slug"]
    assert result["score"] == 100
    assert result["criteria"]["protected_cases"] is True


def _literal(value):
    if value is None:
        return "NULL"
    if isinstance(value, str):
        return "'" + value.replace("'", "''") + "'"
    return str(value)


@pytest.mark.parametrize("mission", MEDIUM_MISSIONS, ids=lambda mission: mission["slug"])
def test_medium_hardcoded_public_output_fails_protected_fixture(mission):
    values = ",".join("(" + ",".join(_literal(cell) for cell in row) + ")"
                      for row in mission["expected_rows"])
    columns = ",".join(f'"{name}"' for name in mission["expected_columns"])
    sql = (f"SELECT v.* FROM (VALUES {values}) AS v({columns}) "
           f"WHERE EXISTS (SELECT 1 FROM {mission['table']})")
    result = evaluate(mission["slug"], sql, seed="medium-integration-v1", mission=mission)
    assert result["criteria"]["public_example"] is True, mission["slug"]
    assert result["criteria"]["protected_cases"] is False, mission["slug"]
    assert result["passed"] is False


@pytest.mark.parametrize("mission", MEDIUM_MISSIONS, ids=lambda mission: mission["slug"])
def test_medium_untransformed_source_is_incorrect(mission):
    result = evaluate(mission["slug"], f"SELECT * FROM {mission['table']}",
                      seed="medium-integration-v1", mission=mission)
    assert result["passed"] is False, mission["slug"]
    assert result["criteria"]["public_example"] is False, mission["slug"]
