# Engineering Arena implementation status

2026-12-17 recovery: Docker Desktop starts under bounded WSL2 resources. Approved cache pruning reclaimed 24.52 GB inside Docker; all nine original container identities/images/mounts and 21 original volumes are preserved. Fresh synthetic PostgreSQL dump/restore passed for 57 tables with exact rows, schema-object counts and restored append-only guards; the actual local database archive also restored into a new isolated volume with all 25 tables/rows matching. Live sandbox isolation passed. The strict mission matrix passed 102 definitions with zero failures. Host free-space target and supported disk migration remain unresolved. The staging controller stays stopped during storage maintenance. Previously passing regression/load results remain dated evidence, not current worker readiness. See ARENA_V4_STORAGE_RECOVERY.md.

## Controlled staging execution — 2026-12-16 follow-up

The separate staging Preview now runs two verified SQL missions for the three dedicated test identities through an isolated local Linux worker. Real browser Run Code, Run Tests and Submit Solution, persisted scores/XP, replay, cancellation and cross-account denial passed. Actual worker SIGKILL/restart reclaimed an expired lease without duplicate submission evidence. The staging Neon branch's December 23 expiration was removed on the verified free plan.

Production remains untouched and execution-disabled. Final all-container regression passed 889 tests with one live-provider skip and zero failures. Bounded two-client load completed 30/30 public runs without failures at 3.93 jobs/minute; end-to-end p95 was 32.978 seconds. Author validation/publication requires a durable worker workflow and stays disabled. Full 102-mission edge-case acceptance, independent security review, dedicated hosting and backup/restore acceptance remain release gates. See the V4 test report for current evidence; the checkpoints below are historical.

## V4 local candidate â€” 2026-12-16

### 2026-12-16 local recovery checkpoint

- Docker Desktop Linux engine was diagnosed and started successfully. WSL2
  reports Ubuntu and docker-desktop distributions; the Docker context
  `desktop-linux` is responsive.
- Current full backend regression passed: 868 tests collected, 858 passed and
  10 skipped, with no failures/errors.
- Frontend regression passed: 83 tests across 27 files.
- Frontend production build, TypeScript, and route generation passed.
- Live SQL sandbox matrix passed 3 tests using the digest-pinned
  `pylake-arena-sql-v4@sha256:17a7048ebe28d73867f126f477fdeab9be9a97c71777e3229d9f6e56546a6d5b`
  image and the reviewed Moby seccomp profile.
- Live m060/Parquet matrix passed 16 tests using the digest-pinned
  `pylake-arena-parquet-dev@sha256:cbbdd6a1c323ff123b07870dbca105aedcdef021506ee6775db83172783530fd`
  image and the same reviewed profile.
- Disposable PostgreSQL verification passed after the host exhausted C:
  storage was diagnosed. Temporary installer/download directories were moved
  reversibly to D:, Docker was stopped and restarted, and the test image built
  successfully. Alembic upgraded an empty disposable database through 0027;
  rollback/re-upgrade and the 0027 Passport/appeal immutability guards passed.
- The secret-safe mission matrix covers all 102 built-in mission definitions:
  reference replay, incorrect answer, empty answer and syntax-error cases
  have 0 matrix failures.
- Exact-reference browser-bundle audit passed after production build.
- Opt-in SQL/Parquet container suites passed 43 tests.
- Superseding staging evidence: the existing Clerk development key is valid. Three dedicated test identities, staging organization and separate empty Neon database are configured. Real browser catalog and role smoke checks pass; full execution acceptance remains gated.

See [V4 implementation status](ARENA_V4_IMPLEMENTATION_STATUS.md) and
[V4 test report](ARENA_V4_TEST_REPORT.md). Execution fencing, isolated SQL,
private grading candidate and workbench improvements are implemented locally.
A separate staging project/database is being configured. Production remains
unchanged and execution-disabled; full V4 and authenticated acceptance are incomplete.


## Production schema recovery â€” 2026-12-06

