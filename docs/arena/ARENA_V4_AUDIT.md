# Arena V4 audit

Audit date: 2026-12-16. Baseline: `4119cdf`. Local implementation branch:
`arena-v4-execution-hardening`. This is an internal audit, not independent
security approval. Historical V3 test counts are not V4 acceptance evidence.

## Observed production behavior

Read-only inspection of the existing authenticated Chrome session at
https://pylake.hellogaurav.me/arena showed 102 catalog missions, persisted
progress, completed historical attempts, and an unsolved API Response Quality
Check with a non-solving `SELECT * ... LIMIT 10` starter. No attempt, submission,
hint or production configuration was changed. The dashboard, explorer and
workbench occupy the same page. Dataset rows are not displayed in the collapsed
schema panel. The catalog says “available” even though execution is gated.

Browser connector access was unavailable; native Chrome inspection could not
capture authenticated network traces. Production database rows, logs, queue
records and worker deployment were not inspected in this audit. Their status
must not be inferred from the visible dashboard or historical documentation.

## Request and evidence path

`frontend/app/arena/page.tsx` loads authenticated missions/dashboard/portfolio
and public catalog search. `arena-draft.ts` serializes revision-bound PATCHes.
Run/tests/submit enqueue an immutable SQL/revision/version/seed snapshot in
`jobs.py`; the separate worker claims it under a global lock. The evaluator
registry selects an exact family/version. Results are polled owner-scoped.
`complete_submission` persists immutable evidence and inserts a unique XP
ledger reward in the finalization transaction. Direct legacy execution APIs
also exist and retain the production gate. Existing Alembic revisions 0019–0027
preserve version snapshots, attempts, submissions, authoring, selections, jobs,
lab leases, competition enrollments and Passport/appeal evidence.

## Confirmed findings and priorities

| Priority / severity | Finding and root cause | Files / acceptance |
|---|---|---|
| P0 / critical release blocker | Production execution deliberately rejects non-development environments. It is not a missing UI compiler. | `jobs.py`, `worker.py`, `evaluator.py`, isolated adapters. Preserve gate; isolated Linux deployment, independent review and authenticated staging acceptance required. |
| P0 / high | A worker could finalize an expired but unreclaimed lease: terminal update checked token/status but not lease deadline. | `jobs.py`. Reject expired results without submission or XP; test expiry without a second worker. |
| P0 / high | Cancellation removed the claim but did not propagate to the container; heartbeat failure likewise did not stop execution. | `jobs.py`, `isolated_runtime.py`. Current claim controls container cancellation and every new fixture; cleanup must finish or fail closed. |
| P0 / high | Published source contains reference SQL/configurations, generators, expected rows and old migration snapshots. Public repository history is compromised for ranked assessments. | Catalog/content modules, tests, frozen migration JSON. Keep historical practice evidence; fresh ranked variants require private assets outside this public repository. |
| P1 / high | Most SQL families still use a host child process, which is not an OS security boundary. | `evaluator.py`, `query_performance.py`. Isolated legacy SQL mode must never fall back to host execution. Performance evaluator remains development-only pending a separately verified adapter. |
| P1 / high | SIGKILL can bypass Python finally cleanup; no durable orphan sweeper was wired to the worker. | `isolated_runtime.py`, `worker.py`. Label bounded-lifetime containers, recover only owned expired containers, fail readiness on unverifiable cleanup. |
| P1 / medium | Sandbox deadlines were collapsed into execution-unavailable; legacy SQL deadlines could become learner grading failures. | `evaluator.py`, `jobs.py`. Persist TIMED_OUT, no authoritative submission/XP on timeouts. |
| P1 / medium | SQL/Parquet public practice metrics contained literal zero runtime. | Isolated adapters. Measure monotonic elapsed execution, never invent memory metrics. |
| P1 / medium | Queue only used QUEUED/RUNNING/SUCCEEDED/FAILED/CANCELLED; worker lacked health/readiness endpoints. | Jobs, worker, frontend polling. Support full V4 lifecycle while retaining historical SUCCEEDED records. |
| P1 / medium | Most generated assessments use two protected fixtures and one public dataset. Typed output names and row equality do not establish all requested type/tolerance/property contracts. | Evaluator families/protected generators. New immutable contracts need expanded adversarial matrices; do not silently rewrite historical versions. |
| P1 / medium | Automatic restoration makes a saved completed solution look like default starter content. | Arena page / draft adoption. Label completed submission, resumed draft and fresh scaffold explicitly. |
| P1 / medium | “Available” missions are presented despite the production gate; simulation/runtime distinctions are incomplete. | Public serialization and workbench. Display execution capability separately from catalog presence. |
| P2 / medium | Single-page layout crowds problem/editor; no stable mission route, visible row preview or complete submission history. | Arena frontend. Dedicated deep links, focus view, dataset table and owner-scoped history without losing draft protocol. |

## Existing controls retained

Authentication and attempt ownership, author subject allowlist, independent
author review, revision/idempotency keys, immutable mission/evaluator evidence,
unique XP rewards, protected-data serialization allowlist, limited AI context,
assistance tracking, consent-based revocable Passport sharing, real-evidence
competition rankings, bounded queue and worker claims. Container command
already denies network, mounts, credentials, capabilities and privilege;
uses non-root identity, read-only root, bounded tmpfs, CPU/memory/PIDs/output,
seccomp and digest pinning. These are controls to test, not production approval.

## Scope still requiring external evidence

Two dedicated staging Clerk accounts, private grading asset repository/service,
production worker infrastructure and firewall isolation, independent review,
actual authenticated staging browser journeys, production backup/migration
verification, monitoring ownership and explicit production approval. The old
pre-migration backup cited by V3 expired on 2026-12-13; it is not a current
rollback plan. No new production infrastructure or paid service is authorized.
