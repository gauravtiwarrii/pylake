"""Content and fixture matrix for the thirty Arena V3 Easy missions."""

import json
from pathlib import Path

import pytest

from app.arena.easy_missions import EASY_MISSIONS, _reference_result, generate_easy_rows
from app.arena.evaluator import _execute, evaluate


def _literal(value):
    if value is None:
        return "NULL"
    if value is True:
        return "TRUE"
    if value is False:
        return "FALSE"
    if isinstance(value, str):
        return "'" + value.replace("'", "''") + "'"
    return repr(value)


def _public_answer_query(mission):
    rows = ", ".join("(" + ", ".join(_literal(value) for value in row) + ")" for row in mission["expected_rows"])
    aliases = ", ".join('"' + name + '"' for name in mission["expected_columns"])
    return f"SELECT * FROM (VALUES {rows}) AS hard({aliases}) WHERE EXISTS (SELECT 1 FROM {mission['table']})"


@pytest.mark.parametrize("mission", EASY_MISSIONS, ids=lambda mission: mission["slug"])
def test_easy_mission_reference_and_protected_fixture_matrix(mission):
    slug = mission["slug"]
    assert mission["evaluator_type"] == "sql-result-v2"
    assert mission["generator_version"] == "easy-v1"
    assert len(mission["hint_levels"]) == 5
    assert mission["business_context"] and mission["problem_statement"]
    assert mission["starter_code"] and mission["acceptance_criteria"]
    assert set(mission["feedback_guidance"]) == {"public_example", "protected_cases", "output_contract"}

    public = _execute(mission, mission["rows"], mission["reference_sql"])
    assert public == (mission["expected_columns"], mission["expected_rows"])
    # Wrong projections fail the output contract, including single-row reports.
    wrong = _execute(mission, mission["rows"], f'SELECT * FROM {mission["table"]}')
    assert wrong != public

    first = generate_easy_rows(slug, "case-one")
    assert first == generate_easy_rows(slug, "case-one")
    assert first != generate_easy_rows(slug, "case-two")
    assert first != mission["rows"]
    private = _execute(mission, first, mission["reference_sql"])
    assert private == _reference_result(mission["columns"], mission["table"], first, mission["reference_sql"])
    # A public-result literal cannot grade correctly against this case.
    assert private != public


def test_easy_catalog_matches_all_manifest_slots():
    manifest = json.loads((Path(__file__).resolve().parents[2] / "docs" / "arena" / "ARENA_V3_MISSION_MANIFEST.json").read_text())
    planned = [item for item in manifest["new_missions"] if item["difficulty"] == "easy"]
    assert len(planned) == len(EASY_MISSIONS) == 30
    assert [(item["slug"], item["title"]) for item in planned] == [
        (mission["slug"], mission["title"]) for mission in EASY_MISSIONS
    ]


@pytest.mark.parametrize("mission", EASY_MISSIONS, ids=lambda mission: mission["slug"])
def test_easy_grading_accepts_reference_and_rejects_public_answer(mission):
    correct = evaluate(mission["slug"], mission["reference_sql"], mission=mission, seed="matrix-seed")
    assert correct["passed"] is True, (mission["slug"], correct)
    assert correct["score"] == 100

    hardcoded = evaluate(mission["slug"], _public_answer_query(mission), mission=mission, seed="matrix-seed")
    assert hardcoded["criteria"]["public_example"] is True, (mission["slug"], hardcoded)
    assert hardcoded["criteria"]["protected_cases"] is False, (mission["slug"], hardcoded)
    assert hardcoded["passed"] is False