After the merged `main` deployment, the public catalog returned HTTP 500 while
health returned 200. Read-only inspection of the Vercel marketplace Neon
project's production `main` branch found Alembic `20261204_0022` and no
`arena_mission_selections` table. The deployed catalog queries that table, so
schema drift explains the failure. Vercel request logs were unavailable through
the current connected tool surface; the missing table and recovery were
verified directly.

The exact production database was cloned to expiring Neon branch
`arena-migration-0027-verify-20261206` (expires 2026-12-07 18:00 UTC). Alembic
upgraded that copy through `20261206_0027` using the direct, non-pooled
connection. Row counts for users (3), mission versions (2), attempts (3), and
submissions (0) were unchanged. A separate pre-migration recovery branch,
`arena-pre-0027-backup-20261206` (expires 2026-12-13 18:00 UTC), was verified
at revision 0022 with the same counts.

The production `main` database then upgraded through 0027 using the same
verified Alembic path. Post-upgrade revision and preservation counts matched.
Read-only production checks returned HTTP 200 for health, the public Arena
catalog, catalog pagination, and catalog search. The catalog reported 102
missions (100 V3 development definitions plus two V1). This repairs catalog
availability, **not** the production execution release gate. The independent
worker/security review and authenticated Clerk browser acceptance remain open;
production evaluation remains disabled.

## Arena V3 lab release audit â€” 2026-12-06

Explicit lab release now records `CLEANUP_FAILED` if the physical cleanup
adapter raises, returns a safe `LabCleanupFailed` error, and retains the active
lease and quota. The worker caller must commit the failure audit event; retry
may close the same lease after cleanup succeeds. The six broker tests and 20
isolated-runtime tests passed together (26 total). The post-change
source-pinned full backend regression passed: 849 collected, 841 passed,
eight skipped, zero failures. This does not provide a production worker or
satisfy the independent sandbox review gate.

## Arena V3 sandbox cleanup hardening â€” 2026-12-06

The isolated Docker runtime now attempts forced container removal even when
stopping the Docker client raises an OS error. It fails closed in that case.
When removal does not confirm cleanup, the runtime makes at most two bounded
all-state absence checks; a transient Docker timeout can recover only after
absence is actually verified. Audit callbacks record a cleanup retry or client
stop failure without learner SQL, fixtures, or container stderr. Two new
contract tests cover these paths; all 20 isolated-runtime tests passed.

The opt-in Parquet and Hard SQL suites passed together against the current
repository source: 23 tests, zero failures. The full backend run from the
required `backend` working directory collected **849 tests: 841 passed, eight
skipped, zero failures**. The disposable Python environment also contains an
installed app copy, so this run explicitly put the repository checkout first
on `sys.path`; the previous 847-test result did not establish that source
selection. The first source-pinned attempt from the repository root exposed
Alembic configuration failures caused by its working directory. The same
migration test and the full suite passed from `backend`.

The earlier combined-load Docker cleanup failure has not been reproduced.
Its exact daemon cause remains unknown, and one successful retry does not
close the production reliability review. Production execution remains gated
on independent worker/security review and authorized Clerk browser acceptance.

## Arena V3 100-mission development checkpoint â€” 2026-12-06

The development catalog now contains **100/100 new roadmap missions** (30 Easy,
40 Medium, 30 Hard) plus the two preserved V1 missions. The 13 final Hard
missions use bounded, typed JSON incident and capstone simulations with seeded
protected fixtures. Six extend `hard-pipeline-v1`; seven use the new exact
`hard-capstone-v1` contract. They include public synthetic data, reference
plans, starter plans, five hints, feedback, and 320 XP policies. They do not
execute arbitrary learner Python, shell, or pipelines. All 13 references scored
100 through registered dispatch. The incident matrix passed 55 content tests
and 12 authenticated integration tests; the capstone matrix passed 74 content
tests and eight registered/API integration tests. These are development
simulations, not proof of a production lab boundary or a full executable
multi-source capstone.

