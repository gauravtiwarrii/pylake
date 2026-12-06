"""Matrix for development-published bounded Hard pipeline simulations."""

import json
from uuid import uuid4

import pytest

from app.arena import evaluator
from app.arena.catalog import MISSIONS as CATALOG_MISSIONS, public_mission
from app.arena.declarative_medium import ConfigSubmissionOutcome
from app.arena.hard_pipeline import (
    EVALUATOR_TYPE, HARD_PIPELINE_MISSIONS, _parse, generate_fixture,
    grade, practice, simulate,
)


MISSIONS = {mission["slug"]: mission for mission in HARD_PIPELINE_MISSIONS}

pytest_plugins = ("test_arena_integrity",)


@pytest.mark.parametrize("slug", sorted(MISSIONS))
def test_reference_public_protected_replay_and_seed_variation(slug):
    mission = MISSIONS[slug]
    answer = json.dumps(mission["reference_config"])
    first = grade(slug, answer, seed="hard-fixed-seed", mission=mission)
    second = grade(slug, answer, seed="hard-fixed-seed", mission=mission)
    assert first == second
    assert first["passed"] is True and first["score"] == 100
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
    assert "hard-fixed-seed" not in json.dumps(first)
    assert "seed-" not in json.dumps(first)


@pytest.mark.parametrize("slug", sorted(MISSIONS))
def test_starter_invalid_and_hardcoded_answers_fail(slug):
    mission = MISSIONS[slug]
    result = grade(slug, mission["starter_code"], seed="hard-fixed-seed", mission=mission)
    assert result["passed"] is False
    assert result["criteria"]["protected_cases"] is False
    assert practice(mission, mission["starter_code"], tests=True)["passed"] is False
    with pytest.raises(ValueError, match="valid, bounded JSON plan"):
        grade(slug, json.dumps({"rows": mission["expected_rows"], "passed": True, "score": 100}),
              seed="hard-fixed-seed", mission=mission)


@pytest.mark.parametrize("slug,field,wrong", [
    ("arena-h076", "idempotency_key", "version"),
    ("arena-h076", "write_mode", "append"),
    ("arena-h076", "checkpoint_order", "before_commit"),
    ("arena-h076", "restart_mode", "skip_uncommitted"),
    ("arena-h076", "duplicate_delivery", "reapply"),
    ("arena-h077", "time_basis", "arrival_time"),
    ("arena-h077", "window_minutes", 15),
    ("arena-h077", "slide_minutes", 10),
    ("arena-h077", "deduplicate_event_ids", False),
    ("arena-h077", "late_event_action", "drop"),
    ("arena-h078", "watermark_delay_minutes", 30),
    ("arena-h078", "late_action", "drop"),
    ("arena-h078", "deduplicate_event_ids", False),
    ("arena-h078", "emit_corrections", False),
    ("arena-h080", "field_mapping", "legacy_only"),
    ("arena-h080", "unknown_schema_action", "accept"),
    ("arena-h080", "missing_amount_action", "zero_fill"),
    ("arena-h080", "currency_policy", "accept_any"),
    ("arena-h080", "preserve_raw_lineage", False),
    ("arena-h080", "audit_quarantine", False),
    ("arena-h087", "tenant_source", "query_parameter"),
    ("arena-h087", "scope_mode", "all_rows"),
    ("arena-h087", "unscoped_action", "allow"),
    ("arena-h087", "mask_sensitive", False),
    ("arena-h087", "audit_denials", False),
    ("arena-h091", "repair_feedback_edges", False),
    ("arena-h091", "scheduler", "source_order"),
    ("arena-h091", "require_all_tasks", False),
])
def test_each_declared_policy_field_affects_grading(slug, field, wrong):
    mission = MISSIONS[slug]
    config = {**mission["reference_config"], field: wrong}
    result = grade(slug, json.dumps(config), seed="hard-fixed-seed", mission=mission)
    assert result["passed"] is False, (slug, field)
    assert field in result["feedback"]
    assert "hard-fixed-seed" not in result["feedback"]


@pytest.mark.parametrize("slug", sorted(MISSIONS))
def test_strict_schema_version_and_size_fail_closed(slug):
    mission = MISSIONS[slug]
    answer = mission["reference_config"]
    first_key = next(iter(answer))
    duplicate = json.dumps(answer)[:-1] + f',"{first_key}":{json.dumps(answer[first_key])}' + "}"
    for invalid in (
        json.dumps({**answer, "client_score": 100}),
        json.dumps(list(answer.values())), duplicate, "{" * 20_001,
    ):
        with pytest.raises(ValueError, match="valid, bounded JSON plan"):
            grade(slug, invalid, seed="hard-fixed-seed", mission=mission)
    with pytest.raises(ValueError, match="contract is unavailable"):
        grade(slug, json.dumps(answer), seed="hard-fixed-seed",
              mission={**mission, "generator_version": "unknown"})


def test_unknown_hard_pipeline_slug_fails_closed():
    with pytest.raises(ValueError, match="fixture generator is unavailable"):
        generate_fixture("arena-h999", "seed")
    with pytest.raises(ValueError, match="evaluator is unavailable"):
        _parse("arena-h999", "{}")


