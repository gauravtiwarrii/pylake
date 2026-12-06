"""Candidate grading matrix for bounded Hard capstone missions."""

import json

import pytest

from app.arena.declarative_medium import ConfigSubmissionOutcome
from app.arena.hard_capstone_missions import (
    EVALUATOR_TYPE, HARD_CAPSTONE_MISSIONS, _parse, generate_fixture,
    grade, practice, simulate,
)


MISSIONS = {mission["slug"]: mission for mission in HARD_CAPSTONE_MISSIONS}


@pytest.mark.parametrize("slug", sorted(MISSIONS))
def test_reference_public_protected_and_reproducibility(slug):
    mission = MISSIONS[slug]
    answer = json.dumps(mission["reference_config"])
    first = grade(slug, answer, seed="capstone-fixed-seed", mission=mission)
    assert first == grade(slug, answer, seed="capstone-fixed-seed", mission=mission)
    assert first["passed"] and first["score"] == 100
    assert first["criteria"] == {
        "public_example": True, "protected_cases": True,
        "output_contract": True, "safe_execution": True,
    }
    ConfigSubmissionOutcome.model_validate({**first, "runtime_ms": 0, "xp_awarded": 0})
    assert practice(mission, answer, tests=True)["passed"] is True
    assert practice(mission, answer)["passed"] is None
    assert mission["generator_version"] == EVALUATOR_TYPE
    assert mission["evaluator_type"] == EVALUATOR_TYPE
    assert json.loads(mission["starter_code"]) != mission["reference_config"]
    assert len(mission["hint_levels"]) == 5
    assert mission["xp_reward"] == 320 and "duplicate submissions" in mission["xp_policy"]
    assert mission["expected_rows"]
    assert generate_fixture(slug, "alpha") == generate_fixture(slug, "alpha")
    assert generate_fixture(slug, "alpha") != generate_fixture(slug, "beta")
    reference = _parse(slug, answer)
    assert simulate(slug, reference, generate_fixture(slug, "alpha")) != simulate(
        slug, reference, generate_fixture(slug, "beta"))
    assert "capstone-fixed-seed" not in json.dumps(first)
    assert "seed-" not in json.dumps(first)


@pytest.mark.parametrize("slug", sorted(MISSIONS))
def test_starter_wrong_and_hardcoded_answers_fail(slug):
    mission = MISSIONS[slug]
    result = grade(slug, mission["starter_code"], seed="fixed", mission=mission)
    assert result["passed"] is False
    assert result["criteria"]["protected_cases"] is False
    assert practice(mission, mission["starter_code"], tests=True)["passed"] is False
    with pytest.raises(ValueError, match="valid, bounded JSON plan"):
        grade(slug, json.dumps({"rows": mission["expected_rows"], "score": 100}),
              seed="fixed", mission=mission)


@pytest.mark.parametrize("slug,field,wrong", [
    ("arena-h071", "bronze_mode", "overwrite"),
    ("arena-h071", "silver_key", "order_id"),
    ("arena-h071", "invalid_action", "drop"),
    ("arena-h071", "gold_grain", "customer"),
    ("arena-h071", "reconcile_payments", False),
    ("arena-h071", "preserve_lineage", False),
    ("arena-h075", "time_basis", "arrival_time"),
    ("arena-h075", "lookback_minutes", 60),
    ("arena-h075", "point_in_time", False),
    ("arena-h075", "exclude_current", False),
    ("arena-h075", "deduplicate_ids", False),
    ("arena-h075", "late_action", "drop"),
    ("arena-h095", "scaling", "fixed"),
    ("arena-h095", "workers", 1),
    ("arena-h095", "scheduling", "fifo"),
    ("arena-h095", "storage", "raw"),
    ("arena-h095", "retry_transient", False),
    ("arena-h095", "enforce_budget", False),
    ("arena-h096", "partition_key", "customer_id"),
    ("arena-h096", "workers", 1),
    ("arena-h096", "backpressure", "drop"),
    ("arena-h096", "deduplicate_ids", False),
    ("arena-h096", "checkpoint_order", "before_commit"),
    ("arena-h096", "replay_overflow", False),
    ("arena-h098", "fact_grain", "journal"),
    ("arena-h098", "account_history", "overwrite"),
    ("arena-h098", "revision_policy", "first"),
    ("arena-h098", "date_basis", "loaded"),
    ("arena-h098", "reconcile_journals", False),
    ("arena-h098", "preserve_lineage", False),
    ("arena-h099", "restart", "skip"),
    ("arena-h099", "checkpoint_order", "before_commit"),
    ("arena-h099", "idempotent_output", False),
    ("arena-h099", "fence_stale_worker", False),
    ("arena-h099", "audit_recovery", False),
    ("arena-h099", "cleanup_orphans", False),
    ("arena-h100", "invalid_action", "drop"),
    ("arena-h100", "deduplicate_ids", False),
    ("arena-h100", "tenant_source", "client_parameter"),
    ("arena-h100", "mask_pii", False),
    ("arena-h100", "checkpoint_order", "before_commit"),
    ("arena-h100", "workers", 1),
    ("arena-h100", "alert_failures", False),
    ("arena-h100", "preserve_lineage", False),
])
def test_each_policy_field_affects_grading_and_feedback(slug, field, wrong):
    mission = MISSIONS[slug]
    plan = {**mission["reference_config"], field: wrong}
    result = grade(slug, json.dumps(plan), seed="fixed", mission=mission)
    assert result["passed"] is False, (slug, field)
    assert result["criteria"]["protected_cases"] is False
    assert field in result["feedback"]
    assert "fixed" not in result["feedback"]
    changed = _parse(slug, json.dumps(plan))
    reference = _parse(slug, json.dumps(mission["reference_config"]))
    assert simulate(slug, changed, mission["rows"]) != simulate(slug, reference, mission["rows"]), (slug, field)


