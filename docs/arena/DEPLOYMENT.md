# Arena deployment requirements

## Current release gate

Arena V3 is in development and is not approved as a production assessment
platform. The backend authoring API supports reviewed SQL mission publication
only where its reference evaluator is available. The runtime still fails closed
outside local/development/test, and authenticated browser acceptance remains
outstanding. No production migration is performed by this guide; a push to the
configured production branch may trigger a platform-managed deployment.

## Production schema recovery on 2026-12-06

The merged Arena deployment initially served health but returned HTTP 500 on
the public catalog. The Vercel marketplace Neon production branch was at
Alembic 0022 and lacked `arena_mission_selections`. A production-derived,
expiring branch successfully upgraded through 0027 with preserved counts. A
separate pre-migration branch retained the 0022 state. The production database
then upgraded through 0027 using a direct connection, preserving all observed
users, mission versions, attempts, and submissions. Health and public catalog
checks returned HTTP 200 afterward. The pre-migration recovery branch expires
2026-12-13 18:00 UTC; restoring it would discard later writes and requires a
separate incident decision. The production execution gate remains closed.

## Development / staging preparation

1. Back up the application database. Keep its access private: seeds and grading
   history are sensitive. Confirm the target URL before any migration.
2. Install backend requirements plus `arena-runtime.lock` for deterministic SQL.
3. Application startup does not create or upgrade the database schema. Apply
   Alembic through `20261206_0027` using the approved migration process.
   0020 adds the legacy latest seed; 0021 adds draft revisions, version snapshots,
   submissions and audit events plus immutability triggers. Existing attempts and
   XP are retained; historical evidence is not fabricated or backfilled.
   0022 adds durable evaluation jobs; populated job history prevents downgrade.
   0023 adds author drafts and append-only authoring events; drafts, events, or
   additional published versions prevent destructive downgrade.
   0024 adds active published-version selections and append-only selection
   events. Populated selections/events prevent downgrade; existing attempts,
   versions, and rewards remain unchanged.
   0025 adds owner-scoped lab leases and append-only lab events; it does not
   change existing attempt or grading records. Validate it on disposable
   PostgreSQL before any production migration approval.
   0026 adds immutable competition definitions and owner-scoped enrollments;
   populated competition history prevents downgrade. 0027 adds consent-based
   Passport shares and append-only assessment appeals and decisions; populated
   consent or appeal history prevents downgrade. Disposable PostgreSQL upgrade,
   guarded downgrade, re-upgrade, and evidence-trigger checks passed through
   0027 on the development checkpoint. This does not verify or migrate the
   production database.
4. Deploy the frontend and backend save protocol together. Old revisionless saves
   receive 422. Keep read access available during a rollback.
5. Configure real Clerk authentication and explicit CORS origins. Do not disable
   the auth gate for browser testing. Run tests against disposable databases.
   Set `ARENA_AUTHOR_IDS` to a comma-separated allowlist of Clerk subject IDs
   only for trusted global Arena authors. It defaults to empty; workspace roles
   do not grant author access.
6. Start `python -m app.arena.worker` alongside the API for local execution (or use
   the Compose `arena-worker` service). API and worker must share the database.
   Admission allows two pending jobs per user and 200 globally, with at most two
   live worker leases. Claims expire after 60 seconds; jobs stop retrying after
   three claims or ten minutes of age when a worker next examines them.

The development SQL child is allowed only for APP_ENV local/development/test.
Other environments return 503 until a reviewed isolated runtime exists. Do not
set APP_ENV=local to evade that production gate.

Author draft creation is non-executing, but independent review validates the
private reference SQL through the same development evaluator. Consequently,
review approval and publishing return 503 in production until a reviewed
isolated author-validation runtime is provided; do not bypass this gate.

The `/arena/authoring` frontend supports bounded SQL definition JSON, draft
revisions, independent review, publication, version history and selection of an
earlier published version for new attempts. The API enforces the author allowlist
for every operation. Version selection is not a production release approval and
does not relax the reference-execution gate.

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