The machine-readable manifest and catalog now record all 100 development
definitions. A manifest consistency test checks unique IDs, evaluator types,
mission content, XP policies, and the private/public serialization boundary.
It found missing explicit XP policy metadata on 32 existing Medium SQL mission
definitions; this has been added without changing their SQL grading or any
stored mission snapshot. The frontend selects JSON editing for capstones and
passed 80 tests, typecheck, lint (one pre-existing warning), and production
build. The final Python 3.12 backend regression collected 847 tests: 839
passed, eight skipped, zero failures or errors. The digest-pinned Hard SQL
container matrix passed 33 isolated reference cases and 22 adversarial cases
across 11 missions under the local seccomp profile. Separate opt-in live
container suites passed 16 Parquet and seven SQL tests. A combined run once
failed closed with 503 when Docker cleanup verification timed out; no Arena
container remained, and the authenticated submit passed on retry. This
intermittent local daemon/cleanup behavior remains a production reliability
review item.

The lab broker now rejects production reservations before database writes and
sweeps labs whose attempts have ended. Failed physical cleanup retains the
quota and records an audit event. Six broker tests passed. The production
execution gate remains closed; the independent worker/security review and
authorized Clerk browser acceptance remain outstanding. Disposable PostgreSQL
verified upgrade, guarded downgrade, rollback, re-upgrade, and evidence
triggers through revision 0027 on this checkpoint; this slice adds no migration.

An owner-scoped evaluation report now reads the latest immutable submission,
its historical mission version, public feedback and criteria, assistance flag,
fingerprint, and actual XP ledger amount. It returns 409 before a graded
submission and 404 for another learner. The workbench can display this report
after grading. Autopilot turn messages now receive ordered timestamps to avoid
a random UUID sorting a same-tick user/assistant pair out of order. Targeted
backend and frontend tests passed, followed by the full backend regression.
The initial full backend run used a Python 3.14 virtualenv whose Polars 2.2.0
native module could not load; that failure is recorded as environment failure,
not a passing regression. A disposable Python 3.12 environment with Polars
1.35.2 and SQLAlchemy 2.1.9 supplied the passing verification run.

Next: investigate the combined-load Docker cleanup timeout, obtain an
independent sandbox review and authorized Clerk browser acceptance, then
re-evaluate the production release gates.

## Arena V3 continuation â€” 2026-12-06

The development catalog contains **87/100 new missions**: all 30 Easy and 40
Medium, six Hard bounded JSON simulations (h076, h077, h078, h080, h087,
h091), and 11 Hard SQL missions on the development-only isolated evaluator. The
two original missions remain runnable. m060 uses the registered
`parquet-artifact-v1` contract, a real Parquet worker, a pinned development
image and checked-in seccomp profile. Its 16 real-container tests passed;
the combined isolation suite passed 31 tests. Public runs award no XP, and
historical `sql-result-v2` grading remains version-pinned. Eleven additional
Hard SQL missions passed standalone and real-container matrices. Seventeen of
the 30 Hard definitions are development-published; 13 remain unimplemented.
The digest-pinned SQL worker passed 33 public/seeded reference cases and 22
hardcoded-answer adversarial cases, then the registered `isolated-sql-v1`
contract passed all 11 reference and all 11 hardcoded submissions in real
containers. An authenticated TestClient journey verified one-time XP; missing
worker configuration returns 503 with no XP. A real invalid-column test returns
a sanitized learner input error, and a cleanup race verifies container absence
before success. Production security review is pending.
The development worker recipe and production boundary are documented in
[HARD_SQL_ISOLATED_WORKER.md](HARD_SQL_ISOLATED_WORKER.md).

Docker Desktop's Linux engine was safely started without deleting resources.
Disposable PostgreSQL upgraded through **0027**, ran 32 Arena tests, completed
empty-schema downgrade/re-upgrade, rejected historical selection downgrade,
and verified 0027 Passport/appeal immutability, revocation, and downgrade
guards against actual PostgreSQL rows.
Passport sharing is explicit, revocable, expiring and backed by persisted
evaluation evidence. Appeals preserve immutable grades and require an
independent reviewer. The API and frontend routes are integrated.

