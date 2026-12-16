"""Boundary contract tests; real container adversarial tests remain a release gate."""
import json
import os
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest

from app.arena.isolated_runtime import (
    SandboxCancelled, SandboxDeadline, SandboxInputRejected, SandboxPolicy,
    SandboxUnavailable, _command, run_sql,
)


@pytest.fixture
def policy(tmp_path):
    profile = tmp_path / "seccomp.json"
    profile.write_text("{}")
    return SandboxPolicy(image="registry.example/arena@sha256:" + "a" * 64,
                         seccomp_profile=profile)


def test_policy_requires_pinned_image_and_seccomp_profile(tmp_path):
    with pytest.raises(ValueError, match="digest"):
        SandboxPolicy(image="arena:latest", seccomp_profile=tmp_path / "missing")
    with pytest.raises(ValueError, match="seccomp"):
        SandboxPolicy(image="arena@sha256:" + "a" * 64,
                      seccomp_profile=Path("relative.json"))


def test_container_command_has_no_host_access(policy):
    command = _command(policy, "pylake-arena-test")
    assert "--network=none" in command
    assert "--pull=never" in command
    assert "--read-only" in command
    assert "--user=65532:65532" in command
    assert "--cap-drop=ALL" in command
    assert "--security-opt=no-new-privileges" in command
    assert any(arg.startswith("--security-opt=seccomp=") for arg in command)
    assert "--memory=256m" in command
    assert "--pids-limit=64" in command
    assert "--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=16m,uid=65532,gid=65532" in command
    assert not any(arg.startswith(("--mount", "--volume", "--env", "--privileged")) for arg in command)


def test_input_size_rejected_before_process_start(policy):
    with patch("app.arena.isolated_runtime.subprocess.Popen") as popen:
        with pytest.raises(ValueError, match="input exceeds"):
            run_sql(policy, {"sql": "x" * 1_000_000})
        popen.assert_not_called()


class _FakePipe:
    def __init__(self, output=b""):
        self.output = output
        self.closed = False

    def write(self, value):
        self.input = value

    def close(self):
        self.closed = True

    def read(self, _size):
        value, self.output = self.output, b""
        return value


class _FakeProcess:
    def __init__(self, output, code=0):
        self.stdin = _FakePipe()
        self.stdout = _FakePipe(output)
        self.returncode = code
        self.killed = False

    def poll(self):
        return self.returncode

    def wait(self, timeout):
        return self.returncode

    def kill(self):
        self.killed = True
        self.returncode = -9


class _RunningProcess(_FakeProcess):
    def __init__(self):
        super().__init__(b"")
        self.returncode = None


def test_result_and_audit_do_not_include_private_input(policy):
    process = _FakeProcess(json.dumps({"columns": ["x"], "rows": [[1]]}).encode())
    events = []
    with patch("app.arena.isolated_runtime.subprocess.Popen", return_value=process), \
         patch("app.arena.isolated_runtime.subprocess.run", return_value=subprocess.CompletedProcess([], 0, b"", b"")):
        result = run_sql(policy, {"sql": "private secret"}, audit=lambda *event: events.append(event))
    assert result == {"columns": ["x"], "rows": [[1]]}
    assert b"private secret" in process.stdin.input
    assert all("private secret" not in str(event) for event in events)
    assert [event for event, _ in events] == ["sandbox_start", "sandbox_complete"]


def test_reviewed_worker_error_is_a_safe_input_rejection(policy):
    error = (b'{"error":"Query could not execute within the SQL and output limits. '
             b'Check syntax, column names and result size."}')
    process = _FakeProcess(error, code=1)
    with patch("app.arena.isolated_runtime.subprocess.Popen", return_value=process), \
         patch("app.arena.isolated_runtime.subprocess.run", return_value=subprocess.CompletedProcess([], 0, b"", b"")):
        with pytest.raises(SandboxInputRejected, match="Check syntax") as rejected:
            run_sql(policy, {"sql": "private invalid SQL"})
    assert "private" not in str(rejected.value)


