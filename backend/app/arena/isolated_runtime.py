"""Container boundary for a dedicated Arena worker host.

This module is not called by the API or the development SQL evaluator. A
production rollout must wire it to a separately deployed worker, review its
container image and seccomp profile, and explicitly remove the production gate.
"""
from __future__ import annotations

import json
import math
import os
import re
import subprocess
import tempfile
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from uuid import uuid4

from app.arena.execution_control import execution_cancelled


class SandboxUnavailable(RuntimeError):
    """The execution boundary could not be established or cleaned up."""


class SandboxDeadline(RuntimeError):
    """The container exceeded its wall-clock deadline."""


class SandboxCancelled(RuntimeError):
    """The caller withdrew the execution lease."""


class SandboxInputRejected(ValueError):
    """A reviewed worker rejected malformed learner input without leaking it."""


def _reject_json_constant(_value: str):
    raise ValueError("Non-finite JSON values are not permitted.")


def _valid_result(result: object) -> bool:
    if not isinstance(result, dict) or set(result) != {"columns", "rows"}:
        return False
    columns, rows = result["columns"], result["rows"]
    if not isinstance(columns, list) or not all(isinstance(name, str) for name in columns):
        return False
    if not isinstance(rows, list):
        return False
    for row in rows:
        if not isinstance(row, list) or len(row) != len(columns):
            return False
        for value in row:
            if value is None or isinstance(value, (str, bool, int)):
                continue
            if not isinstance(value, float) or not math.isfinite(value):
                return False
    return True


@dataclass(frozen=True)
class SandboxPolicy:
    image: str
    seccomp_profile: Path
    docker_executable: str = "docker"
    timeout_seconds: float = 5.0
    max_input_bytes: int = 1_000_000
    max_output_bytes: int = 262_144

    def __post_init__(self):
        if not re.fullmatch(r"[a-z0-9][a-z0-9._/-]*@sha256:[a-f0-9]{64}", self.image):
            raise ValueError("The Arena sandbox image must be pinned by digest.")
        if not self.seccomp_profile.is_absolute() or not self.seccomp_profile.is_file():
            raise ValueError("An absolute, existing seccomp profile is required.")
        if not 0 < self.timeout_seconds <= 30:
            raise ValueError("Arena sandbox deadline must be between 0 and 30 seconds.")
        if not 0 < self.max_input_bytes <= 1_000_000 or not 0 < self.max_output_bytes <= 262_144:
            raise ValueError("Arena sandbox input/output limits cannot be increased.")


def _command(policy: SandboxPolicy, name: str) -> list[str]:
    """No shell, bind mounts, inherited environment, host network, or credentials."""
    return [
        policy.docker_executable, "run", "--rm", "--name", name,
        "--label=pylake.arena.managed=v4",
        f"--label=pylake.arena.expires={int(time.time() + policy.timeout_seconds + 60)}",
        "--pull=never",
        "--interactive", "--network=none", "--read-only", "--user=65532:65532",
        "--cap-drop=ALL", "--security-opt=no-new-privileges",
        f"--security-opt=seccomp={policy.seccomp_profile}",
        "--pids-limit=64", "--memory=256m", "--memory-swap=256m",
        "--cpus=0.5", "--ulimit=nofile=64:64", "--ipc=none",
        "--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=16m,uid=65532,gid=65532",
        "--workdir=/tmp", "--log-driver=none", policy.image,
    ]