def test_exactly_once_recovery_and_replay_edge():
    mission = MISSIONS["arena-h076"]
    assert mission["expected_rows"] == [["e1", 2, 120], ["e2", 1, 50]]
    rows = generate_fixture(mission["slug"], "edge")
    assert any(row[4] is True for row in rows)
    assert len({row[0] for row in rows}) < len(rows)


def test_streaming_windows_dedup_and_late_correction_edge():
    mission = MISSIONS["arena-h077"]
    rows = mission["expected_rows"]
    assert any(row[0].startswith("2026-10-01T09:05") and row[1] == 2 for row in rows)
    assert any(row[0].startswith("2026-10-01T09:20") for row in rows)
    fixture = generate_fixture(mission["slug"], "edge")
    assert len({row[0] for row in fixture}) < len(fixture)
    assert any(row[2] > row[1] for row in fixture)


def test_watermark_recovery_counts_late_event_once():
    mission = MISSIONS["arena-h078"]
    assert ["2026-10-01T09:00:00+00:00", 2, 25, 1] in mission["expected_rows"]
    assert all(row[1] >= row[3] for row in mission["expected_rows"])


def test_deadlock_repairs_feedback_without_dropping_required_edges():
    mission = MISSIONS["arena-h091"]
    rows = mission["expected_rows"]
    assert len(rows) == 5
    assert all(row[2] == "completed" for row in rows)
    positions = {row[0]: row[1] for row in rows}
    assert positions["extract"] < positions["transform"] < positions["gold"]
    assert positions["load"] < positions["audit"] < positions["gold"]


def test_schema_change_recovers_renamed_field_and_quarantines_unknown_contract():
    rows = {row[0]: row for row in MISSIONS["arena-h080"]["expected_rows"]}
    assert rows["raw-2"] == ["raw-2", "recovered", 1420, None, "raw-2"]
    assert rows["raw-3"][1:4] == ["quarantined", None, "unknown_schema"]
    assert rows["raw-4"][1:4] == ["quarantined", None, "missing_amount"]
    assert rows["raw-5"][1:4] == ["quarantined", None, "unsupported_currency"]


def test_tenant_isolation_denies_spoofed_and_claimless_access():
    rows = {row[0]: row for row in MISSIONS["arena-h087"]["expected_rows"]}
    assert rows["inv-1"] == ["inv-1", "allowed", "a***@example.test", 150, None]
    assert rows["inv-2"] == ["inv-2", "denied", None, None, "ACCESS_DENIED"]
    assert rows["inv-3"] == ["inv-3", "denied", None, None, "ACCESS_DENIED"]


@pytest.mark.parametrize("slug", sorted(MISSIONS))
def test_registered_development_dispatch_and_private_boundary(slug):
    mission = MISSIONS[slug]
    assert sum(item["slug"] == slug for item in CATALOG_MISSIONS) == 1
    public = public_mission(mission)
    assert "reference_config" not in public and "expected_rows" not in public
    answer = json.dumps(mission["reference_config"])
    assert evaluator.evaluate(slug, answer, mission=mission,
                              evaluator_version=EVALUATOR_TYPE, seed="dispatch")["passed"]
    with pytest.raises(evaluator.ExecutionUnavailable):
        evaluator.evaluate(slug, answer, mission=mission,
                           evaluator_version="sql-result-v2")


def test_hard_pipeline_attempt_snapshots_exact_version(client):
    visible = client.get("/api/v1/arena/missions").json()["missions"]
    for slug in sorted(MISSIONS):
        entry = next(item for item in visible if item["slug"] == slug)
        assert entry["evaluator_type"] == EVALUATOR_TYPE
        assert json.loads(entry["starter_code"]) != MISSIONS[slug]["reference_config"]


@pytest.mark.parametrize("slug", sorted(MISSIONS))
def test_hard_pipeline_http_practice_submit_and_evidence(client, slug):
    created = client.post("/api/v1/arena/attempts", json={
        "mission_slug": slug, "idempotency_key": str(uuid4()),
    })
    assert created.status_code == 201, created.text
    url = "/api/v1/arena/attempts/" + created.json()["id"]
    answer = json.dumps(MISSIONS[slug]["reference_config"])
    public = client.post(url + "/run", json={"sql": answer})
    assert public.status_code == 200, public.text
    assert public.json()["score"] is None and public.json()["xp_awarded"] == 0
    assert "protected_cases" not in public.json()["criteria"]
    saved = client.patch(url, json={"sql": answer, "revision": 0})
    assert saved.status_code == 200, saved.text
    submitted = client.post(url + "/submit", json={"revision": 1})
    assert submitted.status_code == 200, submitted.text
    body = submitted.json()
    assert body["result"]["passed"] is True
    assert body["result"]["xp_awarded"] == MISSIONS[slug]["xp_reward"]
    assert body["submission"]["evaluator_version"] == EVALUATOR_TYPE
    assert "reference_config" not in json.dumps(body)
    assert client.post(url + "/submit", json={"revision": 1}).json()["result"]["xp_awarded"] == 0
