# Autopilot workflow architecture

## From objective to output

A workspace member can request a plan for uploaded data, inspect its dependencies and SQL, edit it, and ask an editor to approve it. For example, “Use our orders dataset. Quarantine missing or nonpositive quantities, deduplicate identical records, calculate regional monthly revenue, and refresh at 09:00 UTC.” Specify what counts as a duplicate, how to handle invalid dates, the revenue calculation, and the business timezone when these decisions matter.

```mermaid
flowchart LR
  UI[Workspace and contextual entry points] --> Session[Private planning session]
  Session --> Context[Workspace metadata and bounded profile]
  Context --> Provider[Configured AI provider]
  Provider --> Parser[Allowlisted actions and native pipeline draft]
  Parser --> Review[Preflight, inspect and revise]
  Review --> Approval[Approve content hash]
  Approval --> Submit[Explicit execution request]
  Submit --> Queue[Pipeline, optional schedule and queued run]
  Queue --> Worker[Existing pipeline worker]
  Worker --> Output[Parquet versions, catalog and lineage]
  Worker --> Logs[Run and step records]
  Logs --> UI
```

## Components and persistence

| Responsibility | Implementation |
| --- | --- |
| Workspace isolation and private sessions | FastAPI membership checks, existing session authentication and CSRF protection. Conversation and message records belong to the requesting user. Plans are workspace resources. |
| Planning | The Autopilot router calls the shared structured-task engine. The versioned contract in `app/ai/prompts.py` describes native operations. Provider errors, usage accounting and rate limits use the existing adapters. A recoverable invalid planning response can cause one additional structured generation attempt when retries are enabled. |
| Context | The shared context builder retrieves authorized metadata and bounded profile summaries. Generated plans store a digest of the minimized context used for generation. A digest identifies the input and cannot reconstruct its contents. |
| Validation and compilation | `app/ai/actions.py` and `app/ai/drafts.py` resolve resources and validate native pipeline steps with the existing graph validator. SQL projection preflight binds against typed empty inputs. The compiler writes ordinary Pipeline and PipelineStep records. |
| Approval | `app/services/autopilot_approval.py` calculates the canonical hash. New plans bind the goal, revision, assumptions, context digest, operation arguments and review text to the plan and workspace. Historical plans retain their earlier hash representation. |
| Submission and monitoring | `app/services/autopilot_execution.py` creates the pipeline, optional schedule, first run, execution link and audit event in one transaction. The approved plan identifies the submission across retries. The worker verifies the original actors and approved definition before starting the linked run. |
| Outputs | `app/services/workflow_materialization.py` binds a direct upstream step as `input_rows`, executes a validated DuckDB query, writes Parquet, and records catalog, version and lineage metadata. A node owns its output. Subsequent scheduled runs create new versions. |
| Presentation | The Autopilot route reuses the workspace shell, Copilot discussion panel and pipeline graph. Selecting a node shows its configuration. The inspector polls persisted run logs and links output datasets and the existing pipeline monitor. |

Migration `20261202_0015` extends existing plans with a revision number, context digest and assumptions. It adds session, revision-snapshot and plan-to-run tables. The run link has a unique plan and a unique run. Editing archives the prior review record and clears approval. On PostgreSQL the migration extends the existing status enum. Downgrading maps rejected plans to cancelled and removes the new workflow metadata.

## Supported workflows

- Start with an uploaded workspace dataset. The existing ingestion path registers the Bronze version.
- Use native source, transform, quality, read-only SQL and materialization steps. A projection materialization takes one direct upstream source or projection, an output name, a Silver or Gold layer, and a read-only query. Use separate projections for valid and quarantined records.
- Bind an approved aggregation to a Silver output to publish Gold results. The standalone SQL action can query authorized workspace relations. Named projection materializations currently support a single upstream relation.
- Submit a single `create_pipeline` action with `queue_run: true` to use the worker. Every actual operation belongs inside its pipeline DAG. Include `schedule: {cron_expression, timezone}` only when the user has reviewed recurrence. The compiler requires a five-field cron and an explicit IANA timezone for this shape.
- Existing manual action lists and create-only plans keep their synchronous execution semantics. The action registry also supports profiling, promotions, transformations, read-only SQL, schedules, trust computation, quality rules and impact simulation.
- A clarification session can record up to 20 turns within the cumulative planning text limit. An ambiguous cleaning request can end with a question and zero plans. The planner receives the clarified conversation on the next turn.

## Lifecycle and API contracts

All paths below are relative to `/api/v1/workspaces/{workspace_id}/ai/autopilot`. Mutations require the normal authenticated session and CSRF token. FastAPI exposes the request and response schemas in the deployment's OpenAPI document.