def run_sql(
    policy: SandboxPolicy,
    payload: dict,
    *,
    cancelled: Callable[[], bool] = execution_cancelled,
    audit: Callable[[str, str], None] = lambda _event, _id: None,
) -> dict:
    """Run a single synthetic SQL fixture in a disposable container.

    Audit callbacks receive only an event code and random execution ID. The
    payload, SQL, hidden rows, container stderr, and raw runtime errors are
    never logged or returned by this boundary.
    """
    if cancelled():
        raise SandboxCancelled("Arena execution was cancelled.")
    encoded = json.dumps(payload, allow_nan=False, default=str).encode("utf-8")
    if len(encoded) > policy.max_input_bytes:
        raise ValueError("Arena sandbox input exceeds its limit.")
    name = f"pylake-arena-{uuid4().hex}"
    audit("sandbox_start", name)
    # The Docker client must not inherit a worker's cloud credentials, Docker
    # context, proxy settings, or authenticated registry configuration. The
    # image is required to be preloaded by the deployment process.
    docker_config = tempfile.TemporaryDirectory(prefix="pylake-arena-docker-")
    docker_env = {
        "PATH": os.environ.get("PATH", os.defpath),
        "DOCKER_CONFIG": docker_config.name,
    }
    if os.name == "nt":
        for key in ("SYSTEMROOT", "WINDIR"):
            if key in os.environ:
                docker_env[key] = os.environ[key]
    try:
        process = subprocess.Popen(
            _command(policy, name), stdin=subprocess.PIPE,
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            env=docker_env,
            creationflags=subprocess.CREATE_NO_WINDOW if hasattr(subprocess, "CREATE_NO_WINDOW") else 0,
        )
    except OSError as error:
        docker_config.cleanup()
        audit("sandbox_unavailable", name)
        raise SandboxUnavailable("Arena sandbox could not start.") from error

    output = bytearray()
    overflow = threading.Event()
    write_failed = threading.Event()

    def write_input():
        try:
            assert process.stdin is not None
            process.stdin.write(encoded)
            process.stdin.close()
        except (BrokenPipeError, OSError):
            write_failed.set()

    def read_output():
        try:
            assert process.stdout is not None
            while chunk := process.stdout.read(65536):
                if len(output) + len(chunk) > policy.max_output_bytes:
                    overflow.set()
                    break
                output.extend(chunk)
        except OSError:
            overflow.set()

    writer = threading.Thread(target=write_input, daemon=True)
    reader = threading.Thread(target=read_output, daemon=True)
    writer.start()
    reader.start()
    deadline = time.monotonic() + policy.timeout_seconds
    failure: Exception | None = None
    try:
        while process.poll() is None:
            if cancelled():
                failure = SandboxCancelled("Arena execution was cancelled.")
                break
            if overflow.is_set():
                failure = SandboxUnavailable("Arena sandbox output exceeded its limit.")
                break
            if time.monotonic() >= deadline:
                failure = SandboxDeadline("Arena sandbox exceeded its deadline.")
                break
            time.sleep(0.025)
        if failure is not None:
            process.kill()
        try:
            process.wait(timeout=2)
        except subprocess.TimeoutExpired:
            raise SandboxUnavailable("Arena sandbox process could not be stopped.") from None
        reader.join(timeout=2)
        writer.join(timeout=2)
        if reader.is_alive() or writer.is_alive():
            raise SandboxUnavailable("Arena sandbox streams did not close.")
        if failure:
            raise failure
        if cancelled():
            raise SandboxCancelled("Arena execution was cancelled.")
        if process.returncode and not overflow.is_set() and not write_failed.is_set():
            try:
                rejected = json.loads(output, parse_constant=_reject_json_constant)
            except (UnicodeDecodeError, ValueError):
                rejected = None
            if rejected == {"error": "Query exceeded its execution deadline.", "code": "TIMED_OUT"}:
                raise SandboxDeadline("Query exceeded its execution deadline.")
            safe_errors = {
                "Query could not execute within the SQL and output limits. Check syntax, column names and result size.",
                "Parquet artifact could not be evaluated.",
            }
            if isinstance(rejected, dict) and set(rejected) == {"error"} and rejected["error"] in safe_errors:
                raise SandboxInputRejected(rejected["error"])
        if process.returncode or overflow.is_set() or write_failed.is_set():
            raise SandboxUnavailable("Arena sandbox could not complete the query.")
        try:
            result = json.loads(output, parse_constant=_reject_json_constant)
        except (UnicodeDecodeError, ValueError) as error:
            raise SandboxUnavailable("Arena sandbox returned an invalid result.") from error
        if not _valid_result(result):
            raise SandboxUnavailable("Arena sandbox returned an invalid result.")
    except Exception:
        audit("sandbox_failed", name)
        raise
    finally:
        client_stop_failed = False
        if process.poll() is None:
            try:
                process.kill()
            except OSError:
                # The Docker client can disappear between poll and kill. Its
                # container still needs an independent removal attempt.
                client_stop_failed = True
                audit("sandbox_client_stop_failed", name)
        # --rm handles normal exits; force removal also handles client death,
        # cancellation, or a detached container after a daemon interruption.
        try:
            try:
                try:
                    cleanup = subprocess.run(
                        [policy.docker_executable, "rm", "--force", name],
                        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                        stderr=subprocess.PIPE, timeout=10, check=False, env=docker_env,
                        creationflags=subprocess.CREATE_NO_WINDOW if hasattr(subprocess, "CREATE_NO_WINDOW") else 0,
                    )
                except subprocess.TimeoutExpired:
                    cleanup = None
                if cleanup is None or (cleanup.returncode and b"No such container" not in cleanup.stderr):
                    # Docker --rm may win the race with explicit removal, or
                    # removal may time out after the daemon already deleted it.
                    # Verify absence from *all* container states before success.
                    for attempt in range(2):
                        try:
                            check = subprocess.run(
                                [policy.docker_executable, "ps", "-a", "--filter", f"name=^/{name}$",
                                 "--format", "{{.Names}}"],
                                stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                stderr=subprocess.DEVNULL, timeout=10, check=False, env=docker_env,
                                creationflags=subprocess.CREATE_NO_WINDOW if hasattr(subprocess, "CREATE_NO_WINDOW") else 0,
                            )
                        except subprocess.TimeoutExpired:
                            check = None
                        if check is not None and check.returncode == 0 and not check.stdout.strip():
                            break
                        if attempt == 0:
                            audit("sandbox_cleanup_retry", name)
                    else:
                        raise SandboxUnavailable("Arena sandbox cleanup could not be verified.")
            except (OSError, subprocess.TimeoutExpired, SandboxUnavailable):
                audit("sandbox_cleanup_failed", name)
                raise SandboxUnavailable("Arena sandbox cleanup could not be verified.") from None
        finally:
            docker_config.cleanup()
        if client_stop_failed:
            raise SandboxUnavailable("Arena sandbox client could not be stopped.")
    audit("sandbox_complete", name)
    return result


