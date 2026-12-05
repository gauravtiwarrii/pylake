"""m060 candidate semantics; a real Docker adversarial test is still required."""

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

from app.arena import parquet_artifact, parquet_worker
from app.arena.isolated_runtime import SandboxPolicy, SandboxUnavailable
from app.core.config import Settings


@pytest.fixture
def policy(tmp_path):
    profile = tmp_path / "seccomp.json"
    profile.write_text("{}")
    return SandboxPolicy(image="registry.example/parquet@sha256:" + "a" * 64,
                         seccomp_profile=profile)


def _plan(**updates):
    return json.dumps({**parquet_artifact.REFERENCE_PLAN, **updates})


def test_worker_writes_real_parquet_and_checks_public_and_seeded_rows():
    for rows in (parquet_artifact.PUBLIC_ROWS,
                 parquet_artifact.generated_rows("fixed", 0),
                 parquet_artifact.generated_rows("fixed", 1)):
        result = parquet_worker.evaluate({"plan": parquet_artifact.REFERENCE_PLAN, "rows": rows})
        assert result["columns"] == parquet_artifact.OUTPUT_COLUMNS
        assert result["rows"][0][:3] == [True, True, True]
        assert result["rows"][0][4] == len(rows)
        assert 0 < result["rows"][0][3] < 524288


@pytest.mark.parametrize("changes,failed_index", [
    ({"compression": "snappy"}, 2),
    ({"write_statistics": False}, 2),
    ({"deduplicate": True}, 1),
    ({"drop_null_amount": True}, 1),
    ({"column_order": ["region", "order_id", "order_date", "net_amount"]}, 0),
    ({"types": {**parquet_artifact.EXPECTED_TYPES, "order_date": "string"}}, 0),
])
def test_worker_detects_artifact_defects(changes, failed_index):
    rows = parquet_artifact.generated_rows("defect", 0)
    result = parquet_worker.evaluate({"plan": {**parquet_artifact.REFERENCE_PLAN, **changes},
                                      "rows": rows})
    assert result["rows"][0][failed_index] is False


def test_seed_reproducibility_and_non_hardcoded_fixture():
    first = parquet_artifact.generated_rows("same", 0)
    assert first == parquet_artifact.generated_rows("same", 0)
    assert first != parquet_artifact.generated_rows("different", 0)
    assert first != parquet_artifact.generated_rows("same", 1)
    assert len(first) > 384  # duplicate rows retained
    assert any(row[3] is None for row in first)


def test_candidate_contract_and_grading_are_bounded(policy, monkeypatch):
    observed = []
    def isolated_case(_policy, payload):
        assert _policy is policy
        observed.append(payload)
        return parquet_worker.evaluate(payload)
    monkeypatch.setattr(parquet_artifact, "run_sql", isolated_case)
    good = parquet_artifact.grade_candidate(_plan(), seed="replay", policy=policy)
    assert good["passed"] and good["score"] == 100 and good["xp_awarded"] == 0
    assert good == parquet_artifact.grade_candidate(_plan(), seed="replay", policy=policy)
    assert len(observed) == 6
    assert observed[1]["rows"] == observed[4]["rows"]
    assert '"rows": [' not in json.dumps(good) and "replay" not in json.dumps(good)
    bad = parquet_artifact.grade_candidate(_plan(deduplicate=True), seed="replay", policy=policy)
    assert not bad["passed"] and bad["score"] < 100
    with pytest.raises(ValueError, match="versioned contract"):
        parquet_artifact.grade_candidate(_plan(network=True), seed="replay", policy=policy)


def test_candidate_production_gate_and_runtime_fail_closed(policy, monkeypatch):
    monkeypatch.setattr(parquet_artifact, "get_settings", lambda: Settings(app_env="production"))
    monkeypatch.setattr(parquet_artifact, "run_sql", lambda *a, **k: pytest.fail("container started"))
    with pytest.raises(SandboxUnavailable, match="disabled in production"):
        parquet_artifact.grade_candidate(_plan(), seed="x", policy=policy)
    monkeypatch.setattr(parquet_artifact, "get_settings", lambda: Settings(app_env="test"))
    monkeypatch.setattr(parquet_artifact, "run_sql", lambda *a, **k: {"columns": ["wrong"], "rows": []})
    with pytest.raises(SandboxUnavailable, match="invalid result"):
        parquet_artifact.grade_candidate(_plan(), seed="x", policy=policy)


def test_worker_suppresses_private_parser_errors_and_rejects_oversize():
    worker = Path(parquet_worker.__file__)
    payload = json.dumps({"plan": parquet_artifact.REFERENCE_PLAN,
                          "rows": [["private-row", "East", "invalid date", 100]]})
    process = subprocess.run([sys.executable, "-I", str(worker)], input=payload,
                             text=True, capture_output=True, check=False, timeout=5,
                             env={key: os.environ[key] for key in ("SYSTEMROOT", "WINDIR") if key in os.environ})
    assert process.returncode != 0
    assert "private-row" not in process.stdout + process.stderr
    assert "invalid date" not in process.stdout + process.stderr
    with pytest.raises(ValueError, match="source rows"):
        parquet_worker.evaluate({"plan": parquet_artifact.REFERENCE_PLAN,
                                 "rows": parquet_artifact.PUBLIC_ROWS * 301})


def test_actual_pinned_container_requires_external_configuration(tmp_path):
    image = os.getenv("ARENA_PARQUET_SANDBOX_IMAGE")
    profile = os.getenv("ARENA_PARQUET_SECCOMP_PROFILE")
    if not image or not profile:
        pytest.skip("Reviewed Parquet image digest and seccomp profile are not configured")
    policy = SandboxPolicy(image=image, seccomp_profile=Path(profile))
    result = parquet_artifact.grade_candidate(_plan(), seed="container-adversarial", policy=policy)
    assert result["passed"] and result["score"] == 100
