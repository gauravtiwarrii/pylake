"""Unpublished Hard SQL candidate grading and fixture matrix."""

from types import SimpleNamespace

import pytest

from app.arena import evaluator
from app.arena.hard_sql_missions import (
    GENERATOR_VERSION, HARD_SQL_MISSIONS, generate_hard_rows,
)
from app.arena.medium_missions import reference_result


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
    assert "duplicate submissions" in mission["xp_policy"]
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


@pytest.mark.parametrize("mission", HARD_SQL_MISSIONS, ids=lambda mission: mission["slug"])
def test_hard_near_correct_boundary_violation_fails(mission):
    source, mistake = {
        "arena-h072": ("FROM ranked WHERE rn=1", "FROM ranked"),
        "arena-h073": ("AND operation<>'delete'", ""),
        "arena-h074": ("WHERE state='settled'", "WHERE state IN ('settled','failed')"),
        "arena-h085": ("f.event_at<h.valid_to", "f.event_at<=h.valid_to"),
        "arena-h086": ("AND t.available_at<=s.as_of_at", ""),
        "arena-h090": ("WHERE schema_fingerprint<>expected_schema", "WHERE 1=0"),
        "arena-h097": ("AND f.available_at<=l.as_of_at", ""),
        "arena-h094": ("r.status='success' AND o.state='committed'", "o.state='committed'"),
        "arena-h084": ("WHERE state='cleared' GROUP BY legacy_customer_id",
                       "GROUP BY legacy_customer_id"),
        "arena-h088": ("WHERE c.consent AND t.public_token IS NOT NULL",
                       "WHERE t.public_token IS NOT NULL"),
        "arena-h089": ("WHEN r.legal_hold THEN 'retain'", "WHEN r.legal_hold THEN 'delete'"),
    }[mission["slug"]]
    assert source in mission["reference_sql"]
    incorrect = mission["reference_sql"].replace(source, mistake, 1)
    result = evaluator.evaluate(mission["slug"], incorrect,
                                seed="hard-matrix-seed", mission=mission)
    assert result["passed"] is False


def test_unknown_hard_generator_fails_closed():
    with pytest.raises(ValueError, match="Unknown Hard SQL mission"):
        generate_hard_rows("arena-h999", "seed")


def test_hard_candidate_production_execution_stays_disabled(monkeypatch):
    monkeypatch.setattr(evaluator, "get_settings", lambda: SimpleNamespace(app_env="production"))
    mission = HARD_SQL_MISSIONS[0]
    with pytest.raises(evaluator.ExecutionUnavailable, match="disabled"):
        evaluator.evaluate(mission["slug"], mission["reference_sql"], mission=mission)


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

    rows = generate_hard_rows("arena-h090", "edge")
    assert len(rows["source_snapshots"]) == len(rows["source_contracts"])
    assert any(row[3] == "schema-new" for row in rows["source_snapshots"])

    rows = generate_hard_rows("arena-h097", "edge")
    labels = rows["training_labels"]
    assert any(sum(1 for other in labels if other[1] == row[1]) > 1 for row in labels)
    assert any(row[3] > "2026-10-02 12:00:00" for row in rows["feature_updates"])

    rows = generate_hard_rows("arena-h094", "edge")
    assert any(row[2] == "failed" for row in rows["job_runs"])
    assert any(row[2] == "staged" for row in rows["run_outputs"])
    assert len(rows["run_inputs"]) > len(by_slug["arena-h094"]["tables"][1]["rows"])

    rows = generate_hard_rows("arena-h084", "edge")
    customers = rows["legacy_customers"]
    assert any(sum(1 for other in customers if other[1] == row[1]) > 1 for row in customers)
    assert any(row[3] == "pending" for row in rows["legacy_payments"])
    assert len(rows["customer_crosswalk"]) < len(customers)

    rows = generate_hard_rows("arena-h088", "edge")
    assert any(row[4] is False for row in rows["customer_records"])
    assert any(row[1].startswith(" Seed") for row in rows["customer_records"])
    assert len(rows["surrogate_tokens"]) < len(rows["customer_records"])

    rows = generate_hard_rows("arena-h089", "edge")
    assert any(row[3] is True for row in rows["stored_records"])
    assert any(row[2] == "2026-10-03 12:00:00" for row in rows["deletion_requests"])
    assert any(row[2] > "2026-10-03 12:00:00" for row in rows["deletion_requests"])


def test_privacy_output_and_retention_audit_contract():
    by_slug = {mission["slug"]: mission for mission in HARD_SQL_MISSIONS}
    privacy = by_slug["arena-h088"]
    assert privacy["expected_columns"] == [
        "public_token", "masked_email", "masked_phone", "region",
    ]
    for token, email, phone, _ in privacy["expected_rows"]:
        assert token.startswith("tok-")
        assert email is None or email.startswith("***@")
        assert phone is None or phone.startswith("***-***-")
    retention = by_slug["arena-h089"]
    for _, disposition, reason, request_id in retention["expected_rows"]:
        assert disposition in {"retain", "delete"}
        assert reason in {"legal_hold", "request", "expired", "active"}
        assert (request_id is not None) == (reason == "request" and disposition == "delete")