The durable evaluation queue now renews fenced worker leases during long
evaluations; targeted queue tests pass. Production execution, author approval
and production Hard SQL execution remain closed pending independent worker review.
Authenticated Clerk browser acceptance is unavailable because no authorized
test credentials or session are configured. Frontend tests (79), typecheck,
lint, and production build pass. Full backend regression on the six-Hard-mission
commit collected **684 tests**, with zero failures/errors and six skips. The
isolated SQL commit collected **691 tests**, with zero failures/errors and seven
skips. The final run on `8b8ee6b` collected **694 tests**, with zero
failures/errors and eight skips (including opt-in live-container cases).

Next eligible work: implement the remaining 13 Hard missions and their safe
evaluator families, review the dedicated worker and lab broker for production,
then complete real Clerk browser acceptance and operational release gates.

## Verified competition and career continuation â€” 2026-12-06

The development catalog remains at **69/70 Easy and Medium additions** (30
Easy, 39 Medium). The remaining m060 Parquet mission has a candidate isolated
artifact evaluator and worker recipe in `3adf58e`, but has no catalog, registry,
API, or XP hook. Its local tests passed (11 passed, 1 real-container test
skipped); the container, image, and adversarial boundary cannot be verified
while the Docker Linux daemon is unavailable. All 30 Hard missions remain
unpublished. The manifest continues to describe only runnable missions.

Migration **0026** adds immutable competition definitions and owner-scoped,
append-only enrollments. An allowlisted author can create a development
competition against a pinned published mission version. Authenticated users
can enroll and view pseudonymous rankings. Rankings count only passing,
100-point, unassisted submissions from attempts started after enrollment,
within the competition window, on the pinned evaluator version. The new
`/arena/competitions` page displays actual counts and an honest empty state.
Creation remains disabled in production. Five focused competition/migration
tests and an authenticated API integration test passed.

The owner-scoped `/arena/career` endpoint and page now show internal practice
pathways with actual evidence counts, unmet criteria, skill coverage, and a
next published mission. Passing versioned submissions are deduplicated by
mission; assistance remains visible. The UI explicitly disclaims employment
or certification claims. Four focused backend tests and two frontend tests
passed. The Academy mentor and portfolio remain available.

The final backend regression including career and competition passed **529
tests, with 2 skips** (real Parquet container and opt-in live AI provider);
the JUnit evidence is recorded in [the test report](ARENA_V3_TEST_REPORT.md).
Frontend regression passed **70 tests** across 24 files; typecheck, lint, and
production build passed with the two new pages. SQLite
migration 0026 upgrade/downgrade/re-upgrade passed. Disposable PostgreSQL
verification through 0026 was attempted with
`backend/scripts/verify_arena_postgres.py` and failed before database startup:
the Docker Linux daemon pipe `npipe:////./pipe/dockerDesktopLinuxEngine` does
not exist. This is not PostgreSQL acceptance evidence. Clerk browser
acceptance and real-container isolation tests remain open. Production Arena
execution and author approval stay disabled.

Next eligible work: verify the m060 image/profile and adversarial container
behavior on a dedicated worker host, then integrate and test its mission
matrix; independently review the worker isolation before Hard missions or
production execution. Authenticated Clerk browser and PostgreSQL checks must
run in authorized environments.

## Phase 2 mission content and Phase 3 groundwork â€” 2026-12-05

