# Arena m060 Parquet artifact evaluator

`arena-m060` is published in the **development catalog** under the exact
`parquet-artifact-v1` evaluator contract. Production execution remains disabled.
The evaluator accepts a versioned JSON
Parquet write plan, not arbitrary Python or SQL. The separate worker creates an
actual Parquet artifact from synthetic source rows, reopens it, and checks
schema, row integrity (including duplicates and nulls), ZSTD compression,
column statistics, size and row-group bounds. It returns only fixed booleans
and counts. Two seed-derived fixtures change the source rows reproducibly.

The host contract in `app/arena/parquet_artifact.py` calls the existing
`isolated_runtime.run_sql` transport with a **separate** artifact image. That
transport enforces a digest-pinned image, non-root identity, no network, a
read-only root, a private bounded tmpfs, CPU/memory/PID/file limits, a seccomp
profile, timeout, cancellation and force cleanup. Its generic `{columns,rows}`
wire format carries artifact checks; the SQL worker image cannot run this
mission. The image recipe is `arena_sandbox/ParquetDockerfile` and pins
PyArrow 26.0.1. The development catalog and typed evaluator registry are
connected; public runs cannot award XP, and passing submissions follow the
existing versioned XP ledger. The production gate has not changed.

Local PyArrow tests verify real artifact metadata and integrity semantics,
incorrect plans, seeded reproducibility, bounded input/output and sanitized
worker errors. The opt-in real-container suite also checks incorrect plans,
replay, malformed private rows, oversized input, network denial, read-only
root, bounded tmpfs, UID/GID, zero capabilities, seccomp, cgroup CPU/memory/PID
limits, credential isolation, cancellation, deadline and cleanup. On December
6, 2026 it passed 16 tests against Docker Desktop Engine 29.9.3 for Linux.
The opt-in test policy uses a 20-second wall-clock deadline to tolerate local
Docker contention; the production deadline remains a deployment decision.

The development seccomp profile is
`backend/arena_sandbox/seccomp-moby-docker-v29.9.3.json`, with its upstream
source and SHA-256 recorded in `backend/arena_sandbox/SECCOMP_PROVENANCE.md`.
The locally built image used for this verification was
`pylake-arena-parquet-dev@sha256:cbbdd6a1c323ff123b07870dbca105aedcdef021506ee6775db83172783530fd`.
That digest identifies this local build; rebuilds must use their own inspected
digest. From `backend/`, reproduce the development check:

```powershell
docker build --pull=false -f arena_sandbox/ParquetDockerfile `
  --build-arg PYTHON_BASE=python@sha256:191083cdf6c7bda8c76158983163ead5d5cf7b77cf3033e805bb0f5296f51b4b `
  -t pylake-arena-parquet-dev:20261206 .
docker image inspect pylake-arena-parquet-dev:20261206 --format '{{json .RepoDigests}}'
$env:ARENA_PARQUET_SANDBOX_IMAGE = 'pylake-arena-parquet-dev@sha256:<inspected-digest>'
$env:ARENA_PARQUET_SECCOMP_PROFILE = (Resolve-Path arena_sandbox/seccomp-moby-docker-v29.9.3.json).Path
.\.venv\Scripts\python.exe -m pytest -q tests/test_arena_parquet_artifact_candidate.py
```

The image and profile require independent production review and verification
on the dedicated worker host before production execution is enabled.
