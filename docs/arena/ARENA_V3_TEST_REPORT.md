# Arena V3 test report

Report date: 2026-12-05. This report separates executed checks from inherited
baselines and pending release tests.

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
- Rollback-selection tests.
- Lab isolation, cross-tenant denial, resource exhaustion, expiry, and cleanup
  tests.
- Authenticated browser journeys, accessibility/mobile checks, and performance
  measurements.
- Production database migration through 0023 and production deployment; neither
  was performed as part of this verification.
- Production worker security verification; production execution remains
  disabled.

## Acceptance rule

The 100 planned mission rows are not passing tests. Update the manifest only
from actual per-mission test results. A mission becomes verified only after the
full mission-specific matrix in [the evaluation specification](ARENA_V3_EVALUATION_SPEC.md)
passes for its immutable version.
