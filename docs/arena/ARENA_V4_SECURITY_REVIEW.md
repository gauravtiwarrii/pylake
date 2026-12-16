# Arena V4 internal security review

2026-12-16. This document is not the required independent review.

## Controlled staging execution evidence

The separate staging Preview admits only three dedicated Clerk test identities and two verified SQL missions. Queue admission requires a recent ONLINE worker heartbeat. Direct API evaluation stays disabled; production is denied regardless of staging flags. Regression coverage includes disabled flags, unauthorized identities, stale heartbeats, unapproved missions, API-process execution and production denial.

The trusted controller runs on the authorized local Docker Desktop Linux engine with staging-only database credentials. Real learner-container assertions verified non-root execution, no network, read-only root, no host socket or credentials, dropped capabilities, seccomp, no-new-privileges and cgroup limits. Actual worker termination and restart reclaimed the lease without creating a submission for the timed-out query.

The trusted controller has Docker daemon administrative access through its socket. This is an explicit trust boundary, not a sandbox property of the controller. Learner containers receive no socket or host mounts. A dedicated reviewed execution host remains a production prerequisite. Author validation/publication remains closed until it has a durable isolated worker workflow.

Fixed locally: expired lease finalization; cancellation propagation into the
sandbox; terminal timeout classification; global capacity reservation during
cancellation; bounded overall job lifetime; V4 orphan cleanup; mentor assistance
laundering; literal zero practice runtime; reference-equivalent starter approval.
Production gates remain in API admission, worker startup and evaluator policies.

The private SQL candidate verifies asset hashes, rejects path traversal and
symlinks, bounds input and keeps references/expected results outside learner
containers. Its public serialization excludes the asset locator. Public
examples never load private assets. Existing public references remain
compromised practice material; they cannot be certified as secret assessments.

Open release risks:

- Docker shares the host kernel; no independent sandbox penetration/load review.
- Host/daemon outages require operator recovery; cleanup cannot be guaranteed
  while the daemon is unavailable. Rootless/stronger runtime evaluation remains.
- Development direct legacy APIs still offer their gated host-process adapter.
  They must never be enabled as a production shortcut.
- The query-performance adapter is deliberately unavailable from the isolated
  worker; arbitrary Python/Pandas/Polars/PySpark execution is not implemented.
- V4 private case banks are finite; row shuffling alone does not create fresh
  data values. Private immutable generators/property checks and complete output
  type contracts remain future work.
- Ranked mentor/editorial restrictions and fresh private mission publication
  are not complete. Do not market current practice competitions as secure ranked
  assessments. No sensitive grading assets were provisioned remotely.
- Three real staging Clerk accounts now pass browser authentication and catalog/author-role smoke tests. Full grading, cross-browser acceptance and a fresh backup restore test remain outstanding.

Preserved controls include server ownership checks, author allowlist and
independent author identity, revision binding, append-only evidence and unique
XP rewards. No historical mission version or production row was edited.

## 2026-12-16 follow-up audit

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | MEDIUM | `backend/app/arena/easy_missions.py:306`, `backend/app/arena/medium_missions.py:71`, `backend/app/arena/hard_sql_missions.py:46`, `backend/app/arena/catalog.py:139` | 306 / 71 / 46 / 139 | Public-source reference solutions and protected fixture logic are available to ranked-assessment attackers | 9/10 |

The finding remains a practice-catalog risk, not a production claim. The 102-mission
public serialization and exact browser-bundle audits pass: public objects contain
no reference/protected keys, and no exact known reference of at least 24 characters
was found in 57 built JavaScript/source-map files. The full independent external
sandbox and ranked-assessment review remains uncompleted.

## Authenticated staging follow-up

Fixed the disabled-environment direct-submission validation path: it could record a zero-score failure before checking runtime availability. Admission now rejects staging/production requests before grading or replay. No sandbox execution or XP occurred in the observed case. Pending Clerk sessions remain rejected; the UI exposes the required task without granting protected access. Mobile clipping was corrected after authenticated screenshot review.

Original production Vercel/Clerk/database configuration remains untouched. Staging uses a separate Vercel project, separate empty database/login/queue and dedicated test identities. The staging private object bucket passed direct adapter and authenticated deployed upload/download checks, including anonymous-read denial and synthetic cleanup. Independent sandbox review and ranked private assets remain release blockers.
