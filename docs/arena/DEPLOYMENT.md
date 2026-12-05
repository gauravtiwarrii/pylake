# Arena deployment requirements

## Current release gate

Do not deploy Arena V2 as a production assessment platform. Only the foundation
slice is implemented; advanced milestones and authenticated browser acceptance
remain outstanding. No automatic deployment is performed.

## Development / staging preparation

1. Back up the application database. Keep its access private: seeds and grading
   history are sensitive. Confirm the target URL before any migration.
2. Install backend requirements plus `arena-runtime.lock` for deterministic SQL.
3. Run Alembic through `20261204_0022`. `create_all` cannot upgrade existing tables.
   0020 adds the legacy latest seed; 0021 adds draft revisions, version snapshots,
   submissions and audit events plus immutability triggers. Existing attempts and
   XP are retained; historical evidence is not fabricated or backfilled.
   0022 adds durable evaluation jobs; populated job history prevents downgrade.
4. Deploy the frontend and backend save protocol together. Old revisionless saves
   receive 422. Keep read access available during a rollback.
5. Configure real Clerk authentication and explicit CORS origins. Do not disable
   the auth gate for browser testing. Run tests against disposable databases.
6. Start `python -m app.arena.worker` alongside the API for local execution (or use
   the Compose `arena-worker` service). API and worker must share the database.
   Admission allows two pending jobs per user and 200 globally, with at most two
   live worker leases. Claims expire after 60 seconds; jobs stop retrying after
   three claims or ten minutes of age when a worker next examines them.

The development SQL child is allowed only for APP_ENV local/development/test.
Other environments return 503 until a reviewed isolated runtime exists. Do not
set APP_ENV=local to evade that production gate.

## Migration validation

`python scripts/verify_arena_postgres.py` creates a random-named container and
network, uses a randomly generated password, runs migration/concurrency/trigger
tests in Linux, then removes only those disposable resources. It exposes no host
database port and never uses the application database. Docker must be available.
The test image is not a production worker image.

Seed-only downgrade to 0020 is supported. A database with new draft/submission/
audit evidence or additional version definitions refuses downgrade to prevent
data loss. Prefer rolling back application binaries while keeping the additive
schema. Any later archival/erasure procedure requires separate review and backup;
do not drop evidence tables to bypass the guard.

## Production worker requirements

Provide isolated non-root execution, no network, no application credentials,
read-only root filesystem, bounded temporary storage, CPU/memory/pid limits,
capability/syscall restrictions, global concurrency quotas, durable queue recovery,
expiry/cleanup, structured execution metrics and operational alerts. Review the
broker authorization boundary; never mount a privileged Docker socket into the
API. Add production timeout/cleanup/abuse tests before enabling execution.

Additional release gates: complete browser journey with real Clerk session,
mission authoring protection, accessibility/mobile verification, load testing,
institution RBAC and retention/privacy controls, plus the milestone acceptance
matrix in IMPLEMENTATION_MANIFEST.md.
