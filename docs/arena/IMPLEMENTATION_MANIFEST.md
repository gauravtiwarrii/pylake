# Arena V2 implementation manifest

Audit date: 2026-12-04. Working tree already contained partial remediation in
catalog, evaluator, models, router, tests, Arena page, status document and migration
0020. Those changes are retained. This manifest records observed capabilities,
not a claim that the full product is complete.

| Milestone | Audited baseline | Acceptance gate / status |
|---|---|---|
| 1 Foundation | Two SQL missions; randomized cases; mutable failed results; racy saves and rewards; no historical definitions | In progress: version snapshots, revision CAS, immutable submission history, assistance evidence, separate run/tests/submit, reliable autosave; tests required |
| 2 Workspace | Single route, textarea, unpaginated mission list; real XP/activity; missing error recovery | Pending M1 validation; reuse existing Monaco and theme tokens; nested routes, panels, explorer and console remain |
| 3 Content | Two evaluators and two missions; three advertised unavailable missions | Pending: 20 independently verified missions, authoring and prerequisite system |
| 4 Incidents | No Arena incident entities, isolated workspaces or recovery evaluation | Pending; existing pipeline/lakehouse services require isolated provisioning and expiry |
| 5 Evaluation | Exact ordered SQL result comparison, bounded DuckDB; syntax-based column checks reject some valid CTEs | Pending multi-type evaluation, rubrics, benchmarking and competency promotion |
| 6 Mentor/career/passport | Static hints only; no Arena evidence credentials | Pending; reuse Copilot providers and Academy certificates with Arena-specific assistance policy |
| 7 Institutions/community | No Arena organization, assignment, competition or admin entities | Pending; requires tenant RBAC and audited publishing/moderation |
| 8 Hardening | API tests, frontend Vitest, Playwright scripts available; no Arena browser journey | Pending security, migration, load, browser, accessibility and deployment gates |

## Repository integration audit

- `backend/app/engines/query_validator.py` supplies read-only SQL parsing and
  external access denial. Arena adds dataset scoping; it must not weaken the
  shared SQL Workspace rules.
- `frontend/components/sql/monaco-sql.tsx` already bundles Monaco locally. Arena
  should reuse it with dynamic loading rather than introduce a second editor.
- `backend/app/services/lakehouse.py` creates Bronze versions and Parquet outputs.
  `pipeline_engine.py` claims queued jobs and executes bounded platform steps.
  These operate on real workspace/storage resources: do not pass ordinary user
  workspace identifiers into a simulation.
- `backend/app/api/v1/trust.py` and `services/trust.py` expose membership-scoped
  quality rules and recorded trust results; reuse these for later isolated labs.
- `backend/app/ai/providers.py` supports configured providers; Arena currently
  has no provider-backed mentor. Do not send stored grading definitions to AI.
- `backend/app/academy/lab.py` demonstrates workspace provisioning and queued
  pipeline verification. Academy routes, tutor and certificate service are
  reusable precedents, not existing Arena integrations.
- `backend/app/api/dependencies.py` verifies Clerk bearer tokens and provisions
  local users. Workspace membership roles exist; no Arena faculty/admin role
  exists. README authentication sections contain historical cookie guidance;
  production code and current auth tests are authoritative.
- SQLAlchemy models and Alembic migrations exist through 0020. Upgrade is
  required: `create_all` does not alter existing tables.
- Frontend uses Next 16, React 19, CSS tokens, Lucide, Recharts and Tailwind.
  Read installed Next documentation before editing frontend behavior.

## Environment findings

- RTK is installed at `C:/Users/gaura/.local/bin/rtk.exe`, but absent from PATH.
- Docker CLI exists; Docker Linux daemon is unavailable at initial inspection.
  PostgreSQL migration/concurrency validation must use another available server
  or be recorded as blocked. Never run migrations against an unknown database.
- Arbitrary Python and terminal execution remain disabled. Current in-process
  DuckDB execution needs isolation; a development subprocess alone is not an
  OS security sandbox. Production execution must fail closed without reviewed
  infrastructure.

Each milestone report in IMPLEMENTATION_STATUS.md must include changed files,
migrations, decisions, executed tests/results, bugs, security limits, deployment
blockers and remaining tasks. Advance milestones only after their gates pass.
