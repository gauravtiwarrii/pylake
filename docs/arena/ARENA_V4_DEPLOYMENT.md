# Arena V4 deployment

**Do not enable production execution from this branch.** There is no approved
production worker or independent security review. APP_ENV must reflect the
real environment; setting it to development is not a deployment workaround.

## Local verification

Use Docker Desktop's Linux engine. `backend/scripts/verify_arena_postgres.py`
creates a random disposable PostgreSQL container/network, runs migrations and
concurrency/evidence checks, then removes its own resources. It opens no host
database port and does not read an existing production database URL.

The runner now also attempts a custom-format dump/restore into a second disposable database, comparing exact public-table contents and checking restored constraints, indexes, triggers and submission immutability. This addition is **not yet validated** because disk exhaustion prevented the test image build. To avoid rebuilding dependencies, pass `--image pylake-arena-test@sha256:9276899cecb98931b79e534cf4da38d10b3be93990c57c3fc4fc507d241e195e`; current app/test/migration sources are mounted read-only and `.env` files are not mounted. Recover Docker host capacity first. This synthetic check does not replace a fresh staging backup/restore test.

Build SQL from `backend/` with a reviewed digest-pinned Python base:

```powershell
docker build --pull=false -f arena_sandbox/Dockerfile --build-arg PYTHON_BASE=python@sha256:191083cdf6c7bda8c76158983163ead5d5cf7b77cf3033e805bb0f5296f51b4b -t pylake-arena-sql-v4:20261216 .
docker image inspect pylake-arena-sql-v4:20261216 --format '{{json .RepoDigests}}'
```

The locally built V4 SQL digest on 2026-12-16 is
`pylake-arena-sql-v4@sha256:17a7048ebe28d73867f126f477fdeab9be9a97c71777e3229d9f6e56546a6d5b`.
Always inspect your own rebuild. Configure `ARENA_SQL_SANDBOX_IMAGE` and the
absolute `ARENA_SQL_SECCOMP_PROFILE`, plus an explicitly disposable DATABASE_URL.
Install backend dependencies and `arena-runtime.lock`. Run
`python -m app.arena.worker`. The worker probes an actual synthetic query at
startup. `/healthz` and `/readyz` bind only to 127.0.0.1:9091; the port is
configurable using `ARENA_WORKER_HEALTH_PORT`. Neither endpoint is proof of
production approval; readiness reports `production_enabled: false`.

Parquet requires separately configured `ARENA_PARQUET_SANDBOX_IMAGE` and
`ARENA_PARQUET_SECCOMP_PROFILE`. Private V4 SQL additionally requires an
access-controlled `ARENA_PRIVATE_ASSET_DIRECTORY` outside the repository.
Never mount that directory into the learner container. Its files are
`<sha256>.json` with version, mission_slug, reference_sql and cases. Each case
maps declared table names to bounded synthetic rows. Provision assets privately;
do not commit new ranked references or fixture files here.

## Minimum dedicated Linux VM proposal

Initial engineering estimate for two concurrent jobs: 2 vCPU, 4 GiB RAM,
20 GiB encrypted disk, cgroup v2, a maintained Linux distribution and a reviewed
Docker/container runtime. This is not a measured production capacity guarantee.
Budget 256 MiB and 0.5 CPU per learner container, plus trusted worker, daemon,
image storage and monitoring overhead. Set log retention/disk alerts. Private
grading data and control-plane credentials stay on the trusted side only.

Restrict management access to approved operators; no public Docker TCP socket.
Keep the Docker daemon on a dedicated execution host, never on Vercel or the
API host. Prefer a stronger reviewed runtime such as gVisor before hostile
multi-tenant production launch. Apply host firewall rules, patching, image
signature/provenance checks, seccomp review and separate worker credentials
with minimal database permissions. The learner network is always disabled.
Do not purchase the VM without explicit cost approval.

## Release and rollback

No schema migration was added by this slice. Deploy API, worker and frontend
together only after acceptance because old code does not recognize STARTING
or EVALUATING as active jobs. Before rollback: stop admission, drain or fence
active V4 jobs, reconcile containers, then roll back binaries. Retain additive
schema and all immutable history. Take and restore-test a fresh backup; the
V3 backup documented as expiring December 13 is not a valid current backup.

