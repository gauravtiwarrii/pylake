# Arena V3 test report

## Typed configuration, mentoring, and measured SQL continuation — 2026-12-05

- Six `pipeline-config-v1` Medium missions (m045, m058, m059, m061, m065,
  m066): 55 focused tests passed, including mutated fields, incorrect and
  hardcoded responses, deterministic seed replay, private-fixture boundaries,
  and public serialization. Exact evaluator dispatch passed for all six;
  authenticated m058 practice/save/submit awarded the ledger-backed 180 XP.
- m070 `query-performance-v1`: 12 focused tests passed. Correct results with
  the inherited casted-date query failed the measured scan budget, while the
  reference passed on two seeded 100,000-row workloads. A DuckDB 2.0.1 guard
  rejects other optimizer versions. The combined registry test passed.
- Academy mentor: four focused owner-scope/context tests passed. Published
  lesson guidance is the production fallback; learner SQL and protected
  grading evidence are excluded from AI context.
- Isolated runtime and broker security fixes: 19 targeted tests passed for
  credential isolation, result validation, cleanup audit, and SQLite quota
  locking. Live Docker adversarial tests remain blocked by the missing Linux
  daemon.
- Frontend: 66 Vitest tests passed in 22 files, including the JSON editor and
  Academy mentor control. TypeScript and Next production build passed. ESLint
  passed with the existing `pipeline-graph.tsx` warning. The updated full
  backend regression is being completed for this continuation.
- m060 Parquet artifact and all 30 Hard missions remain unverified and
  unpublished. No authenticated Clerk browser session or disposable PostgreSQL
  daemon became available.

## Phase 2 content and Phase 3 groundwork continuation — 2026-12-05

- Full backend regression: **420 passed, 1 skipped** (421 collected). This
  includes the 30 Easy and 32 Medium mission matrices, evaluator registration
  and replay, authenticated API lifecycle, Arena queue/integrity tests,
  isolated runtime/broker unit checks, and SQLite migration 0025
  upgrade/downgrade/re-upgrade. The first combined Arena run exposed an
  append-only submission update when adding ledger XP; the write ordering was
  corrected, five focused regressions passed, the combined Arena suite passed,
  and this full backend run passed.
- Mission verification: 30/30 Easy and 32/32 runnable Medium references passed
  the actual evaluator with fixed seeds. Public-answer literals passed the
  public examples but failed protected cases, and representative incorrect
  submissions failed. Repeated seeds reproduced private fixtures; distinct
  seeds varied them. Eight Medium and all 30 Hard missions were not evaluated
  or published.
- Frontend: **65 Vitest tests passed** in 22 files; TypeScript passed; ESLint
  passed with one existing `pipeline-graph.tsx` hook dependency warning; Next
  production build passed and included `/arena` and `/arena/authoring`.
- `git diff --check` and targeted Ruff `E4,E7,E9,F` passed after removal of
  one unused Medium module import found by the first Ruff run.
- Disposable PostgreSQL verification through latest migration 0025 was
  attempted with `scripts/verify_arena_postgres.py`; it failed at Docker
  network creation because the Docker Linux daemon pipe does not exist.
  `docker info` reported
  `npipe:////./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified`.
  This is **not** PostgreSQL migration or isolation acceptance evidence.
- No authorized Clerk browser test credentials are present in the environment.
  Authenticated browser acceptance, accessibility/mobile and load checks, live
  container adversarial tests, and independent security review remain open.


Report date: 2026-12-05. This report separates executed checks from inherited
baselines and pending release tests.

## Phase 1 authoring and version-selection continuation

- Full backend regression after registry and catalog integration: 211 passed,
  1 skipped (27 dependency/deprecation warnings). The subsequently added empty
  0024 downgrade/re-upgrade test and adjusted initial-selection audit value
  passed in targeted reruns.
- Targeted `test_arena_integrity.py` passed, including a new concurrent
  rollback-selection regression: one request selects the earlier published
  version and the competing stale request returns 409. Attempts created before
  the selection retain their exact mission versions. An ordinary account is
  denied authoring access; version history contains no private reference SQL.
