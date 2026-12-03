# Autopilot v1 engineering report

**Release decision, 2 December 2026.** The approved pipeline path runs end to end on a local API, worker, SQLite database and filesystem store. Production sign-off remains open. The branch is `ci/autopilot-gaps-1`. Verification used disposable workspaces and databases.

## Changes and engineering decisions

The initial audit found two execution paths. Autopilot's existing action registry could preview, approve and synchronously create resources. The existing pipeline worker could claim durable runs, track dependencies, apply bounded retries, record node results and run schedules. The implementation connects those paths with an explicit queued-workflow option. Existing create-only actions preserve their original meaning.

| Area | Changes |
| --- | --- |
| Planning and API | `app/api/v1/autopilot.py`, `app/schemas/autopilot.py`, `app/ai/prompts.py`, `app/ai/drafts.py`, `app/ai/actions.py`. Private clarification sessions, versioned planning instructions, a bounded structured-output retry, a context digest, assumptions, schema preflight, editable revisions, rejection and searchable history. |
| Domain and persistence | `models/entities.py`, Alembic revision `20261202_0015`, `services/autopilot_approval.py` and `services/autopilot_execution.py`. Edits archive the previous snapshot. Approval binds reviewed content. A unique execution link and transaction make submission idempotent per approved plan. |
| Worker and storage | `services/pipeline_engine.py`, `services/workflow_materialization.py`, `engines/duckdb_engine.py`, `api/v1/pipelines.py`, `worker.py` and `core/config.py`. Immutable direct-upstream version references, schema-bound SQL projections, new named Silver and Gold datasets, catalog and lineage records, queue limits, cancellation propagation and scheduler wall-clock comparison. |
| Workspace UI | Existing Autopilot page, `WorkflowInspector`, `AutopilotLink`, and the shared API client. Actual DAG inspection, editable assumptions and arguments, previous revisions, worker telemetry, preflight findings, rejection and contextual entries in Data, Lakehouse, SQL, Pipelines and Quality. |
| Reused infrastructure | Existing AI provider adapters and usage records, Copilot streaming panel, database-backed workspace membership roles, Clerk Bearer authentication, graph validator and graph component, DuckDB, Polars, worker, storage adapter, pipeline log APIs and recovery diagnostics. |
| Deployment | Upgrade database, API and worker together. Configure a shared database and object store plus a provider for natural-language planning. API contracts, settings and run commands are in the architecture guide. |

The design keeps private discussion separate from workspace-visible workflow drafts. Plan revisions carry approval history. Approval expiry defaults to 24 hours for a worker submission. The same plan identifies a retried submission even if the caller changes or omits an idempotency header. Streaming discussion uses the existing Copilot. The structured planner returns a complete validated draft or clarification in a single response. [Architecture and API reference](AUTOPILOT_ARCHITECTURE.md)

## Acceptance evidence

| Scenario | Local result |
| --- | --- |
| A. Retail sales | Five source rows included an identical duplicate, a negative quantity and a missing quantity. The integration test read back two valid Silver rows, two quarantine rows and one Gold row with East revenue of 42. It asserted approval and execution audit events, triggered a due schedule, and verified the second Gold version. The planning response was a fixture. The worker, storage, query and data assertions were real. |
| B. Ambiguity | “Clean my data” produced a private clarification turn and zero executable plans. |
| C. Workspace isolation | Tests rejected foreign resources and cross-workspace access to plans and private sessions. Viewer approval and execution checks passed. |
| D. Dangerous SQL | Existing SQL and AI suites exercised unsafe SQL rejection. Projection preflight checks direct dependencies, allowed relations and actual column binding. |
| E. Provider failure | A failing provider produced a safe error without advancing the conversation. Invalid planning output remained bounded. The live-provider smoke test was skipped. |
| F. Revision invalidation | Editing an approved plan produced a new draft. Execution returned 409 until fresh validation and approval. The prior revision retained its approver. |
| G. Worker failure | Removing a source object after approval produced a failed run, a failed source node, a skipped dependent node and a MISSING_SOURCE diagnosis. |
| H. Duplicate submission | Two concurrent requests for the same plan and idempotency key returned the same resource IDs. The database contained one run. |

The browser acceptance script logged in, uploaded a CSV, seeded a manual native DAG, and used the frontend to preview, approve and submit it. A separately running worker processed the job. Chrome displayed real step durations, row counts and dataset links at 1440 px and 390 px widths. Both layouts passed the horizontal-overflow check. [Desktop screenshot](autopilot/desktop.png) · [Mobile screenshot](autopilot/mobile.png)

## Verification results

| Check | Result |
| --- | --- |
| Backend suite | 162 passed, one opt-in live-provider test skipped. |
| Frontend suite | 42 passed across 16 files, including workflow telemetry and revision editing. |
| Backend lint | Repository CI Ruff rules F821, F822 and F823 passed. |
| Frontend lint | Zero errors. The baseline React dependency-array warning remains in pipeline-graph.tsx. |
| TypeScript and production build | Passed. The Next.js build emitted the public, auth and existing workspace routes. |
| Migration | Isolated SQLite upgrade to head, downgrade to base and re-upgrade to head passed. |
| Compose | Configuration validation passed. The Docker engine was unavailable for a container run. |
| Provider | The application configuration reported AI disabled. A separate opt-in provider smoke test is included. |
| Security and logs | The regression suite covers workspace membership, role checks, Bearer authentication, stale approval and repeated execution. Unexpected synchronous action failures now omit exception payloads from logs. This is test evidence for specific controls. |

## Readiness by capability

- **Implemented and verified locally.** Editable and reviewable plans, private clarification, deterministic validation, approval invalidation, duplicate submission protection, queue submission, native DAG execution, versioned Parquet output, schedule refresh, run status, failure diagnosis and desktop/mobile rendering.
- **Implemented and partially verified.** Provider-independent planning, scheduling across IANA timezones, production database locking, storage abstraction and worker recovery. Verification covered fixture providers, UTC recurrence, local storage and SQLite concurrency. Large-scale, daylight-saving, crash and multi-host behavior need staging coverage.
- **Blocked verification.** Live-provider output quality and latency, PostgreSQL migration and locking under load, container startup, and S3-compatible storage end to end.
- **Deferred.** Data DNA can consume existing version and lineage edges. Engineering Arena can reuse deterministic inputs, approval events and measured outputs. Those products remain future milestones.
- **Not implemented.** Full-data dry runs for every operation, arbitrary connector ingestion, multi-input SQL output materialization, column-level lineage, cost forecasts, and a token-streaming structured-plan editor. The implementation also uses compatible existing lifecycle states instead of persisting every intermediate state named in the brief.

**Recommended next milestone.** Repeat scenarios A–H in staging with PostgreSQL, a shared S3-compatible store, the configured real provider and multiple workers. Include worker termination between an upload and its database commit, non-UTC schedule transitions, concurrent refreshes of one output and permission revocation after approval. Use those results to decide production rollout.
