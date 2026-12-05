# Arena V2 repository audit

Date: 2026-12-04. Baseline: `e37e6a9`.

| Area | Evidence | Finding |
|---|---|---|
| Attempts and evidence | `backend/app/arena/models.py`, `router.py`, migrations 0019–0021 | Revision-checked saves, immutable mission snapshots, submissions and audit events exist. Rewards have unique user/mission/version keys. Preserve this history. |
| Evaluation | `evaluator.py`, `sql_worker.py`, `protected_cases.py` | Read-only SQL runs in a disposable child with restricted environment and time/output limits. API requests still wait for evaluation while holding database locks. Production execution fails closed. |
| Catalog | `catalog.py`, `versioning.py` | Two working missions; immutable definitions are stored, but discovery and publication still depend on Python dictionaries. No administrative publishing workflow. |
| Workbench | `frontend/app/arena/page.tsx`, `lib/arena-draft.ts` | Serialized autosave, conflict recovery and separate run/tests/submit actions exist. Textarea lacks schema suggestions, editor commands, panel controls and historical submission UI. |
| Authentication | `api/dependencies.py`, `core/security.py`, frontend AppShell | Clerk bearer verification and attempt ownership checks exist. Browser review must preserve real authentication. |
| Pipelines | `services/pipeline_engine.py`, `app/worker.py` | Native persistent queue, claims, retry, DAG execution and worker heartbeat exist. Arena has no lab provisioning or resource lifecycle yet. |
| Lakehouse and lineage | `services/lakehouse.py`, `services/lineage.py`, `storage/` | Native materialization, Bronze versions and lineage can be reused. Ordinary workspaces must never be accepted as arbitrary Arena execution targets. |
| Academy | `academy/lab.py`, `router.py`, `certificates.py` | Real synthetic lab provisioning and output verification exist. Certificate privacy controls are a useful precedent, not an Arena passport implementation. |
| AI and Autopilot | `ai/providers.py`, `ai/engine.py`, `api/v1/autopilot.py` | Provider abstraction, usage limits, approval and execution exist. Arena mentor needs a public-data-only context boundary. |
| Healing and impact | `api/v1/healing.py`, `api/v1/impact.py` | Existing workspace-scoped diagnosis and impact endpoints; no deterministic Arena incident clock or recovery evaluator. |
| Deployment | `vercel.json`, `docs/arena/DEPLOYMENT.md` | API/frontend hosted on Vercel; persistent evaluation workers need a separate long-lived process. No reviewed production sandbox exists. |
| Advanced product | Arena models and routes | Competitions, institutions, passports, skill evidence, capstones and Incident Lab are absent. Do not present mock metrics as implemented features. |

## Verification baseline and limits

The previous release recorded 197 backend and 57 frontend tests passing, plus a PostgreSQL disposable migration/concurrency run. Those results apply to the baseline, not subsequent changes.

Browser review was attempted with the actual local app and Clerk authentication. Computer Use initially could not determine the Chrome URL; a later attempt found a minimized window. The browser access host is unavailable. Authenticated visual acceptance remains outstanding until a usable browser session is inspected.

The public repository's grading generators are public knowledge. Random seeds provide variation, not a secret competitive fixture boundary. Ranked evaluation requires private versioned fixtures, access controls and operational review.