- SQLite migration `20261205_0024` upgrades at `head`. Its selection-event
  trigger rejects mutation; populated selection history blocks downgrade. An
  empty selection schema downgrades to 0023 and re-upgrades successfully.
- Frontend Vitest: 65 passed in 22 files. New author-console tests cover
  server-denied access, JSON/server validation errors, and published states.
- TypeScript and Next production build passed, including `/arena/authoring`.
  ESLint passed with the pre-existing pipeline graph dependency warning.
- Ruff undefined-name/unused-import check and `git diff --check` passed.
- Phase 2 SQL registry targeted suite: 34 Arena evaluation, integrity and job
  tests passed after fixing a practice-result variable collision found by the
  first run. The final targeted run had no failures. The new test covers
  deterministic `sql-result-v2` replay, unknown type/version denial, input
  bounds, and rejection of an inconsistent result without leaking its contents.
- Public catalog pagination/search/filter test passed on SQLite; response
  contains no user completion or private grading fields and has a 30-second
  public cache lifetime. Six Arena page tests passed, including mission-board
  search and pagination against the catalog API. Authenticated browser
  acceptance remains open.
- Docker Linux daemon was unavailable, so disposable PostgreSQL validation of
  0024 and its selection trigger was not rerun. Production migration, real
  authenticated browser review, and isolated author-validation remain pending.

## Executed in this audit

| Check | Result | Notes |
|---|---|---|
| Full backend suite | Passed: 208 passed, 1 skipped; 209 collected. | Ran `python -m pytest -q --basetemp <unique-dir> -p no:cacheprovider` from `backend`, including the startup migration-boundary regression. Existing Pydantic, Starlette, Alembic, and Arrow warnings were emitted. |
| Arena regression suites | Passed: 32 tests. | `test_arena_evaluation.py`, `test_arena_integrity.py`, and `test_arena_jobs.py`. |
| Disposable PostgreSQL | Passed. | Full Alembic upgrade through 0023, evidence trigger, Arena integrity/jobs tests, guarded downgrade to 0020, and re-upgrade all completed in the disposable container. |
| Concurrent publication | Passed on SQLite and PostgreSQL test databases. | Two publish requests for the same reviewed draft produce exactly one published version; the competing request receives 409. |
| Startup migration boundary | Passed. | Application lifespan startup is not allowed to call `Base.metadata.create_all`. |
| Mission brief count | Passed: 30 Easy, 40 Medium, 30 Hard entries. | Parsed the user-provided brief without modifying it. |
| Git worktree inspection | No tracked modifications observed before V3 documentation/code work. | Pre-existing untracked pytest temp paths were left untouched; task-created temporary test directories are cleaned separately. |

## Frontend checks

| Check | Result | Notes |
|---|---|---|
| Vitest | Passed: 60 tests in 21 files. | `npm test`. |
| TypeScript | Passed. | `npm run typecheck`. |
| ESLint | Passed with one existing warning. | Warning in `components/pipelines/pipeline-graph.tsx`; no lint errors. |
| Production build | Passed. | `npm run build`. |

## Not yet run

- Full per-mission reference, invalid, adversarial, randomized,
  reproducibility, and version-compatibility matrix for the 100 planned
  additions. The authoring integration test covers one test-only SQL draft,
  not a catalog mission.
- Lab isolation, cross-tenant denial, resource exhaustion, expiry, and cleanup
  tests.
- Authenticated browser journeys, accessibility/mobile checks, and performance
  measurements.
- Production database migration through 0024 and production deployment; neither
  was performed as part of this verification.
- Production worker security verification; production execution remains
  disabled.

## Acceptance rule

The 100 planned mission rows are not passing tests. Update the manifest only
from actual per-mission test results. A mission becomes verified only after the
full mission-specific matrix in [the evaluation specification](ARENA_V3_EVALUATION_SPEC.md)
passes for its immutable version.