From baseline `9e24b06`, the development catalog now contains 30 Easy and 39
Medium additions, plus the two unchanged V1 missions (71 runnable development
definitions). The 62 SQL additions have a catalog-matched business brief,
public synthetic schema and example, starter SQL, private reference SQL, two
seed-versioned protected cases, five progressive hints, XP policy, and safe
criterion-specific feedback. Six further Medium missions use typed JSON
configuration and deterministic simulation of model materialization, retry,
partition, bronze ingestion, idempotent batch, and scheduling behavior. Their
mission-specific reference configurations and fixtures stay server-side. The
published IDs and test states are recorded in
[the mission manifest](ARENA_V3_MISSION_MANIFEST.json). The remaining Medium
brief (m060 Parquet artifact) remains unpublished. All 30 Hard missions remain
unpublished.

The `sql-result-v2` implementation now accepts mission-owned multi-table
fixtures, enforces strict input and result schemas, registers exact
type/version pairs without replacement, measures runtime, and reports XP from
the actual ledger insertion. The V1 generator paths and stored evidence remain
unchanged. Bad evaluator or generator versions fail closed. Public payloads
exclude private rows, expected results, reference SQL, and hints. The Arena
page displays multi-table schemas and mission starter SQL. An owner-scoped
portfolio lists only passing versioned submissions; dashboard skill coverage
and achievements derive from persisted XP and passing evidence. The
competition leaderboard remains unavailable.

The exact `pipeline-config-v1` evaluator validates bounded JSON against strict
mission-specific schemas, simulates public and two seeded protected fixture
sets, checks typed outcomes, and rejects unknown evaluator versions. Existing
attempt text storage is reused without a migration; new built-in snapshots pin
their declared evaluator version. The editor selects JSON for these missions.
An owner-scoped Academy mentor endpoint uses only published mission content and
an Academy lesson; it never sends learner SQL or grading secrets to an AI
provider. Production uses a static course guide, and the UI links to the lesson.
The `query-performance-v1` mission compares public and seeded protected
results, then measures actual DuckDB rows scanned in a bounded child process
against an inherited baseline. Its 60% per-fixture scan budget has a DuckDB
2.0.1 runtime guard and is development-only.

Additive migration 0025 introduces durable, owner-scoped lab leases and
append-only lifecycle events. The candidate digest-pinned Docker runner sets
non-root identity, network denial, read-only root filesystem, bounded scratch,
CPU/memory/pid limits, no capabilities, timeout/cancellation, and cleanup.
Its adapter is **not wired into production execution**. The existing production
gate stays closed until the isolated host, actual container adversarial tests,
PostgreSQL acceptance, and independent security review are complete.
Security review fixed Docker credential inheritance, result validation, and
SQLite quota locking in `4ddf78b`; 19 targeted tests passed. The runtime is
still unwired and has no real-container evidence.

Changed areas: `backend/app/arena/{catalog,easy_missions,medium_missions,
evaluator,sql_worker,router,jobs,models,lab_broker,isolated_runtime}.py`,
`backend/arena_sandbox/`, Alembic `20261205_0025`, Arena tests, the Arena page,
mission catalog/manifest, evaluation specification, release checklist, and
this tracker. No prior mission version, attempt, submission, or XP record was
rewritten.

Verification so far: all 30 Easy and 39 Medium references passed the actual
evaluator with fixed seeds; hardcoded public outputs and incorrect submissions
failed as expected for SQL missions, and invalid/adversarial configurations
failed for the six JSON missions. Reproducibility and seed variation passed
the per-mission matrices. The combined Arena regression passed after fixing an append-only
submission update exposed by the XP outcome change. The isolated runtime
unit/SQLite migration checks passed, including 0025 downgrade/re-upgrade.
Full backend/frontend regressions for the new six-mission slice are being run and
are recorded in [the test report](ARENA_V3_TEST_REPORT.md). `docker info`
cannot reach `npipe:////./pipe/dockerDesktopLinuxEngine`; disposable
PostgreSQL verification through 0025 and live isolation tests are unverified.
Authenticated Clerk browser acceptance is also pending. Next: add the isolated
Parquet artifact evaluator when its worker can be verified; production Hard
labs wait on the reviewed isolation boundary.

## Phase 1 authoring continuation â€” 2026-12-05

