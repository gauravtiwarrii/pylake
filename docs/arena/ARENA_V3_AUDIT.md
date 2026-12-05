# Arena V3 foundation audit

Date: 2026-12-05. This is a repository-state audit, not a production penetration
test or deployment approval.

## Executive summary

Arena has a working authenticated SQL-practice slice with durable attempts,
version snapshots, submissions, XP records, autosave revisions, and queued
evaluation. It is not yet a general mission platform or a production assessment
runtime. Only two missions are published, both use `sql-result-v2`, and
production evaluation intentionally fails closed because the worker is not an
OS-isolated sandbox.

The V3 mission target is 100 additional missions (30 Easy, 40 Medium, 30 Hard).
They are tracked as planned, not implemented, in the
[mission catalog](ARENA_V3_MISSION_CATALOG.md) and
[machine-readable manifest](ARENA_V3_MISSION_MANIFEST.json). No mission is
counted as complete merely because it appears in that catalog.

## Observed implementation

| Area | Current evidence | Finding |
|---|---|---|
| Mission catalog | [catalog.py](../../backend/app/arena/catalog.py), [versioning.py](../../backend/app/arena/versioning.py), [authoring.py](../../backend/app/arena/authoring.py) | Two legacy missions are defined in application code. Persistent SQL drafts, independent review, immutable version publication, and authoring events are now implemented in the backend; no authoring UI exists yet. |
| Evaluation | [evaluator.py](../../backend/app/arena/evaluator.py), [sql_worker.py](../../backend/app/arena/sql_worker.py), [protected_cases.py](../../backend/app/arena/protected_cases.py) | SQL is parsed, restricted to the mission table, and graded against public plus generated or author-defined protected cases. The evaluator is not yet a registry of multiple typed evaluators. |
| Execution boundary | [SECURITY.md](SECURITY.md), [DEPLOYMENT.md](DEPLOYMENT.md) | The child process has reduced environment and DuckDB limits, but shares the host OS identity and lacks OS-enforced CPU, memory, process, and network isolation. Production evaluation is disabled. |
| Persistence | [models.py](../../backend/app/arena/models.py), Alembic revisions `20261204_0019` through `20261205_0023` | Attempts, snapshots, submissions, audit events, rewards, evaluation jobs, author drafts, and append-only authoring events exist. Preserve historical snapshots and evidence. |
| Database creation | [main.py](../../backend/app/main.py), Alembic configuration | Application startup does not create or upgrade schema. Apply validated Alembic migrations explicitly before deploying schema-dependent changes. |
| API and authorization | [router.py](../../backend/app/arena/router.py), [jobs.py](../../backend/app/arena/jobs.py), [authoring.py](../../backend/app/arena/authoring.py) | User-owned attempt and queue operations are implemented. Authoring uses a global server-configured Clerk subject allowlist, empty by default, with separate-author review. Production publication remains unavailable because reference validation uses the development evaluator. |
| Workbench | [page.tsx](../../frontend/app/arena/page.tsx), [arena-editor.tsx](../../frontend/app/arena/arena-editor.tsx), [arena-draft.ts](../../frontend/lib/arena-draft.ts) | Monaco, serialized autosave, run/tests/submit actions, and queued evaluation are present. Reuse these flows rather than replacing them. |
| Product surface | Frontend Arena routes and API schemas | Persistent mission publishing, expanded discovery, incident labs, verified competition features, and a contextual Arena mentor remain incomplete. Empty metrics must remain unavailable rather than fabricated. |
| Historical seed | Alembic `20261204_0021_arena_evidence.py` and `arena_v1_catalog.json` | The V1 seed and evidence protections are historical artifacts; do not edit or rewrite them. |

## Authoring API added in this slice

The authenticated authoring routes are exposed in FastAPI OpenAPI under
`/api/v1/arena/authoring`:

- `GET /drafts` lists the caller's drafts.
- `POST /drafts` creates a bounded SQL mission draft.
- `PATCH /drafts/{draft_id}` updates a draft with an expected revision.
- `POST /drafts/{draft_id}/request-review` freezes edits while review is pending.
- `POST /drafts/{draft_id}/review` requires a different allowlisted author and
  validates the private reference solution against public and protected cases.
- `POST /drafts/{draft_id}/publish` creates a new immutable mission version.

The current authoring evaluator supports only `sql-result-v2`. Review and
publication fail closed outside local/development/test until the author
validation runtime is reviewed. There is no authoring UI or rollback endpoint.

## Verification baseline

- Backend: `python -m pytest -q --basetemp <unique-dir> -p no:cacheprovider`
  passed with 208 passed and 1 skipped (209 collected) on 2026-12-05, including
  the startup migration-boundary regression.
- The run emitted existing Pydantic/Starlette/Alembic deprecation or usage
  warnings; no test failed.
- Frontend: 60 tests, typecheck, lint, and production build passed on
  2026-12-05. ESLint reported one existing warning in
  `components/pipelines/pipeline-graph.tsx`.
- PostgreSQL disposable verification passed after migration 0023: full migration,
  evidence trigger, Arena integrity/jobs tests, guarded downgrade, and re-upgrade.
  The verifier used only a disposable container/network.
- No production deployment or production evaluation was performed or approved.

## Decisions and constraints

1. Keep production evaluation disabled until a separately reviewed worker
   provides OS-enforced isolation and operational limits.
2. Keep the implemented fail-closed, server-configured global author allowlist.
   The default authorizes nobody. Do not infer global author privileges from
   workspace roles or client-supplied flags.
3. Keep mission definitions immutable by version. Attempts and evidence must
   continue to reference the exact mission and evaluator versions used.
4. Preserve existing attempts, XP, snapshots, submissions, and audit events.
   New migrations must be additive and downgrade guards must prevent evidence
   loss.
5. Keep the 100-mission target separate from the current published catalog until
   each mission satisfies its verification matrix.

## Exit gates

The V3 release remains blocked on authoring UI, multiple evaluator types,
verified mission content, isolated incident/lab execution, accurate
user-facing feature states, security and performance checks, and browser
acceptance. See the
[release checklist](ARENA_V3_RELEASE_CHECKLIST.md).