Alert on unhealthy/readiness probes, queue age, saturation, repeated retries,
timeout rate, cleanup failures, daemon disk/memory pressure and absent worker
heartbeats. Logs may include opaque evaluation IDs, durations and outcome
codes only. Do not log SQL, private fixtures, seeds, claim tokens or credentials.
Independent review, staging learner/author Clerk acceptance, backup plan,
monitoring ownership and user production approval remain mandatory.

## Isolated staging created on 2026-12-16

- URL: https://staging-pylake.hellogaurav.me (separate Vercel project `pylake-arena-staging`).
- Vercel project ID: `prj_Epf1RoenuagVyqOKT5aSBxnzAjXp`.
- Current Preview: `dpl_9sd1xDrRua3Rh9XLkh43Pu6JLCsL`; controlled execution and authenticated boundary checks are documented in the V4 test report. The earlier `dpl_2HABXQzNPNqWanM3xHB6BfBerzZu` passed storage and disabled-execution smoke acceptance.
- Neon project: `old-breeze-96513440`; schema-only branch `br-calm-wave-bb9lemtg`, named `arena-v4-staging-20261216`.
- The former **2026-12-23 18:00 UTC** branch expiration was removed on December 16 after verifying the free plan; no paid renewal. See ARENA_V4_STAGING_INFRASTRUCTURE.md for retention and quota limits.
- Separate empty database/login `arena_v4_staging` migrated through 0027. Zero users verified before seeding three synthetic test profiles. The durable job queue is in this database.
- Existing Clerk development instance verified; dedicated learner, author and admin test users and one staging organization created. No production Clerk identities changed. Current application author/reviewer permissions use the author allowlist; a separate global admin permission model is not implied.
- Staging Preview variables were created from staging resources only. The original PyLake project shares several Preview/Production variable records; it was not used for this deployment.
- Storage uses the private Neon bucket `arena-v4-staging` on the isolated staging branch, with branch-scoped credentials in Preview-only variables. The existing S3 adapter passed synthetic upload/read/metadata/delete and anonymous-access denial. Direct browser upload remains disabled. Bucket lifetime follows the disposable branch; this is not a backup.
- `APP_ENV=staging`; production and staging execution gates remain closed. Local Linux Docker tests are not a hosted execution worker.
- A static provisioning page bootstrapped Vercel's required first deployment in the staging-only project. Application deployments use Preview; the domain is explicitly assigned to the accepted Preview.
- `.vercelignore` excludes root/backend/frontend environment files, local data, caches and test artifacts. A dry-run upload manifest verified these exclusions before upload.

For future staging releases, use the explicit staging project ID and `--environment preview`, inspect readiness, then assign only `staging-pylake.hellogaurav.me`. Never promote this branch on the original PyLake production project. The branch has Git automatic deployment disabled in vercel.json to prevent unsafe inherited Preview variables in the original project.

Authenticated smoke tests: from frontend, run `node scripts/arena-staging-acceptance.mjs` with `CLERK_SECRET_KEY` injected securely and `ARENA_TEST_ACCOUNTS_FILE` pointing to an ignored JSON map of learner/author/admin IDs and organization IDs. No secrets are command-line arguments. The script uses Clerk's supported short-lived test sign-in tickets and real API responses. It intentionally expects execution to remain disabled and cannot certify grading or worker readiness.

For the current controlled-execution Preview (`dpl_9sd1xDrRua3Rh9XLkh43Pu6JLCsL`), use `arena-staging-execution.mjs`, `arena-staging-boundaries.mjs`, and the bounded `arena-staging-load.mjs` instead of the disabled-execution baseline. The shared client reads dedicated identities from ignored `backend/.test-tmp/staging-users.json` and requires an injected Clerk test secret. `arena-staging-recovery.mjs` deliberately kills and restarts the named local staging worker; run it only during an acceptance window with no unrelated queued work. See ARENA_V4_STAGING_WORKER.md for isolation, admission and rollback details.
