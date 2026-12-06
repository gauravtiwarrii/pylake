"""m060 published development content and private fixture boundary."""

import json

from app.arena.catalog import MISSIONS, public_mission
from app.arena import parquet_artifact, parquet_m060, parquet_worker
from app.arena.isolated_runtime import SandboxPolicy


def test_m060_business_contract_and_private_boundary():
    mission = parquet_m060.PARQUET_MISSION
    assert mission["slug"] == "arena-m060"
    assert mission["evaluator_type"] == parquet_artifact.EVALUATOR_TYPE
    assert len(mission["hint_levels"]) == 5
    assert len(mission["rows"]) > 1 and any(row[3] is None for row in mission["rows"])
    assert len({row[0] for row in mission["rows"]}) < len(mission["rows"])
    assert mission["reference_plan"] == parquet_artifact.REFERENCE_PLAN
    assert json.loads(mission["starter_code"]) != mission["reference_plan"]
    visible = public_mission(mission)
    assert "reference_plan" not in visible and "feedback_guidance" not in visible
    assert "expected_types" not in visible and "generator_version" not in visible
    assert sum(item["slug"] == "arena-m060" for item in MISSIONS) == 1


def test_m060_reference_starter_and_adversarial_plans(monkeypatch, tmp_path):
    profile = tmp_path / "seccomp.json"
    profile.write_text("{}")
    policy = SandboxPolicy(image="registry.example/parquet@sha256:" + "a" * 64,
                           seccomp_profile=profile)
    monkeypatch.setattr(parquet_artifact, "run_sql", lambda _policy, payload: parquet_worker.evaluate(payload))
    def grade(plan, seed="m060-matrix"):
        return parquet_artifact.grade_candidate(json.dumps(plan), seed=seed, policy=policy)

    reference = grade(parquet_m060.PARQUET_MISSION["reference_plan"])
    assert reference["passed"] and reference["score"] == 100
    assert reference == grade(parquet_m060.PARQUET_MISSION["reference_plan"])
    assert not grade(json.loads(parquet_m060.PARQUET_MISSION["starter_code"]))["passed"]
    for change in ({"compression": "snappy"}, {"write_statistics": False},
                   {"deduplicate": True}, {"drop_null_amount": True},
                   {"column_order": ["region", "order_id", "order_date", "net_amount"]}):
        assert not grade({**parquet_artifact.REFERENCE_PLAN, **change})["passed"]
    assert parquet_m060.private_fixture("same", 0) == parquet_m060.private_fixture("same", 0)
    assert parquet_m060.private_fixture("same", 0) != parquet_m060.private_fixture("other", 0)
