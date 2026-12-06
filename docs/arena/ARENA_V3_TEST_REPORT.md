# Arena V3 test report

## Production schema recovery — 2026-12-06

- Production Neon `main` was at Alembic `20261204_0022` and lacked
  `arena_mission_selections`; the deployed public catalog returned HTTP 500.
- A production-derived, expiring Neon branch upgraded from 0022 through 0027
  with Alembic on a direct connection. Existing row counts were preserved:
  users 3, mission versions 2, attempts 3, submissions 0.
- A separate pre-migration recovery branch retained revision 0022 and those
  counts. Production then upgraded through 0027 with matching post-upgrade
  counts; `arena_mission_selections` exists and is initially empty.
- Read-only production HTTP checks: health 200, catalog 200, paginated catalog
  200, and searched catalog 200. Catalog reports 102 mission definitions.
  Authenticated Clerk browser and production sandbox reviews were not run.

## Lab release audit continuation — 2026-12-06

- Explicit lab release now persists a safe `CLEANUP_FAILED` audit event after
  physical cleanup failure and retains the active lease and quota. The six
  broker tests and 20 isolated-runtime tests passed together (26 total).
- The post-change source-pinned full backend regression passed: 849 collected,
  841 passed, eight skipped, zero failures. Changed-file Ruff and
  `git diff --check` passed.

## Sandbox cleanup continuation — 2026-12-06

- Twenty isolated-runtime contract tests passed, including two new cases for
  a Docker client kill error and a cleanup timeout followed by verified
  absence. The runtime now attempts forced container removal after a client
  kill error and bounds absence verification to two checks.
- The combined opt-in Parquet and Hard SQL suites passed **23/23** against the
  repository source and digest-pinned local images. This did not reproduce the
  earlier intermittent cleanup 503; its daemon cause remains unconfirmed.
- The source-pinned full backend suite, launched from `backend`, collected
  **849 tests: 841 passed, eight skipped, zero failures**. Python imported the
  current checkout ahead of the disposable environment's installed app copy.
  An initial attempt from the repository root failed in Alembic tests because
  that working directory lacks the expected `alembic.ini`; rerunning from
  `backend` passed. Frontend and PostgreSQL results below are from the prior
  checkpoint; this continuation changed neither frontend nor migrations.

## 100-mission development checkpoint — 2026-12-06

- Catalog: 100/100 new missions plus two preserved V1 missions; 30 Easy,
  40 Medium, and 30 Hard. The final 13 Hard missions use deterministic,
  bounded JSON simulations. All 13 reference plans scored 100 through the
  registered evaluator. Six incident missions passed 55 content tests and
  12 authenticated API integration tests. Seven capstone missions passed
  74 content tests and eight registered/API integration tests. A separate
  manifest consistency test passed after adding explicit XP policies to
  32 existing Medium SQL definitions. No historical stored snapshot changed.
- Lab broker: six tests passed, covering production reservation rejection
  before writes, terminal-attempt cleanup, failed-cleanup audit, and quota
  retention. Changed-file Ruff `E4,E7,E9,F` passed.
- Frontend: 80 tests in 27 files passed, including the evidence report view;
  TypeScript, lint (zero errors, one pre-existing warning), and the Next.js
  production build passed with the `hard-capstone-v1` JSON editor selection.
- Disposable PostgreSQL: upgrade through 0027, empty-schema rollback and
  re-upgrade, immutable evidence triggers, historical selection downgrade guard,
  and 0027 consent/appeal triggers and downgrade guard passed. This slice adds
  no migration.
- Current-checkpoint digest-pinned Hard SQL container matrix: 11 missions,
  33 isolated reference cases, and 22 adversarial public/private cases passed
  under the local seccomp profile. This does not approve production execution.
- Opt-in live-container suites: 16 Parquet tests and seven isolated SQL tests
  passed when run separately against digest-pinned local images. A combined run
  once returned 503 on an authenticated SQL submit because Docker cleanup could
  not be verified within its deadline; no Arena container remained afterward,
  and the submit passed on retry. The runtime failed closed. The opt-in tests
  now isolate the unavailable-runtime case from configured live-container
  cases and expect the safe malformed-Parquet rejection category.
- The first full backend run failed because the existing Python 3.14 virtualenv
  could not load the Polars 2.2.0 native module; this cascaded through dataset
  tests. A new Python 3.12 environment with working Polars 1.35.2 cleared all
  11 Academy tests. Its first full run had one Autopilot transcript ordering
  failure; the same-tick user/assistant ordering defect was fixed and the
  targeted test passed. The final full backend run collected **847 tests: 839
  passed, eight skipped, zero failures or errors** (JUnit XML retained locally
  as `.pytest-arena-v3-final-312.xml`). The owner-scoped evaluation report
  passed targeted backend and frontend tests, including its latest-revision
  query after the full suite was started. Changed-file Ruff and backend
  undefined-name checks passed; `git diff --check` passed.
  Real Clerk browser acceptance still lacks an authorized test session.
  Production execution and the independent sandbox review remain closed.

## Phase 2 completion and Phase 3 development — 2026-12-06

- Development catalog: **87/100** new missions (30 Easy, 40 Medium, six Hard
  declarative simulations, 11 isolated Hard SQL missions). Production Hard SQL
  execution remains disabled pending independent security review.