def test_docker_client_uses_empty_config_and_no_worker_credentials(policy, monkeypatch):
    monkeypatch.setenv("DOCKER_HOST", "tcp://private-daemon.example:2376")
    monkeypatch.setenv("DOCKER_CONFIG", "C:/private-docker-config")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "private-secret")
    process = _FakeProcess(b'{"columns":[],"rows":[]}')
    seen = []

    def start(_command, **kwargs):
        seen.append(kwargs["env"].copy())
        assert os.path.isdir(kwargs["env"]["DOCKER_CONFIG"])
        assert os.listdir(kwargs["env"]["DOCKER_CONFIG"]) == []
        return process

    def remove(_command, **kwargs):
        seen.append(kwargs["env"].copy())
        return subprocess.CompletedProcess([], 0, b"", b"")

    with patch("app.arena.isolated_runtime.subprocess.Popen", side_effect=start), \
         patch("app.arena.isolated_runtime.subprocess.run", side_effect=remove):
        assert run_sql(policy, {"sql": "SELECT 1"}) == {"columns": [], "rows": []}

    assert len(seen) == 2 and seen[0] == seen[1]
    assert "DOCKER_HOST" not in seen[0]
    assert "AWS_SECRET_ACCESS_KEY" not in seen[0]
    assert seen[0]["DOCKER_CONFIG"] != "C:/private-docker-config"
    assert not os.path.exists(seen[0]["DOCKER_CONFIG"])


@pytest.mark.parametrize("output", [
    b'{"unexpected":"secret"}',
    b'{"columns":"x","rows":[]}',
    b'{"columns":["x"],"rows":[[]]}',
    b'{"columns":["x"],"rows":[[{"private":"secret"}]]}',
    b'{"columns":["x"],"rows":[[NaN]]}',
    b'{"columns":["x"],"rows":[[1e999]]}',
])
def test_invalid_output_fails_closed_and_cleanup_runs(policy, output):
    process = _FakeProcess(output)
    with patch("app.arena.isolated_runtime.subprocess.Popen", return_value=process), \
         patch("app.arena.isolated_runtime.subprocess.run", return_value=subprocess.CompletedProcess([], 0, b"", b"")) as cleanup:
        with pytest.raises(SandboxUnavailable, match="invalid result"):
            run_sql(policy, {"sql": "SELECT 1"})
    cleanup.assert_called_once()
    assert cleanup.call_args.args[0][1:3] == ["rm", "--force"]


def test_missing_runtime_fails_closed(policy):
    with patch("app.arena.isolated_runtime.subprocess.Popen", side_effect=OSError("private path")):
        with pytest.raises(SandboxUnavailable, match="could not start") as error:
            run_sql(policy, {"sql": "SELECT 1"})
    assert "private path" not in str(error.value)


def test_cleanup_failure_fails_closed_after_successful_query(policy):
    process = _FakeProcess(b'{"columns":[],"rows":[]}')
    events = []
    with patch("app.arena.isolated_runtime.subprocess.Popen", return_value=process), \
         patch("app.arena.isolated_runtime.subprocess.run", return_value=subprocess.CompletedProcess([], 1, b"", b"daemon down")):
        with pytest.raises(SandboxUnavailable, match="cleanup could not be verified"):
            run_sql(policy, {"sql": "SELECT 1"}, audit=lambda *event: events.append(event))
    assert "sandbox_cleanup_failed" in [event for event, _ in events]
    assert "sandbox_complete" not in [event for event, _ in events]


def test_cleanup_race_accepts_only_verified_absence(policy):
    process = _FakeProcess(b'{"columns":[],"rows":[]}')
    removal_race = subprocess.CompletedProcess([], 1, b"", b"removal already in progress")
    absent = subprocess.CompletedProcess([], 0, b"", b"")
    with patch("app.arena.isolated_runtime.subprocess.Popen", return_value=process), \
         patch("app.arena.isolated_runtime.subprocess.run", side_effect=[removal_race, absent]) as calls:
        assert run_sql(policy, {"sql": "SELECT 1"}) == {"columns": [], "rows": []}
    assert calls.call_count == 2
    assert calls.call_args_list[1].args[0][1:3] == ["ps", "-a"]


