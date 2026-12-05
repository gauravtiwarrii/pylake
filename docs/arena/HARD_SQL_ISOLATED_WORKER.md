# Arena Hard SQL development worker

Eleven Hard SQL missions use the exact `isolated-sql-v1` evaluator contract in
the development catalog. Learner SQL is parsed and checked against the mission
table allowlist by the API, then executed only inside a digest-pinned disposable
Docker container. Public and two seeded protected fixtures are compared with
the server-held reference query. Public runs award no XP; a verified submission
uses the existing versioned XP ledger and awards at most once.

The development adapter requires both `ARENA_SQL_SANDBOX_IMAGE` and
`ARENA_SQL_SECCOMP_PROFILE`. The image must be pinned by SHA-256 digest. Missing
or invalid configuration returns 503; there is no host execution fallback.
Production `APP_ENV` rejects this evaluator even if both variables are set.
Legacy `sql-result-v2` mission versions continue to use their historical
grading path.

The shared runtime starts the worker as UID/GID 65532, with no network,
read-only root, private bounded tmpfs, no capabilities or new privileges,
seccomp, CPU/memory/PID/file limits, bounded input/output, wall-clock deadline,
and forced cleanup. Docker receives an empty temporary client configuration
instead of inherited credentials. An explicit removal race is accepted only
when a successful `docker ps -a` confirms the named container is absent.
Worker errors are exposed only through fixed sanitized messages.

For a disposable local development check from `backend/`:

```powershell
docker build --pull=false -f arena_sandbox/Dockerfile `
  --build-arg PYTHON_BASE=python@sha256:191083cdf6c7bda8c76158983163ead5d5cf7b77cf3033e805bb0f5296f51b4b `
  -t pylake-arena-sql-dev:20261206 .
docker image inspect pylake-arena-sql-dev:20261206 --format '{{json .RepoDigests}}'
$env:ARENA_SQL_SANDBOX_IMAGE = 'pylake-arena-sql-dev@sha256:<inspected-digest>'
$env:ARENA_SQL_SECCOMP_PROFILE = (Resolve-Path arena_sandbox/seccomp-moby-docker-v29.9.3.json).Path
.\.venv\Scripts\python.exe scripts/verify_hard_sql_container.py `
  --image $env:ARENA_SQL_SANDBOX_IMAGE `
  --seccomp-profile $env:ARENA_SQL_SECCOMP_PROFILE
```

The local image inspected on December 6, 2026 was
`pylake-arena-sql-dev@sha256:f3212f8e71549bdaf10987dcf50e20cb8e3fcf9a9077c43a600cdb02ad9848ae`.
The verifier passed 33 reference and 22 hardcoded-answer adversarial container
cases. The registered evaluator separately passed all 11 reference and all 11
hardcoded submissions in real containers; a real authenticated TestClient
submission verified one-time XP. Rebuilds must use their own inspected digest.

These results authorize development catalog use only. Production requires a
separately deployed execution worker and broker, no Docker socket on the API
host, independent image/profile review, quota and incident procedures, and
release acceptance. The production gate remains closed.
