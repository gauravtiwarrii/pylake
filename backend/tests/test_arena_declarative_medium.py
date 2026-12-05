"""Mission-level grading matrix for bounded configuration challenges."""

import json

import pytest

from app.arena.catalog import public_mission
from app.arena.declarative_medium import (
    DECLARATIVE_MISSIONS, ConfigPracticeOutcome, ConfigSubmissionOutcome,
    generate_fixture, grade, practice,
)


MISSIONS = {mission["slug"]: mission for mission in DECLARATIVE_MISSIONS}


@pytest.mark.parametrize("slug", sorted(MISSIONS))
def test_reference_public_protected_and_replay(slug):
    mission = MISSIONS[slug]
    answer = json.dumps(mission["reference_config"])
    first = grade(slug, answer, seed="fixed-seed", mission=mission)
    second = grade(slug, answer, seed="fixed-seed", mission=mission)
    assert first == second
    assert first["passed"] and first["score"] == 100
    assert ConfigSubmissionOutcome.model_validate({**first, "runtime_ms": 0, "xp_awarded": 0})
    public = practice(mission, answer, tests=True)
    assert ConfigPracticeOutcome.model_validate(public)
    assert public["passed"] and public["score"] is None and public["xp_awarded"] == 0
    run = practice(mission, answer)
    assert run["passed"] is None and run["criteria"] == {}
    assert generate_fixture(slug, "a") == generate_fixture(slug, "a")
    assert generate_fixture(slug, "a") != generate_fixture(slug, "b")
    assert "hidden-" not in json.dumps(first)


@pytest.mark.parametrize("slug", sorted(MISSIONS))
def test_starter_and_hardcoded_answer_fail(slug):
    mission = MISSIONS[slug]
    wrong = grade(slug, mission["starter_code"], seed="fixed-seed", mission=mission)
    assert not wrong["passed"]
    assert not wrong["criteria"]["protected_cases"]
    with pytest.raises(ValueError, match="valid, bounded JSON"):
        grade(slug, json.dumps({"score": 100, "passed": True, "rows": mission["rows"]}),
              seed="fixed-seed", mission=mission)


@pytest.mark.parametrize("slug,field,value", [
    ("arena-m045", "fact_grain", "order"),
    ("arena-m045", "customer_dimension_key", "customer_name"),
    ("arena-m045", "product_dimension_key", "product_name"),
    ("arena-m045", "dimension_mode", "append"),
    ("arena-m045", "measures", ["quantity"]),
    ("arena-m045", "unknown_member", "map_to_unknown"),
    ("arena-m058", "max_attempts", 2),
    ("arena-m058", "retry_on", ["transient", "auth"]),
    ("arena-m058", "initial_delay_seconds", 5),
    ("arena-m058", "backoff", "constant"),
    ("arena-m059", "partition_by", "customer_id"),
    ("arena-m059", "grain", "day"),
    ("arena-m059", "cluster_by", None),
    ("arena-m059", "target_file_mb", 32),
    ("arena-m061", "write_mode", "overwrite"),
    ("arena-m061", "preserve_raw", False),
    ("arena-m061", "capture_source_uri", False),
    ("arena-m061", "capture_ingested_at", False),
    ("arena-m061", "invalid_payload", "drop"),
    ("arena-m065", "write_mode", "append"),
    ("arena-m065", "key_field", "source_version"),
    ("arena-m065", "checkpoint_after_commit", False),
    ("arena-m065", "replay_on_restart", False),
    ("arena-m066", "timezone", "UTC"),
    ("arena-m066", "local_hour", 7),
    ("arena-m066", "local_minute", 15),
    ("arena-m066", "weekdays", [0, 1, 2, 3]),
    ("arena-m066", "catchup", True),
    ("arena-m066", "max_concurrent_runs", 2),
])
def test_each_contract_field_is_evaluated(slug, field, value):
    mission = MISSIONS[slug]
    config = {**mission["reference_config"], field: value}
    result = grade(slug, json.dumps(config), seed="fixed-seed", mission=mission)
    assert not result["passed"], (slug, field)


