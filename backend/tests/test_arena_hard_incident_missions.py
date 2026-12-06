"""Reference, adversarial, edge, and replay matrix for six Hard incident labs."""

import json

import pytest

from app.arena.declarative_medium import ConfigSubmissionOutcome
from app.arena.hard_incident_missions import (
    EVALUATOR_TYPE, HARD_INCIDENT_MISSIONS, _parse, generate_fixture,
    grade, practice, simulate,
)


MISSIONS = {mission["slug"]: mission for mission in HARD_INCIDENT_MISSIONS}


@pytest.mark.parametrize("slug", sorted(MISSIONS))
def test_reference_public_protected_replay_and_seed_variation(slug):
    mission = MISSIONS[slug]
    answer = json.dumps(mission["reference_config"])
    first = grade(slug, answer, seed="incident-fixed", mission=mission)
    assert first == grade(slug, answer, seed="incident-fixed", mission=mission)
    assert first["passed"] is True and first["score"] == 100
    assert all(first["criteria"].values())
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
    assert "incident-fixed" not in json.dumps(first)
    assert "seed-" not in json.dumps(first)


@pytest.mark.parametrize("slug", sorted(MISSIONS))
def test_starter_invalid_and_hardcoded_answers_fail(slug):
    mission = MISSIONS[slug]
    result = grade(slug, mission["starter_code"], seed="incident-fixed", mission=mission)
    assert result["passed"] is False
    assert result["criteria"]["protected_cases"] is False
    assert practice(mission, mission["starter_code"], tests=True)["passed"] is False
    with pytest.raises(ValueError, match="valid, bounded JSON plan"):
        grade(slug, json.dumps({"rows": mission["expected_rows"], "passed": True, "score": 100}),
              seed="incident-fixed", mission=mission)


@pytest.mark.parametrize("slug,field,wrong", [
    ("arena-h079", "checkpoint_source", "latest"),
    ("arena-h079", "replay_mode", "skip_replay"),
    ("arena-h079", "write_mode", "append"),
    ("arena-h079", "verify_manifest", False),
    ("arena-h079", "publish_after_validation", False),
    ("arena-h081", "recovery_mode", "snapshot_copy"),
    ("arena-h081", "verify_hashes", False),
    ("arena-h081", "quarantine_unrecoverable", False),
    ("arena-h081", "rebuild_downstream", False),
    ("arena-h081", "retain_lineage", False),
    ("arena-h082", "partition_pruning", False),
    ("arena-h082", "materialization", "full"),
    ("arena-h082", "file_compaction", False),
    ("arena-h082", "cold_tier_after_days", 180),
    ("arena-h082", "enforce_budget", False),
    ("arena-h083", "detect_hot_keys", False),
    ("arena-h083", "salt_hot_keys", False),
    ("arena-h083", "salt_buckets", 1),
    ("arena-h083", "preserve_join_keys", False),
    ("arena-h083", "rebalance_small_keys", False),
    ("arena-h092", "inventory_source", "catalog"),
    ("arena-h092", "recovery_mode", "ignore_missing"),
    ("arena-h092", "checksum_validation", False),
    ("arena-h092", "deduplicate_rows", False),
    ("arena-h092", "atomic_publish", False),
    ("arena-h093", "threshold_policy", "baseline"),
    ("arena-h093", "root_cause_action", "recompute_metric"),
    ("arena-h093", "backfill_window", "latest_only"),
    ("arena-h093", "verify_downstream", False),
    ("arena-h093", "incident_audit", False),
])
def test_each_policy_field_changes_simulation_and_fails_grading(slug, field, wrong):
    mission = MISSIONS[slug]
    answer = {**mission["reference_config"], field: wrong}
    result = grade(slug, json.dumps(answer), seed="incident-fixed", mission=mission)
    assert result["passed"] is False, (slug, field)
    assert result["criteria"]["protected_cases"] is False
    assert field in result["feedback"]
    assert "incident-fixed" not in result["feedback"]
    reference = _parse(slug, json.dumps(mission["reference_config"]))
    changed = _parse(slug, json.dumps(answer))
    assert simulate(slug, changed, mission["tables"][0]["rows"]) != simulate(
        slug, reference, mission["tables"][0]["rows"]), (slug, field)