Added `/arena/authoring`, backed by the allowlisted authoring API, with a
working definition editor, own drafts, independent review queue, explicit
draft/review/approved/published states, validation errors, and published-version
history. A new audited selection API lets an authorized author select an earlier
published version for **new** attempts. Existing attempts, submissions, XP, and
immutable version definitions are preserved. Concurrent selection uses a
compare-and-swap version check; one of two competing requests succeeds.

Changed areas: `backend/app/arena/{authoring,evaluator,jobs,models,router,versioning}.py`,
`backend/alembic/versions/20261205_0024_arena_selection.py`,
`backend/scripts/arena_postgres_checks.py`, `backend/tests/test_arena_integrity.py`,
`frontend/app/arena/authoring/*`, `frontend/app/arena/{page,arena.test}.tsx`,
`frontend/app/arena/arena.module.css`, `README.md`, and Arena API, deployment,
authoring, roadmap, release, and test documentation. Migration 0024
adds only a mutable active-version pointer and append-only selection events;
its downgrade refuses to discard populated selection history. The frozen 0021
seed and historical data are unchanged.

Phase 2 continuation: the live SQL evaluator now resolves an exact evaluator
type/version pair, checks bounded input and typed output, and fails closed for
unknown versions or inconsistent grading. The two frozen V1 missions retain
replay compatibility. This registry is used by direct API practice and queued
worker evaluation. Other evaluator families and the 70 planned Easy/Medium
missions remain outstanding.

Independent Phase 4 discovery work: `/api/v1/arena/catalog` now serves
searchable, filtered, paginated public mission metadata without account or
private grading fields. The mission board uses this endpoint for search and
pagination while the existing account-scoped mission API retains progress and
attempt state. Targeted backend catalog and frontend page tests passed.

Verification: targeted integrity tests passed, including concurrent selection,
SQLite migration/trigger guards, private serialization, and attempt pinning.
Frontend: 65 Vitest tests passed; TypeScript, production build, and lint passed
(one existing pipeline graph warning). Ruff and `git diff --check` passed.
The full backend suite passed after registry/catalog integration (211 passed,
1 skipped); targeted migration and selection checks added afterward also passed.
The post-registry Arena suite passed (34 tests); see the current
[test report](ARENA_V3_TEST_REPORT.md) for the final result.

Remaining Phase 1 gate: production review/publishing still returns 503 until
reference SQL runs in a reviewed isolated worker. Docker Linux daemon is
unavailable in this workspace, so migration 0024 has no new disposable
PostgreSQL evidence yet. Authenticated browser acceptance and production
deployment were not performed. The next eligible milestone is the remaining
Phase 2 evaluator/outcome contract and verified Easy/Medium mission content,
starting with `arena-e001` after its reference and adversarial matrix passes.

## Phase A continuation â€” 2026-12-05

The workbench now uses durable evaluation jobs and the Monaco SQL editor. Queue
admission, owner-scoped polling/cancellation, retry leases and stale-worker fencing
are implemented. Compose starts a separate Arena worker. The queue has a hard
200-active-job cap in addition to admission rate limits, and selecting a mission
with pending evaluation keeps the editor locked. README and deployment instructions
include migration 0022 and the worker command.

Verification in this continuation:

- Backend queue/integrity suite: 19 tests passed, including SQLite migration checks.
  After adding the backlog-cap regression, all 8 queue tests passed.
- Frontend full suite: 57 tests passed; after adding the pending-mission regression,
  all 4 Arena page tests passed.
- TypeScript passed; lint passed with the existing pipeline graph dependency warning.
- Compose configuration validation and `git diff --check` passed.

These results do not establish production readiness. PostgreSQL acceptance,
production build and authenticated visual/browser acceptance were not rerun here.
Persistent mission publishing and the remaining Phase A gates are still outstanding.
Earlier sections below are historical snapshots and may describe superseded behavior.

## Release verification â€” 2026-12-04

