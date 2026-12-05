# Engineering Arena implementation status

## Phase A continuation — 2026-12-05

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

## Release verification — 2026-12-04

- Local backend regression: 197 passed, 1 skipped. Ruff undefined-name check passed.
- Frontend: 57 tests passed; lint passed with one existing pipeline graph warning; TypeScript and Next production build passed. Arena test isolation was fixed with per-test cleanup.
- Disposable PostgreSQL 16: migrations through `20261204_0021`, evidence triggers, Arena concurrency tests, guarded downgrade, and re-upgrade passed. No application database was used.
- Existing production at `https://pylake.hellogaurav.me`: home, Academy, Arena, and API health returned 200; anonymous Arena missions returned 401. These are read-only smoke checks of the currently deployed version, not validation of this branch in production.
- Arena V2 remains blocked from production assessment deployment by the gates in [DEPLOYMENT.md](DEPLOYMENT.md).

## V2 audit and implementation manifest — 2026-12-04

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

## Phase 1 — Arena Foundation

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

- `backend: .venv\\Scripts\\python.exe -m pytest -q --basetemp .pytest-tmp-arena-final -p no:cacheprovider` — passed; three existing tests were skipped.
- `backend: .venv\\Scripts\\python.exe -m pytest -q tests/test_arena_evaluation.py --basetemp .pytest-tmp-arena-api -p no:cacheprovider` — passed (8 tests), including authenticated lifecycle, reward idempotency, hint gating, and user isolation.
- `backend: Alembic upgrade head` against a fresh in-memory SQLite database — passed through `20261203_0019`.
- `frontend: npm.cmd run typecheck` — passed.
- `frontend: npm.cmd run build` — passed; `/arena` is included as a dynamic route.
- `frontend: npm.cmd run lint` — passed with zero errors. One pre-existing warning remains in `components/pipelines/pipeline-graph.tsx`.
- `git diff --check` — passed.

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