| Method and path | Behavior |
| --- | --- |
| `GET /context` | Authorized metadata and action names. Accepts optional dataset and table IDs. |
| `POST /sessions`, `GET /sessions`, `GET /sessions/{id}` | Start, list or reopen a private planning conversation. List accepts offset and limit. |
| `POST /sessions/{id}/messages` | Send message, current turn and optional resource selection. Returns clarification or a draft plan ID. A stale turn returns 409. |
| `POST /plans`, `GET /plans`, `GET /plans/{id}` | Generate or manually compose a draft, search history or inspect its contents. History accepts q, status_filter, offset and limit. |
| `PATCH /plans/{id}`, `GET /plans/{id}/revisions` | Submit the expected revision, goal, steps and optional assumptions. Returns a new draft. Revisions are newest first and paginated. |
| `POST /plans/{id}/dry-run` | Pure configuration preflight with per-action findings. Returns data_executed=false. It performs schema binding on empty inputs for projection SQL. |
| `POST /plans/{id}/preview` or `/validate` | Revalidate and persist the review preview and content hash. |
| `POST /plans/{id}/approve` | Editor or higher approves the preview by sending plan_hash. |
| `POST /plans/{id}/reject` | Close an unexecuted plan and record the decision. |
| `POST /plans/{id}/execute` | Submit a reviewed workflow or execute its legacy actions. Workflow retries return the existing submission. result_json contains pipeline_id and run_id. |
| `POST /plans/{id}/cancel`, `GET /plans/{id}/report` | Cancel eligible work or inspect results. Work already inside a step can finish. |
| `GET ../../pipelines/runs/{id}/logs` | Existing workspace pipeline log route, including actual run status, step status, row counts, durations and output metadata. |

Planning sessions report DRAFT, NEEDS_CLARIFICATION or PLANNED. Existing plan clients continue to receive DRAFT, PREVIEWED, APPROVED, RUNNING and terminal statuses, with REJECTED available for explicit rejection. Compilation and first submission are atomic. A plan can be RUNNING while its linked worker run is QUEUED. Only the worker's terminal state confirms execution success. Legacy callers can still create a draft pipeline without submitting a run.

## Deployment and operations

Apply `alembic upgrade head` from the backend before upgrading the API and worker together. Configure both processes with the same database and storage backend. Start the worker with `python -m app.worker`. The frontend uses the existing API origin or deployment reverse proxy. Natural-language generation requires a configured provider. Manual composition and inspection are available in AI-disabled mode. [AI provider setup](AI_COPILOT_SETUP.md)

| Setting | Default purpose |
| --- | --- |
| `WORKFLOW_MAX_ACTIVE_RUNS` | Eight active workspace runs permitted at submission by default. |
| `WORKFLOW_MAX_OUTPUT_ROWS` | Up to 100,000 rows per SQL projection output by default. |
| `WORKFLOW_APPROVAL_TTL_HOURS` | A queued-workflow approval expires after 24 hours before submission by default. |
| `MAX_UPLOAD_SIZE_BYTES`, `SQL_QUERY_TIMEOUT_SECONDS` | Bound input size, projection output bytes, and query time. |
| Existing AI rate, token, context, timeout and retry settings | Bound provider traffic and metadata disclosure. Provider selection follows deployment configuration. |

A queued plan with no progress warrants checking worker health and matching database settings. For a failed node, inspect the real run logs and pipeline diagnosis panel. For a 409 during editing, reload the current revision. Output name collisions require choosing a new name. Schema changes, unsupported data types and missing storage objects can block preflight. Restoring a missing object or editing a plan requires a deliberate operator decision.

## Verification and deployment limits

- Run `python -m pytest` from backend, and `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` from frontend. The retail integration test uses a deterministic provider fixture, a real queue, worker handlers and local Parquet files.
- To check a configured provider, run `tests/test_autopilot_provider_smoke.py` with `PYLAKE_PROVIDER_SMOKE=1`. It sends synthetic metadata and checks the structured response.
- For browser verification, point `REVIEW_API` and `REVIEW_SITE` at disposable local services and run `node scripts/autopilot-review.cjs` from frontend. Start the worker against the disposable database. The script creates an account and workspace, executes an approved plan and captures desktop and mobile screenshots.
- Full-data dry runs, arbitrary external connectors, multi-input SQL materialization, cost forecasting, automatic policy selection and an approval-expiry notification service are outside the current implementation. Projection validation supports the scalar schema types listed in the materialization service. A query can bind successfully and later fail on real values.
- Large outputs and crash recovery across an object upload and a database commit need deployment-specific testing. Database rollback cannot remove an uploaded object after a process crash. The node/run storage key allows a retry to address the same object.
- Plans reference version IDs, source assets and execution IDs through existing lineage records. Those records can feed Data DNA. The retail fixture and worker outcomes can support future Engineering Arena exercises. Challenge authoring, student evaluation and column-level lineage require additional implementation.