- Local backend regression: 197 passed, 1 skipped. Ruff undefined-name check passed.
- Frontend: 57 tests passed; lint passed with one existing pipeline graph warning; TypeScript and Next production build passed. Arena test isolation was fixed with per-test cleanup.
- Disposable PostgreSQL 16: migrations through `20261204_0021`, evidence triggers, Arena concurrency tests, guarded downgrade, and re-upgrade passed. No application database was used.
- Existing production at `https://pylake.hellogaurav.me`: home, Academy, Arena, and API health returned 200; anonymous Arena missions returned 401. These are read-only smoke checks of the currently deployed version, not validation of this branch in production.
- Arena V2 remains blocked from production assessment deployment by the gates in [DEPLOYMENT.md](DEPLOYMENT.md).

## V2 audit and implementation manifest â€” 2026-12-04

**Milestone 1 is incomplete. Do not treat Arena as a verified or production-grade assessment.**

| Area | Observed state and remaining work |
|---|---|
| Catalog | Two SQL missions. Fixed protected rows and expected results were replaced by server-generated randomized cases. Their generator is in source control, and this is not a complete anti-cheating boundary; broaden cases and protect grading operations. |
| Attempts | Authenticated and user-scoped, with one reward per mission version. Completed attempts now reject ordinary edits and return the stored result on repeat submission; add atomic concurrency control, immutable submission records, fingerprints, audit events, and database-enforced lifecycle transitions. |
| Versions | Attempts record a version; submission fails closed when the current catalog version differs. The latest evaluation seed is stored privately, but historical mission definitions, generator versions and earlier evaluation runs are not persisted, so long-term replay is not guaranteed. |
| Autosave | Debounced PATCH exists, but does not serialize requests, retry, guard navigation, or reliably report saved state. A failed request now displays an error; implement revisions and robust retry. |
| Execution | Submit is the only evaluation workflow and can award XP. Separate public run, practice tests and protected submission. DuckDB runs in the API process, not a hardened worker; process, network and OS isolation and quotas remain blockers. |
| UI | Single Arena page and textarea. Existing SQL workspace has a reusable Monaco integration. No dedicated Arena routes, incident room, career or passport. |
| Integration | Existing workspace, pipeline, quality, Academy and Copilot services are separate from Arena; their isolated integration requires design and verification. |
| Assessment policy | Hints are recorded by level but rewards do not distinguish assistance. No competitions, credentials, institutions or administrative authoring. |
| Testing and deployment | Existing evaluator and authenticated API tests cover the current small slice. PostgreSQL concurrency, migrations, browser journeys, security review, production build and deployment verification are still required. |

Changes in this slice: remove complete starter solutions, reject edits to completed attempts, return stored results for repeat completed submissions, reject unavailable mission versions, and expose autosave errors. No migration was added. These changes do not solve races between concurrent save and submit requests. Historical test claims below describe the previous slice and are not V2 acceptance evidence.

### Follow-up: generated evaluation cases

- Replaced the two fixed protected datasets with seed-driven synthetic generators. A cryptographically random seed is created for each evaluation and the latest seed is stored on the attempt; neither the seed nor generated data is included in API responses. The seed is sensitive grading data and database access must remain restricted.
- Migration `20261204_0020` adds a nullable seed column. Upgrade passed on a fresh in-memory SQLite database; PostgreSQL and downgrade have not been validated. Downgrading removes stored seeds and therefore loses replay information.
- Targeted Arena tests: 10 passed, including reproducibility, variation and rejection of a solution hardcoded to public rows. `git diff --check` passed. No browser or running-application test was performed in this follow-up.
- The seed and feedback for earlier failed evaluations are overwritten, and generator code is not versioned independently. Concurrency, audit history, protected execution isolation and production migration validation remain blockers.

Updated: 2026-12-03

## Phase 1 â€” Arena Foundation

### Implemented in this slice