def sweep_expired(policy: SandboxPolicy) -> int:
    """Recover expired V4 containers only, including after worker SIGKILL.

    Use only on a dedicated daemon. Label expiry includes cleanup grace and
    cannot be supplied by learner input. Daemon errors fail readiness closed.
    """
    with tempfile.TemporaryDirectory(prefix="pylake-arena-sweep-") as config:
        env = {"PATH": os.environ.get("PATH", os.defpath), "DOCKER_CONFIG": config}
        if os.name == "nt":
            env.update({key: os.environ[key] for key in ("SYSTEMROOT", "WINDIR") if key in os.environ})

        def command(*args):
            try:
                result = subprocess.run(
                    [policy.docker_executable, *args], env=env, stdin=subprocess.DEVNULL,
                    capture_output=True, timeout=10, check=False,
                    creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
                )
                if result.returncode:
                    raise SandboxUnavailable("Arena orphan cleanup is unavailable.")
                return result.stdout.decode('utf-8')
            except (OSError, UnicodeError, subprocess.TimeoutExpired):
                raise SandboxUnavailable("Arena orphan cleanup is unavailable.") from None

        ids = command('ps', '-aq', '--filter', 'label=pylake.arena.managed=v4').split()
        removed = 0
        for container_id in ids:
            if not re.fullmatch('[a-f0-9]{12,64}', container_id):
                raise SandboxUnavailable("Arena orphan inventory is invalid.")
            # A normal --rm exit can race inventory; verify absence on inspect failure.
            try:
                raw = command('inspect', '--format', '{{json .Config.Labels}}', container_id)
            except SandboxUnavailable:
                if container_id not in command('ps', '-aq', '--no-trunc', '--filter',
                                                f'id={container_id}'):
                    continue
                raise
            try:
                labels = json.loads(raw)
                expiry = int(labels['pylake.arena.expires'])
                if labels['pylake.arena.managed'] != 'v4':
                    raise ValueError()
            except (TypeError, ValueError, KeyError):
                raise SandboxUnavailable("Arena orphan labels are invalid.") from None
            if expiry <= time.time():
                command('rm', '--force', container_id)
                if command('ps', '-aq', '--filter', f'id={container_id}').strip():
                    raise SandboxUnavailable("Arena orphan cleanup could not be verified.")
                removed += 1
        return removed