- The 11 Hard SQL definitions passed an opt-in real-container
  candidate check: **33** public/seeded reference cases and **22** public
  hardcoded-answer adversarial cases. The SQL image was locally built from a
  digest-pinned Python base and inspected as
  `pylake-arena-sql-dev@sha256:f3212f8e71549bdaf10987dcf50e20cb8e3fcf9a9077c43a600cdb02ad9848ae`.
  The reproducible verifier is `backend/scripts/verify_hard_sql_container.py`.
  The registered `isolated-sql-v1` evaluator then passed all 11 reference
  submissions (score 100) and all 11 hardcoded submissions (score 70,
  protected cases false) in real containers. An opt-in HTTP submission passed
  one-time XP and exact evaluator version checks. The production security gate
  remains closed.
- The isolated SQL evaluator's typed registry, historical version separation,
  missing-image 503 behavior, lease cleanup race, one-time XP, invalid-column
  handling, and deadline mapping passed focused tests. A full backend run on
  the first isolated SQL commit collected 691 tests with zero failures/errors
  and seven skips. The final run on `8b8ee6b` collected **694 tests**, zero
  failures/errors, and eight skips. The opt-in real HTTP and invalid-column
  cases passed separately with the pinned container image.
- m060: 16 opt-in tests passed in a real Linux container using the pinned
  development Parquet image and checked-in Moby seccomp profile. The combined
  isolated-runtime suite passed 31 tests. Checks included non-root identity,
  network denial, read-only root, cgroup CPU/memory/PID limits, no inherited
  credentials, malformed and oversized inputs, cancellation, timeout and
  cleanup. The registered development evaluator and mission snapshot tests
  passed. The registered adapter also passed a live reference submission at
  score 100 with all protected criteria true. Strict JSON and relative-profile
  regression checks passed (14 focused tests); production execution remains
  disabled.
- Migration 0027: disposable PostgreSQL upgrade, 32 Arena tests, empty-schema
  downgrade/re-upgrade, immutable evidence trigger and historical selection
  downgrade guard passed. Passport and appeal triggers rejected mutation and
  deletion of historical evidence, permitted one-way share revocation, and
  blocked downgrade with 0027 records present. The verifier exited zero.
- Passport/appeals: seven focused service and SQLite migration tests passed;
  authenticated HTTP integration passed after strict UUID JSON parsing was
  corrected. Full frontend regression passed 79 tests in 27 files; typecheck,
  lint (zero errors, one existing hook warning) and production build passed.
  Full backend regression on the six-Hard-mission commit collected **684 tests**
  with zero failures/errors and six skips. Two earlier full passes collected
  651 and 657 tests, respectively, with the same zero-failure/six-skip result.
- The configured backend Ruff gate (`F821,F822,F823`) passed. A wider optional
  Ruff scan found 99 pre-existing findings outside the changed Arena files;
  changed Arena files passed targeted `E4,E7,E9,F` checks.
- Six Hard JSON simulations passed the reference, incorrect, hardcoded,
  randomized fixture, replay, typed registry, and authenticated HTTP
  practice/submit checks. The expanded mission matrix passed 66 tests. They
  execute bounded plans only and are published to development. Production
  remains gated.
- No authorized Clerk test session or credentials are configured; real Clerk
  browser acceptance has not run.

## Competition, career, and Parquet candidate continuation — 2026-12-06

- Development mission count: **69/70** new Easy/Medium missions (30 Easy,
  39 Medium). The two V1 missions remain runnable. m060 has an unpublished
  Parquet artifact worker candidate; 11 local tests passed and 1 real-container
  test skipped. The mock-transport and local PyArrow tests do not establish
  container isolation or mission publication readiness.
- Competition infrastructure and migration 0026: five focused tests passed,
  including SQLite upgrade/downgrade/re-upgrade and append-only evidence;
  authenticated list/enrollment/empty ranking integration also passed.
  Career progression: four focused owner-scope/evidence tests passed. The
  combined focused API/evaluator/migration run passed 19 tests, and the
  subsequent combined career/competition run passed 10 tests.
- Frontend: **70 Vitest tests passed in 24 files**. TypeScript, ESLint, and
  Next production build passed, including `/arena/career` and
  `/arena/competitions`. ESLint reported the existing
  `components/pipelines/pipeline-graph.tsx` dependency warning, no errors.
- Disposable PostgreSQL through migration 0026 was attempted twice using
  `backend/scripts/verify_arena_postgres.py`. It failed at Docker network
  creation before database startup. `docker info --format '{{.OSType}}'`
  reported missing `npipe:////./pipe/dockerDesktopLinuxEngine`. PostgreSQL
  migration and live-container security tests remain **unverified**.
- Full backend suite with migration 0026 and career/competition routes:
  **529 passed, 2 skipped, 0 failed, 0 errors** (531 collected; JUnit
  `backend/.pytest-v3-70-final-20261206.xml`, 345.249 seconds). Skips were the
  reviewed Parquet image/seccomp real-container check and the opt-in live AI
  provider smoke. Ruff `E4,E7,E9,F` and `git diff --check` passed.
  Authenticated Clerk browser acceptance
  remains pending because no authorized test session is available. Production
  execution and author approval remain disabled.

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


Report date: 2026-12-06. This report separates executed checks from inherited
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