def test_cleanup_race_rejects_remaining_container(policy):
    process = _FakeProcess(b'{"columns":[],"rows":[]}')
    removal_race = subprocess.CompletedProcess([], 1, b"", b"removal already in progress")
    present = subprocess.CompletedProcess([], 0, b"pylake-arena-still-present\n", b"")
    with patch("app.arena.isolated_runtime.subprocess.Popen", return_value=process), \
         patch("app.arena.isolated_runtime.subprocess.run", side_effect=[removal_race, present, present]):
        with pytest.raises(SandboxUnavailable, match="cleanup could not be verified"):
            run_sql(policy, {"sql": "SELECT 1"})


def test_cleanup_retries_transient_docker_timeout_only_after_verified_absence(policy):
    process = _FakeProcess(b'{"columns":[],"rows":[]}')
    events = []
    timeout = subprocess.TimeoutExpired(["docker", "rm"], 10)
    absent = subprocess.CompletedProcess([], 0, b"", b"")
    with patch("app.arena.isolated_runtime.subprocess.Popen", return_value=process), \
         patch("app.arena.isolated_runtime.subprocess.run", side_effect=[timeout, timeout, absent]) as calls:
        assert run_sql(policy, {"sql": "SELECT 1"}, audit=lambda *event: events.append(event)) == {
            "columns": [], "rows": [],
        }
    assert [call.args[0][1] for call in calls.call_args_list] == ["rm", "ps", "ps"]
    assert [event for event, _ in events] == [
        "sandbox_start", "sandbox_cleanup_retry", "sandbox_complete",
    ]


def test_client_kill_error_still_removes_container_and_fails_closed(policy):
    class UnstoppableClient(_RunningProcess):
        def kill(self):
            raise OSError("private process detail")

    process = UnstoppableClient()
    events = []
    removed = subprocess.CompletedProcess([], 0, b"", b"")
    with patch("app.arena.isolated_runtime.subprocess.Popen", return_value=process), \
         patch("app.arena.isolated_runtime.subprocess.run", return_value=removed) as cleanup:
        with pytest.raises(SandboxUnavailable, match="client could not be stopped") as error:
            checks = iter([False, True])
            run_sql(policy, {"sql": "SELECT 1"}, cancelled=lambda: next(checks, True),
                    audit=lambda *event: events.append(event))
    assert "private" not in str(error.value)
    cleanup.assert_called_once()
    assert cleanup.call_args.args[0][1:3] == ["rm", "--force"]
    assert "sandbox_client_stop_failed" in [event for event, _ in events]
    assert "sandbox_complete" not in [event for event, _ in events]


def test_cancellation_and_deadline_kill_container_client(policy):
    cleanup_ok = subprocess.CompletedProcess([], 0, b"", b"")
    checks = iter([False, True])
    for callback, error in ((lambda: next(checks, True), SandboxCancelled), (lambda: False, SandboxDeadline)):
        process = _RunningProcess()
        policy_for_case = SandboxPolicy(image=policy.image, seccomp_profile=policy.seccomp_profile,
                                        timeout_seconds=0.01)
        with patch("app.arena.isolated_runtime.subprocess.Popen", return_value=process), \
             patch("app.arena.isolated_runtime.subprocess.run", return_value=cleanup_ok) as cleanup:
            with pytest.raises(error):
                run_sql(policy_for_case, {"sql": "SELECT 1"}, cancelled=callback)
        assert process.killed
        cleanup.assert_called_once()


def test_excessive_output_fails_closed(policy):
    process = _FakeProcess(b"x" * 262_145)
    with patch("app.arena.isolated_runtime.subprocess.Popen", return_value=process), \
         patch("app.arena.isolated_runtime.subprocess.run", return_value=subprocess.CompletedProcess([], 0, b"", b"")):
        with pytest.raises(SandboxUnavailable, match="could not complete"):
            run_sql(policy, {"sql": "SELECT 1"})
