# PyLake Student Beta v0.1 — Security Audit

**Audit snapshot:** 2026-12-03
**Decision:** **BLOCKED for production.** This is a bounded source/configuration and local-test review, not a penetration test or production security certification.

## Executive summary

No exploit against a live deployment was attempted or verified. The Academy CI failure was test-client authentication state leakage, not evidence that the route allowed an unauthenticated request: `sign_in()` left a Bearer token on the shared client, and a request with an explicitly empty Authorization header receives 401. The test now asserts the correct unauthenticated status.

Clerk JWT validation verifies RS256 signature and required `exp`, `nbf`, `sub`, and `sid` claims; configured issuer and audience; and `azp` against the configured party allowlist. Production startup requires an HTTPS issuer, an authorized-party allowlist, Clerk key configuration, durable object storage over HTTPS, and non-wildcard CORS. Workspace roles remain database-authoritative. These controls have local tests but have not been checked against real Clerk production tokens or a deployed service.

## Findings summary

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|---|---|---|---|---|
| 1 | 🔴 CRITICAL | [frontend/package-lock.json](../frontend/package-lock.json) | 3770-3778, 7777-7784 | **Resolved:** initial audit found a `cross-spawn` command-injection advisory and two moderate advisories through `standardwebhooks`/`@stablelib/ed25519`; compatible lockfile changes leave full npm audit at zero vulnerabilities. | 10/10 |
| 2 | 🟠 HIGH | [.github/workflows/backend-tests.yml](../.github/workflows/backend-tests.yml) | 35-200 | Dependency audits, Gitleaks, CodeQL, and PostgreSQL/MinIO integration jobs plus a fail-closed `release-gate` are configured, but no GitHub Actions run or branch-protection requirement has verified execution or enforcement. | 10/10 |
| 3 | 🟠 HIGH | [backend/tests/test_postgres_integration.py](../backend/tests/test_postgres_integration.py) | 18-99 | PostgreSQL cross-workspace rejection and readiness recovery plus MinIO lifecycle checks are configured for CI but have not run; production-grade permissions, tenant isolation, and readiness still lack live evidence. Assurance gap, not a confirmed exploit. | 9/10 |
| 4 | 🟡 MEDIUM | [backend/app/core/security.py](../backend/app/core/security.py) | 26-32 | If Clerk tokens carry an `aud` claim, omitting `CLERK_AUDIENCE` causes PyJWT to reject them. This is fail-closed and may cause sign-in failure, not an authorization bypass. | 10/10 |
| 5 | ⚪ LOW | [backend/pyproject.toml](../backend/pyproject.toml) | 1-40 | `pip-audit` reports no known vulnerabilities in audited installed dependencies but skips the local `pylake-backend` distribution because it is not published on PyPI. | 10/10 |

## Findings and remediation

### SEC-01 — S3-compatible isolation and production readiness are unverified

- **Severity:** HIGH (release assurance; no confirmed vulnerability)
- **Affected files:** `backend/app/api/v1/health.py`, `backend/app/storage/minio.py`, `backend/app/storage/factory.py`, `.github/workflows/backend-tests.yml`.
- **Evidence / reproduction:** Local readiness tests cover reachable/unreachable storage, current migration head, and worker heartbeat. A CI integration job now tests PostgreSQL cross-workspace denial, stale-to-fresh readiness, and MinIO object lifecycle; it has not run because the Docker daemon is unavailable locally and no GitHub Actions run exists for this worktree. No live S3-compatible permission or credential-scope test was performed.
- **Remediation:** Validate least-privilege storage credentials, bucket policy, object-key isolation, presigned URL scope/expiry, and deletion behavior against MinIO or an approved isolated S3 test account.
- **Regression tests:** CI now exercises PostgreSQL connectivity/migration-head parity, workspace membership denial and readiness recovery, and MinIO presigned upload, metadata, read, and deletion. Still add unauthorized cross-workspace object read/delete, expired or tampered URL, wrong-bucket permission, and storage outage integration cases.
- **Remaining limitation:** Local mocks and SQLite tests do not prove cloud ACL or tenant isolation.

### SEC-02 — Security scans are configured but not yet verified in CI

