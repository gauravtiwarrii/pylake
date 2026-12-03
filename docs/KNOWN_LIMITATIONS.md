# PyLake Student Beta v0.1 — Known Limitations

This list records limitations observed in the local audit. It is not a statement that untested systems are safe.

## Findings

### LIMIT-01 — No production-like integration environment was available

- **Severity:** CRITICAL (release gate)
- **Affected files:** `docker-compose.yml`, `.github/workflows/backend-tests.yml`, `backend/app/api/v1/health.py`.
- **Evidence / reproduction:** Compose configuration parses, but the Docker daemon was unavailable. PostgreSQL and MinIO tests plus a CI service job are configured, but neither services nor persistent workers/service-to-service connectivity were tested on this worktree.
- **Remediation:** Run an isolated production-like stack and capture integration, failure, recovery, and readiness evidence.
- **Regression tests:** Run the configured PostgreSQL/S3 integration job and add worker recovery coverage for every release candidate.
- **Remaining limitation:** Local SQLite and mocks do not validate production storage, concurrency, availability, or tenant isolation.

### LIMIT-02 — Browser-level user workflows are not validated

- **Severity:** HIGH
- **Affected files:** `frontend/package.json`, `.github/workflows/backend-tests.yml`.
- **Evidence / reproduction:** Frontend checks are ESLint, TypeScript, Vitest, and Next.js build; no browser test command/job is present. No desktop/tablet/mobile or keyboard/accessibility run was completed.
- **Remediation:** Add Playwright-based browser acceptance tests for core journeys and responsive/accessibility checks.
- **Regression tests:** Require browser tests for registration, workspace access, data lifecycle, SQL, pipelines, AI, Academy, and certificate verification.
- **Remaining limitation:** UI behavior in real browsers, screen sizes, and assistive technology remains uncertified.

### LIMIT-03 — Performance and capacity are not measured

- **Severity:** HIGH (capacity planning)
- **Affected files:** `backend/app/core/config.py`, `backend/app/worker.py`, deployment configuration.
- **Evidence / reproduction:** No repeatable load, latency, throughput, memory, or recovery benchmark was run. Configuration limits are not benchmark results.
- **Remediation:** Benchmark realistic datasets, concurrent users/workers, AI and object-storage operations in a controlled staging environment; set quotas and service-level targets from the measurements.
- **Regression tests:** Add repeatable load smoke tests and agreed performance thresholds to release validation.
- **Remaining limitation:** Safe production capacity, bottlenecks, and scaling limits are unknown.

### LIMIT-04 — External identity and provider behavior are represented by mocks

- **Severity:** MEDIUM
- **Affected files:** `backend/app/core/security.py`, `backend/tests/clerk_sessions.py`, `backend/app/ai/providers.py`.
- **Evidence / reproduction:** Local signed test keys and provider fakes exercise application logic. No live Clerk or external LLM provider was invoked.
- **Remediation:** Validate intended Clerk claims, token rotation, verified-email behavior, domain allowlists, and provider error/rate-limit behavior in an approved staging tenant.
- **Regression tests:** Keep deterministic mock tests and add isolated, opt-in staging smoke checks that do not expose credentials.
- **Remaining limitation:** Real provider configuration and availability are unverified.

### LIMIT-05 — Full backend test suite had one transient Autopilot assertion failure

- **Severity:** MEDIUM (test reliability)
- **Affected files:** `backend/tests/test_autopilot_workflow.py:255-295`, `backend/app/api/v1/autopilot.py:910-915, 945-982`.
- **Evidence / reproduction:** One full Python 3.12 run returned the user's original message as the final conversation message rather than the expected clarification. The exact test passed alone and the next full run passed (**183 passed, 4 skipped**). The cause is unknown.
- **Remediation:** Investigate message ordering and reproduce in CI before changing application behavior.
- **Regression tests:** Re-run the full backend suite repeatedly in CI and assert deterministic user/assistant message ordering.
- **Remaining limitation:** The successful rerun does not establish that the failure cannot recur.

## Operational cautions

- Production startup requires explicit migrations and rejects local storage, SQLite, insecure storage endpoints, development storage credentials, wildcard CORS, or missing Clerk settings. A successful configuration check does not prove deployment safety.
- The readiness endpoint depends on a current Alembic head, a recent online worker heartbeat, and successful storage health checks. Operators still need alerting, an appropriate readiness policy, and a verified recovery runbook.
- The production object-store settings use S3-compatible storage; actual bucket policy, lifecycle, encryption, key isolation, and backup retention must be reviewed by the operator.
- `pip-audit` skips the unpublished local project distribution. CI dependency scans are configured, and source-level auditing remains necessary.
- Gitleaks, CodeQL, dependency-audit, PostgreSQL, and MinIO CI jobs have been added, but none have completed a GitHub Actions run for this worktree; branch-protection settings are not verified.
- No production deployment, production data access, or live availability check was performed.