@pytest.mark.parametrize("slug", sorted(MISSIONS))
def test_strict_schema_version_and_size_fail_closed(slug):
    mission = MISSIONS[slug]
    answer = mission["reference_config"]
    first_key = next(iter(answer))
    duplicate = json.dumps(answer)[:-1] + f',"{first_key}":{json.dumps(answer[first_key])}' + "}"
    for invalid in (
        json.dumps({**answer, "client_score": 100}),
        json.dumps(list(answer.values())), duplicate, "{" * 20_001,
        json.dumps({**answer, first_key: None}),
    ):
        with pytest.raises(ValueError, match="valid, bounded JSON plan"):
            grade(slug, invalid, seed="incident-fixed", mission=mission)
    with pytest.raises(ValueError, match="contract is unavailable"):
        grade(slug, json.dumps(answer), seed="incident-fixed",
              mission={**mission, "generator_version": "unknown"})


def test_unknown_slug_and_fixture_bound_fail_closed():
    with pytest.raises(ValueError, match="fixture generator is unavailable"):
        generate_fixture("arena-h999", "seed")
    with pytest.raises(ValueError, match="evaluator is unavailable"):
        _parse("arena-h999", "{}")
    mission = MISSIONS["arena-h079"]
    with pytest.raises(ValueError, match="bounded case limit"):
        simulate(mission["slug"], _parse(mission["slug"], json.dumps(mission["reference_config"])),
                 mission["tables"][0]["rows"] * 10)


def test_disaster_recovery_replays_crash_and_rejects_bad_manifest():
    rows = {row[0]: row for row in MISSIONS["arena-h079"]["expected_rows"]}
    assert rows["o1"] == ["o1", 2, 125, "validated"]
    assert rows["o5"] == ["o5", 1, 55, "validated"]
    assert "o3" not in rows


def test_corruption_rebuilds_downstream_and_quarantines_invalid_raw():
    rows = {row[0]: row for row in MISSIONS["arena-h081"]["expected_rows"]}
    assert rows["b1"] == ["b1", "recovered", 100, 100, "raw:b1"]
    assert rows["b3"] == ["b3", "quarantined", None, None, "raw:b3"]


def test_cost_plan_meets_each_measured_budget():
    mission = MISSIONS["arena-h082"]
    budgets = {row[0]: row[6] for row in mission["rows"]}
    assert all(row[3] <= budgets[row[0]] and row[4] == "budget_met"
               for row in mission["expected_rows"])
    reference = _parse(mission["slug"], json.dumps(mission["reference_config"]))
    for seed in ("alpha", "beta", "gamma"):
        fixture = generate_fixture(mission["slug"], seed)
        budgets = {row[0]: row[6] for row in fixture}
        _, rows = simulate(mission["slug"], reference, fixture)
        assert all(row[3] <= budgets[row[0]] and row[4] == "budget_met" for row in rows)


def test_skew_salting_preserves_join_cardinality():
    mission = MISSIONS["arena-h083"]
    rows = {row[0]: row for row in mission["expected_rows"]}
    assert rows["promo-hot"][1:4] == [True, 8, 200]
    assert rows["promo-hot"][4] == 1200
    assert all(row[1] is False and row[2] == 1 for key, row in rows.items() if key != "promo-hot")


def test_partition_recovery_reaches_manifest_count_and_publishes_atomically():
    mission = MISSIONS["arena-h092"]
    assert all(row[1] == row[2] and row[3] is True and row[4] == "published"
               for row in mission["expected_rows"])
    for seed in ("alpha", "beta"):
        reference = _parse(mission["slug"], json.dumps(mission["reference_config"]))
        _, rows = simulate(mission["slug"], reference, generate_fixture(mission["slug"], seed))
        assert all(row[1] == row[2] and row[3] is True for row in rows)


def test_quality_remediates_old_and_new_batches_with_audit():
    rows = {row[0]: row for row in MISSIONS["arena-h093"]["expected_rows"]}
    assert rows["old-batch"][2:] == ["remediated", 86, 86, "QUALITY_REMEDIATED"]
    assert rows["new-batch"][2:] == ["remediated", 89, 89, "QUALITY_REMEDIATED"]
    assert rows["healthy"][2] == "healthy"