- **Severity:** HIGH (process risk)
- **Affected files:** `.github/workflows/backend-tests.yml`, `backend/pyproject.toml`, `frontend/package.json`.
- **Evidence / reproduction:** The workflow is configured to run `pip-audit`, `npm audit --audit-level=moderate`, Gitleaks, and CodeQL. Local npm/pip audits pass for external dependencies. The CodeQL/Gitleaks jobs have not run in GitHub Actions, and branch-protection required checks were not verified.
- **Remediation:** Run the workflow on a pull request, resolve any findings, and require the security job and dependency-audit jobs as branch-protection checks before release.
- **Regression tests:** Use disposable vulnerable-dependency and synthetic-secret fixtures in a controlled CI validation to prove each scanner fails safely without publishing secret values.
- **Remaining limitation:** Workflow syntax parses locally, but scanner execution, integration job execution, repository permissions, branch protection, and SARIF publication remain unverified. The current GitHub API query returned 404 for `main` branch protection; the required `release-gate` check is not confirmed as enforced.

### SEC-03 — Audience configuration is fail-closed

- **Severity:** MEDIUM (availability/configuration)
- **Affected files:** `backend/app/core/security.py`, `backend/app/core/config.py`, `backend/app/main.py`.
- **Evidence / reproduction:** Runtime verification using the selected repository interpreter showed PyJWT rejects a signed token with an `aud` claim when `audience=None` (`InvalidAudienceError`). The invalid-audience test also passes in the backend suite.
- **Remediation:** Set `CLERK_AUDIENCE` to the exact value for the intended Clerk token profile when that profile includes `aud`.
- **Regression tests:** `test_reject_invalid_clerk_claims` covers mismatched audiences; `test_audience_claim_is_rejected_without_expected_audience` covers the fail-closed unset case.
- **Remaining limitation:** No production Clerk token was available to confirm whether the intended token profile carries `aud`.

### SEC-04 — Dependency advisories fixed

- **Severity:** Critical and medium advisories, resolved in the frontend lockfile
- **Affected files:** `frontend/package-lock.json`.
- **Evidence / reproduction:** `npm audit` reported `cross-spawn` 7.0.6 (critical, development dependency) and moderate advisories through `standardwebhooks` 1.4.0 and `@stablelib/ed25519`. `npm audit fix` selected compatible transitive versions. `npm ci` followed by full `npm audit --audit-level=moderate` reported **zero vulnerabilities**.
- **Remediation:** Applied by updating the lockfile only; `frontend/package.json` was not changed.
- **Regression tests:** Clean npm install, audit, lint, typecheck, Vitest, and production build all passed after the update.
- **Remaining limitation:** CI SCA steps are configured but have not yet run on GitHub Actions for this worktree.

### SEC-05 — Python dependency scan excludes the local project distribution

- **Severity:** LOW (coverage limitation)
- **Affected files:** `backend/pyproject.toml`.
- **Evidence / reproduction:** `pip-audit` reports no known vulnerabilities in audited installed third-party dependencies and explicitly skips `pylake-backend (0.1.0)` because the local distribution is not available on PyPI.
- **Remediation:** Add a supported requirements/lock export or another scanner that evaluates the declared backend dependency set, and retain source review for project code.
- **Regression tests:** Gate CI on the chosen scanner and verify it covers the complete declared dependency graph, including local project dependencies.
- **Remaining limitation:** The `pip-audit` result is not a source-code audit and does not certify the skipped local distribution.

## Additional security validation

- Clerk claim, verified-email linking, concurrent provisioning, disabled-account, role, and cross-workspace regression cases were covered locally; focused Academy, Clerk, and health tests passed (**16 passed**).
- SQLite legacy-auth migration tests verified preservation of users and removal/recreation of the legacy session table schema. This does not constitute a PostgreSQL migration drill.
- Production startup does not run `Base.metadata.create_all`; explicit Alembic migration is required. Local non-production startup still creates development tables.
- PyJWT rejects tokens with an `aud` claim if no expected audience is configured; production token configuration must match the setting.
- No complete SQL-isolation fuzzing, malicious-upload campaign, prompt-injection exercise against live data, production secrets scan, or authorized live-application penetration test was performed.

## Release decision

Do not represent this review as a clean security certification. Close the CI scan and production-compatible integration gaps, confirm the Clerk audience contract, and rerun the documented tests before release.