@pytest.mark.parametrize("slug", sorted(MISSIONS))
def test_strict_input_version_and_size_fail_closed(slug):
    mission = MISSIONS[slug]
    answer = mission["reference_config"]
    key = next(iter(answer))
    duplicate = json.dumps(answer)[:-1] + f',"{key}":{json.dumps(answer[key])}' + "}"
    for invalid in (json.dumps({**answer, "client_score": 100}),
                    json.dumps(list(answer.values())), duplicate, "{" * 20_001):
        with pytest.raises(ValueError, match="valid, bounded JSON plan"):
            grade(slug, invalid, seed="fixed", mission=mission)
    with pytest.raises(ValueError, match="contract is unavailable"):
        grade(slug, json.dumps(answer), seed="fixed",
              mission={**mission, "generator_version": "unknown"})


def test_unknown_slug_fails_closed():
    with pytest.raises(ValueError, match="fixture generator is unavailable"):
        generate_fixture("arena-h999", "fixed")
    with pytest.raises(ValueError, match="evaluator is unavailable"):
        _parse("arena-h999", "{}")


def test_retail_correction_and_reconciliation():
    rows = {row[0]: row for row in MISSIONS["arena-h071"]["expected_rows"]}
    assert rows["o1"][1:4] == [120, 120, True]
    assert rows["o2"][1:4] == [80, 80, True]
    assert rows["o1"][5:] == [1, 6]


def test_fraud_features_exclude_future_and_current():
    rows = {row[0]: row for row in MISSIONS["arena-h075"]["expected_rows"]}
    assert rows["t1"] == ["t1", 0, 0, 0]
    assert rows["t2"] == ["t2", 2, 50, 0]
    assert rows["t5"][1] == 1  # t1 and t3 are beyond the 30-minute window.


def test_capacity_budget_and_priority():
    rows = MISSIONS["arena-h095"]["expected_rows"]
    assert [row[0] for row in rows] == ["rebuild-gold", "audit-finance", "replay-raw", "defer-backfill"]
    assert all(row[4] for row in rows[:3])
    assert rows[-1][1] == "budget_blocked"


def test_peak_traffic_queues_without_duplicate_revenue():
    rows = MISSIONS["arena-h096"]["expected_rows"]
    assert rows[0][2] > 0
    assert rows[-1][2] == 0
    assert rows[-1][3] == 280
    assert all(row[4] == 0 for row in rows)


def test_finance_latest_revision_balances_and_preserves_history():
    rows = {row[0]: row for row in MISSIONS["arena-h098"]["expected_rows"]}
    assert rows["j1"][1:4] == [120, 120, True]
    assert rows["j1"][4] == 3
    assert rows["j1"][5] == "2026-11-01"


def test_sre_replay_fencing_audit_and_cleanup():
    rows = {row[0]: row for row in MISSIONS["arena-h099"]["expected_rows"]}
    assert rows["job-a"] == ["job-a", 150, 2, 1, 0]
    assert rows["job-c"] == ["job-c", 40, 1, 1, 0]


def test_ultimate_tenant_denial_and_quarantine():
    rows = MISSIONS["arena-h100"]["expected_rows"]
    assert rows[0][1:6] == [1, 50, 1, 1, 2]
    assert rows[0][-1] == "masked"


def test_seeded_fixtures_preserve_financial_and_operational_invariants():
    for seed in ("alpha", "beta", "edge-2026"):
        for slug in ("arena-h071", "arena-h098"):
            mission = MISSIONS[slug]
            plan = _parse(slug, json.dumps(mission["reference_config"]))
            _, rows = simulate(slug, plan, generate_fixture(slug, seed))
            assert all(row[3] is True for row in rows), (slug, seed)
        capacity = MISSIONS["arena-h095"]
        plan = _parse(capacity["slug"], json.dumps(capacity["reference_config"]))
        _, rows = simulate(capacity["slug"], plan, generate_fixture(capacity["slug"], seed))
        assert all(row[3] <= 160 for row in rows)
        traffic = MISSIONS["arena-h096"]
        plan = _parse(traffic["slug"], json.dumps(traffic["reference_config"]))
        _, rows = simulate(traffic["slug"], plan, generate_fixture(traffic["slug"], seed))
        assert rows[-1][2] == 0 and all(row[4] == 0 for row in rows)
