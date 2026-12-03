# PyLake Student Beta v0.1 — Full Product Audit

**Audit snapshot:** 2026-12-03
**Decision:** **BLOCKED — not production-ready.** This is a local worktree audit, not a production certification.

## Scope and evidence

The original CI failure was inspected first: `main` was at `2f7f4cc`, and run `46985689427` failed `tests/test_academy.py::test_receiving_tutor_scope_fallback_and_limits`. The CI response was HTTP 200 where the test expected 403. The shared `TestClient` retained the Bearer header set by `sign_in()`, so the request was authenticated. An explicitly empty Authorization header follows the API contract and returns 401. The test now checks 401; no authorization assertion was relaxed.

The current checkout is branch `ci/clerk-cutover` at `36e0712`, with extensive existing uncommitted changes. This audit preserved those changes. Local test results describe this worktree only; they are not results for `main` or a GitHub Actions rerun.

## Product journey status

| Area | Status | Evidence and remaining gap |
|---|---|---|
| Registration, sign-in, and Clerk account linking | Partial, locally verified | Mock-signed JWT, account-linking, concurrency, disabled-account, and invalid-claim tests pass. No real Clerk/browser sign-in or production token configuration was exercised. |
| Workspace management and tenant separation | Partial, locally verified | Backend tests include authorization and cross-workspace cases. No end-to-end UI test across two real accounts/workspaces was run. |
| Upload, direct upload, download, and deletion | Partial, locally verified | API and malformed/missing-object cases exist. No MinIO/S3 integration or deployed object-permission test was run. |
| Bronze, Silver, and Gold transformations | Partial | Unit/API coverage runs in the backend suite. No complete browser journey against PostgreSQL and durable object storage was run. |
| SQL Workspace | Partial | Query validation and workspace-scoped backend tests exist. No browser acceptance test or PostgreSQL integration run was performed. |
| Catalog, lineage, and impact simulation | Partial | Backend tests exist; complete authenticated browser workflows and production-data behavior remain unverified. |
| Pipeline execution, scheduling, cancellation, retry, and recovery | Partial | Backend workflow tests pass in isolation. Persistent worker operation, multi-instance coordination, and PostgreSQL recovery were not validated. |
| Copilot, Ask Lakehouse, and Autopilot | Partial | Provider-mock and validation tests exist; AI is disabled by default. No external provider, prompt-injection exercise against live data, or end-to-end browser journey was run. |
| Data Trust Passport | Partial | Backend test coverage is present; production-scale computation and UI journey remain unverified. |
| Academy lessons, tutoring, grading, labs, assessments, certificates | Partial | Academy API/content tests and the formerly failing tutor-scope test pass when targeted. Full learner journeys, lab lifecycle under load, and browser certificate verification were not tested. |
| Responsive UI, accessibility, and keyboard navigation | Not certified | Frontend lint, typecheck, unit tests, and build pass. No desktop/tablet/mobile browser acceptance run or accessibility audit evidence was produced. |

## Findings

### PROD-01 — Product-wide authenticated journeys are not verified

- **Severity:** HIGH (release assurance)
- **Affected files:** `.github/workflows/backend-tests.yml`, `frontend/package.json`, product route and API modules.
- **Evidence / reproduction:** CI defines backend tests, SQLite migration checks, and frontend lint/typecheck/unit/build steps. It defines no browser acceptance job. Local frontend tests report 50 passing tests, but these are Vitest tests rather than browser journeys. No production service was available for validation.
- **Remediation:** Add browser acceptance coverage for the journeys in the table, including unauthorized, malformed-input, concurrent, and failure cases; run it against an isolated PostgreSQL and S3-compatible test stack.
- **Regression tests:** Gate merges/releases on the browser suite and integration suite, retaining focused backend and frontend tests.
- **Remaining limitation:** No real authenticated browser session, PostgreSQL/MinIO deployment, or production workflow was exercised.

### PROD-02 — Suite-only logger state was isolated

- **Severity:** MEDIUM (resolved test-isolation issue)
- **Affected files:** `backend/tests/test_milestone10_autopilot.py:358-393`.
- **Evidence / reproduction:** Full-suite runs initially showed `pylake.autopilot.disabled == True` at the target test, preventing `caplog` from receiving the expected record. The test now explicitly enables that logger via `monkeypatch` while retaining the error-message and sensitive-detail assertions.
- **Remediation:** Isolated the named logger state in the test rather than weakening the assertion.
- **Regression tests:** Final Python 3.12 full backend run passes (**183 passed, 4 skipped**); one earlier run had a transient failure in another Autopilot assertion, which passed in isolation and on rerun.
- **Remaining limitation:** The specific earlier test or fixture that set `disabled=True` was not identified; the target test is now deterministic regardless of that leaked state.

### PROD-03 — Production database, object storage, and recovery gates are unverified

- **Severity:** HIGH (release gate)
- **Affected files:** `backend/app/main.py:34-69`, `backend/app/api/v1/health.py:33-72`, `docker-compose.yml`.
- **Evidence / reproduction:** Production configuration checks and readiness behavior are covered locally. `docker compose config --quiet` passes, but the Docker daemon was unavailable for container integration. No PostgreSQL/MinIO connectivity, populated production-like migration, backup/restore, or rollback drill was completed.
- **Remediation:** Run isolated PostgreSQL and MinIO/S3-compatible integration tests, then rehearse backup/restore and rollback using disposable data.
- **Regression tests:** CI now provisions PostgreSQL and MinIO to check migration-head/connectivity, workspace membership denial, readiness recovery, and direct-upload/object lifecycle. Run the job and add populated-data migration, cross-workspace object access, and repeatable restore verification.
- **Remaining limitation:** Configuration syntax and local SQLite behavior do not establish production connectivity, durability, recoverability, or service availability.

## Release decision

Keep the beta blocked. See [production readiness](PRODUCTION_READINESS.md), [security audit](SECURITY_AUDIT.md), [release validation](RELEASE_VALIDATION.md), [known limitations](KNOWN_LIMITATIONS.md), and [performance benchmarks](PERFORMANCE_BENCHMARKS.md).
