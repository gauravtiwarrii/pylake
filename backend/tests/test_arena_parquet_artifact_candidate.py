"""m060 candidate semantics and opt-in real-container adversarial checks."""

import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

from app.arena import parquet_artifact, parquet_worker
from app.arena.isolated_runtime import (
    SandboxCancelled,
    SandboxDeadline,
    SandboxInputRejected,
    SandboxPolicy,
    SandboxUnavailable,
    _command,
    run_sql,
)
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
                             text=True, capture_output=True, check=False, timeout=15,
                             env={key: os.environ[key] for key in ("SYSTEMROOT", "WINDIR") if key in os.environ})
    assert process.returncode != 0
    assert "private-row" not in process.stdout + process.stderr
    assert "invalid date" not in process.stdout + process.stderr
    with pytest.raises(ValueError, match="source rows"):
        parquet_worker.evaluate({"plan": parquet_artifact.REFERENCE_PLAN,
                                 "rows": parquet_artifact.PUBLIC_ROWS * 301})


def test_actual_pinned_container_requires_external_configuration(real_container_policy):
    result = parquet_artifact.grade_candidate(
        _plan(), seed="container-adversarial", policy=real_container_policy
    )
    assert result["passed"] and result["score"] == 100


@pytest.fixture
def real_container_policy():
    image = os.getenv("ARENA_PARQUET_SANDBOX_IMAGE")
    profile = os.getenv("ARENA_PARQUET_SECCOMP_PROFILE")
    if not image or not profile:
        pytest.skip("Reviewed Parquet image digest and seccomp profile are not configured")
    profile_path = Path(profile)
    expected_hash = "785b2429264afba4d594320337cb17f144f3c7d51585f9805eef72e28f4f9334"
    assert hashlib.sha256(profile_path.read_bytes()).hexdigest() == expected_hash
    return SandboxPolicy(image=image, seccomp_profile=profile_path, timeout_seconds=20)


def test_actual_container_wrong_plans_and_replay(real_container_policy):
    policy = real_container_policy
    baseline = parquet_artifact.grade_candidate(_plan(), seed="replay-m060", policy=policy)
    assert baseline == parquet_artifact.grade_candidate(
        _plan(), seed="replay-m060", policy=policy
    )
    assert baseline["passed"] and baseline["xp_awarded"] == 0
    for changes in (
        {"compression": "snappy"},
        {"write_statistics": False},
        {"deduplicate": True},
        {"drop_null_amount": True},
        {"column_order": ["region", "order_id", "order_date", "net_amount"]},
        {"types": {**parquet_artifact.EXPECTED_TYPES, "order_date": "string"}},
    ):
        result = parquet_artifact.grade_candidate(_plan(**changes), seed="replay-m060", policy=policy)
        assert not result["passed"] and result["score"] < 100
        assert "replay-m060" not in json.dumps(result)


def test_actual_container_rejects_private_payload_and_oversize(real_container_policy):
    policy = real_container_policy
    with pytest.raises(SandboxInputRejected, match="could not be evaluated") as error:
        run_sql(policy, {
            "plan": parquet_artifact.REFERENCE_PLAN,
            "rows": [["private-row", "East", "invalid date", 100]],
        })
    assert "private-row" not in str(error.value)
    with pytest.raises(ValueError, match="input exceeds"):
        run_sql(policy, {"rows": "x" * (policy.max_input_bytes + 1)})
    with pytest.raises(ValueError, match="versioned contract"):
        parquet_artifact.grade_candidate(
            _plan(rows=parquet_artifact.PUBLIC_ROWS), seed="replay-m060", policy=policy
        )


def test_actual_container_isolation_and_limits(real_container_policy):
    policy = real_container_policy
    command = _command(policy, "pylake-arena-m060-probe")
    command.insert(-1, "--entrypoint=python")
    command.extend(["-c", """
import json, os, pathlib, socket
root_writable = True
try:
    pathlib.Path('/arena-probe').write_text('x')
except OSError:
    root_writable = False
tmp = pathlib.Path('/tmp/arena-probe')
tmp.write_text('x')
network_reachable = True
try:
    socket.create_connection(('1.1.1.1', 80), timeout=1)
except OSError:
    network_reachable = False
status = pathlib.Path('/proc/self/status').read_text()
print(json.dumps({
    'uid': os.getuid(), 'root_writable': root_writable,
    'tmp_writable': tmp.read_text() == 'x', 'network_reachable': network_reachable,
    'memory': pathlib.Path('/sys/fs/cgroup/memory.max').read_text().strip(),
    'pids': pathlib.Path('/sys/fs/cgroup/pids.max').read_text().strip(),
    'cpu': pathlib.Path('/sys/fs/cgroup/cpu.max').read_text().strip(),
    'seccomp': next(line for line in status.splitlines() if line.startswith('Seccomp:')),
    'caps': next(line for line in status.splitlines() if line.startswith('CapEff:')),
    'credential_visible': 'ARENA_TEST_CREDENTIAL' in os.environ,
}))
"""])
    environment = {**os.environ, "ARENA_TEST_CREDENTIAL": "must-not-enter-container"}
    probe = subprocess.run(
        command, check=False, text=True, capture_output=True, timeout=15, env=environment
    )
    assert probe.returncode == 0, probe.stderr
    observed = json.loads(probe.stdout)
    assert observed == {
        "uid": 65532, "root_writable": False, "tmp_writable": True,
        "network_reachable": False, "memory": "268435456", "pids": "64",
        "cpu": "50000 100000", "seccomp": "Seccomp:\t2",
        "caps": "CapEff:\t0000000000000000", "credential_visible": False,
    }


def test_actual_container_cancellation_timeout_and_cleanup(real_container_policy):
    policy = real_container_policy
    payload = {"plan": parquet_artifact.REFERENCE_PLAN, "rows": parquet_artifact.generated_rows("cancel", 0)}
    def capture_events(sink):
        return lambda event, name: sink.append((event, name))

    checks = iter([False, True])
    for exception, changed_policy, cancelled in (
        (SandboxCancelled, policy, lambda: next(checks, True)),
        (SandboxDeadline, SandboxPolicy(
            image=policy.image, seccomp_profile=policy.seccomp_profile, timeout_seconds=0.001
        ), lambda: False),
    ):
        events = []
        with pytest.raises(exception):
            run_sql(changed_policy, payload, cancelled=cancelled,
                    audit=capture_events(events))
        starts = [name for event, name in events if event == "sandbox_start"]
        assert len(starts) == 1
        assert any(event == "sandbox_failed" for event, _ in events)
        inspected = subprocess.run(
            ["docker", "inspect", starts[0]], check=False, capture_output=True
        )
        assert inspected.returncode != 0