@pytest.mark.parametrize("slug", sorted(MISSIONS))
def test_invalid_types_unknown_fields_and_wrong_mission_fail_closed(slug):
    mission = MISSIONS[slug]
    answer = mission["reference_config"]
    with pytest.raises(ValueError, match="valid, bounded JSON"):
        grade(slug, json.dumps({**answer, "client_score": 100}), seed="fixed", mission=mission)
    with pytest.raises(ValueError, match="valid, bounded JSON"):
        grade(slug, json.dumps(list(answer.values())), seed="fixed", mission=mission)
    first_key = next(iter(answer))
    first_value = json.dumps(answer[first_key])
    duplicate = json.dumps(answer)[:-1] + f', "{first_key}": {first_value}' + "}"
    with pytest.raises(ValueError, match="valid, bounded JSON"):
        grade(slug, duplicate, seed="fixed", mission=mission)
    with pytest.raises(ValueError, match="valid, bounded JSON"):
        grade(slug, "{" * 20_001, seed="fixed", mission=mission)
    with pytest.raises(ValueError, match="contract is unavailable"):
        grade(slug, json.dumps(answer), seed="fixed", mission={**mission, "generator_version": "unknown"})


def test_retry_attempt_and_backoff_boundary():
    mission = MISSIONS["arena-m058"]
    result = practice(mission, json.dumps(mission["reference_config"]))
    assert ["orders-01", "succeeded", 3, 30] in result["rows"]
    assert ["orders-02", "failed", 1, 0] in result["rows"]
    assert ["orders-03", "failed", 3, 30] in result["rows"]


def test_bronze_preserves_duplicate_ids_and_malformed_bytes():
    mission = MISSIONS["arena-m061"]
    rows = practice(mission, json.dumps(mission["reference_config"]))["rows"]
    assert len([row for row in rows if row[0] == "evt-1"]) == 2
    assert ["evt-2", "{invalid", "s3://landing/b.jsonl", "2027-04-01T08:02:00Z", "quarantine"] in rows


def test_idempotent_batch_replay_keeps_latest_event_once():
    mission = MISSIONS["arena-m065"]
    rows = practice(mission, json.dumps(mission["reference_config"]))["rows"]
    assert rows == [["event-1", 2, 125], ["event-2", 1, 200]]
    assert len({row[0] for row in rows}) == len(rows)


def test_schedule_changes_utc_offset_at_dst_boundary():
    mission = MISSIONS["arena-m066"]
    rows = practice(mission, json.dumps(mission["reference_config"]))["rows"]
    assert ["spring", 1, "2027-03-15T10:30:00Z"] in rows
    assert ["fall", 1, "2027-11-08T11:30:00Z"] in rows


def test_star_schema_has_line_grain_distinct_dimensions_and_quarantine():
    mission = MISSIONS["arena-m045"]
    rows = practice(mission, json.dumps(mission["reference_config"]))["rows"]
    assert len([row for row in rows if row[0] == "fact_sales"]) == 3
    assert len([row for row in rows if row[0] == "dim_customer"]) == 2
    assert len([row for row in rows if row[0] == "dim_product"]) == 2
    assert not any(row[1] == "l-4" for row in rows)
    fact = next(row for row in rows if row[:2] == ["fact_sales", "l-1"])
    assert json.loads(fact[2]) == {"order_id": "o-1", "customer_key": "c-1",
                                   "product_key": "p-1", "quantity": 2, "gross_amount": 80}


@pytest.mark.parametrize("slug", ["arena-m045", "arena-m061", "arena-m065"])
def test_public_serialization_and_submission_hide_reference_and_protected_cases(slug):
    mission = MISSIONS[slug]
    public = public_mission(mission)
    assert "reference_config" not in public
    assert "generator_version" not in public
    assert "feedback_guidance" not in public
    assert "expected_rows" not in public
    result = grade(slug, json.dumps(mission["reference_config"]), seed="private-seed", mission=mission)
    assert "hidden-" not in json.dumps(result)
    assert "private-seed" not in json.dumps(result)