- Added the authenticated `/api/v1/arena` API and an `/arena` application route.
- Added an Arena dashboard with account-backed XP, rank, streak, saved attempt count, recent attempts, and a 12-week activity heatmap. Empty skill ratings and competition data are returned as empty/unavailable instead of invented metrics.
- Added two published, versioned, SQL missions: customer retention and duplicate payment audit. Each includes a business brief, schema/data dictionary, requirements, acceptance checks, constraints, progressive hints, synthetic public examples, and protected evaluator rows.
- Added mission discovery, idempotent attempt creation, SQL autosave, submission, progressive hints, surrender, deterministic feedback, and one-time XP rewards.
- Added a responsive SQL workbench using the PyLake visual tokens and account-aware navigation from the landing page and workspace navigation.
- Added migration `20261203_0019` for attempts and XP ledger entries.

### Evaluation and security

- SQL is parsed with the existing PyLake read-only SQL validator.
- Each submission runs in a fresh in-memory DuckDB connection populated only with that mission's synthetic rows. External access and extension loading are disabled before user SQL runs; execution uses one thread, a 128 MB DuckDB memory limit, a three-second interrupt, and a 200-row result cap.
- Public examples and protected fixtures are both evaluated. Reference outcomes and protected rows stay server-side.
- The API authenticates every user route, scopes attempts and progress to the signed-in user, rate limits submissions, and enforces unique reward keys in the database.
- Arbitrary Python, user file uploads, and user-provided pipeline execution are not enabled.

### Verification

- `backend: .venv\\Scripts\\python.exe -m pytest -q --basetemp .pytest-tmp-arena-final -p no:cacheprovider` â€” passed; three existing tests were skipped.
- `backend: .venv\\Scripts\\python.exe -m pytest -q tests/test_arena_evaluation.py --basetemp .pytest-tmp-arena-api -p no:cacheprovider` â€” passed (8 tests), including authenticated lifecycle, reward idempotency, hint gating, and user isolation.
- `backend: Alembic upgrade head` against a fresh in-memory SQLite database â€” passed through `20261203_0019`.
- `frontend: npm.cmd run typecheck` â€” passed.
- `frontend: npm.cmd run build` â€” passed; `/arena` is included as a dynamic route.
- `frontend: npm.cmd run lint` â€” passed with zero errors. One pre-existing warning remains in `components/pipelines/pipeline-graph.tsx`.
- `git diff --check` â€” passed.

### Known limitations and next work

- Mission definitions are version-controlled Python data; mission authoring and version publication are not yet available in the database or an admin UI.
- Phase 1 currently publishes two runnable SQL missions. Three additional tracks are explicitly labelled coming soon and cannot be started.
- The dashboard does not yet have skill ratings, achievements, competitions, institutional rankings, or verified leaderboard data. Those fields remain empty/unavailable.
- The challenge editor is a SQL textarea rather than Monaco; resizable panels, multiple tabs, terminal, and integrated workspace datasets are not part of this slice.
- Hints are deterministic, mission-authored prompts. The existing Copilot is not yet context-wired to Arena attempts.
- No arbitrary Python execution environment exists; the feature remains disabled as required by the security design.

## Remaining phases

| Phase | Status | Main remaining work |
|---|---|---|
| 1. Arena Foundation | Foundation slice complete | Expand mission/version persistence, improve the mission workspace, and add broader catalogue coverage. |
| 2. Core Engineering Experience | Not started | Expand executable mission content and evaluation rubrics; connect real SQL/lakehouse fixtures. |
| 3. Production Engineering | Not started | Isolated incident scenarios, pipeline and quality evaluations, secure execution boundaries. |
| 4. AI and Learning | Not started | Contextual Copilot mentor, Academy mapping, career mode and recommendations. |
| 5. Competitive and Institutional Features | Not started | Verified leaderboards, competitions, faculty assignments, passport and reports. |
| 6. Production Hardening | Not started | Threat review, performance/accessibility checks, deployment and regression evidence. |

The product-wide definition of done has not been met by this foundation slice.
