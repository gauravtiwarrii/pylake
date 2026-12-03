# Student Beta v0.1 — Release Validation

**Audit snapshot:** 2026-12-03
**Release decision:** **BLOCKED — do not tag, announce, or deploy.**

## Baseline

- Latest `main` and failed workflow examined during the audit: commit `2f7f4cc`, run `46985689427`.
- The failed Academy test expected HTTP 403 but received HTTP 200. The shared test client retained the Bearer Authorization header set by `sign_in()`. The response was authenticated, not an unauthenticated access-control bypass. With the Authorization header explicitly empty, the endpoint responds 401. The regression test now expects 401.
- The current local checkout is `ci/clerk-cutover` at `36e0712`, not `main`. The worktree contains extensive uncommitted changes, including unrelated feature/UI work. They were preserved. No GitHub Actions rerun for these local changes is claimed.

## Local validation

| Check | Result | Evidence |
|---|---|---|
| Full Python 3.12 backend suite | **PASS ON RETRY** | Final run: **183 passed, 4 skipped** (3 PostgreSQL/S3 integration tests require services; 1 existing skip). One earlier full run had 182 passed and a failure in `test_session_clarification_ownership_and_provider_failure`; it passed in isolation and on the subsequent full run. |
| Autopilot module | **PASS** | **16 passed**. |
| Autopilot log-capture regression | **PASS** | The test passed alone and within the full suite after explicitly enabling the named logger via `monkeypatch`; sensitive exception details remain excluded. |
| Academy tutor, Clerk cutover, and health tests | **PASS** | Original Academy test, JWT/account-provisioning cases, legacy auth migration, and readiness checks pass within the full suite. |
| Ruff undefined-name checks | **PASS** | `ruff check app tests --select F821,F822,F823 --no-cache`. |
| Frontend dependency audit | **PASS after remediation** | Clean `npm ci` and full `npm audit --audit-level=moderate`: **zero vulnerabilities**. |
| Frontend lint | **PASS with warning** | Zero errors; one existing `react-hooks/exhaustive-deps` warning in `frontend/components/pipelines/pipeline-graph.tsx`. |
| Frontend typecheck | **PASS** | `npm run typecheck`. |
| Frontend tests | **PASS** | **18 files, 50 tests passed**. |
| Frontend production build | **PASS** | `npm run build`; build loaded the existing local `.env.local` without echoing values. |
| Python dependency audit | **PASS with scope caveat** | No known vulnerable installed external dependencies; local `pylake-backend` distribution skipped because it is not on PyPI. |
| Compose syntax | **PASS** | `docker compose config --quiet`; this does not start services. |
| SQLite migrations | **PASS locally** | Fresh upgrade, downgrade to base, re-upgrade through `20261203_0018`; populated legacy-auth migration tests pass. |
| PostgreSQL / MinIO integration | **CI GATE ADDED, NOT RUN LOCALLY** | A new CI job provisions PostgreSQL and MinIO and tests migrations, database connectivity, cross-workspace rejection, stale-to-fresh worker-readiness recovery, signed direct upload, and object lifecycle. Docker daemon unavailable locally; no GitHub Actions run for this worktree exists. |
| Browser acceptance / responsive / accessibility | **NOT RUN** | Vitest and build are not browser acceptance evidence. |
| Production connectivity / backup / restore / rollback | **NOT RUN** | No deployment or production data was accessed. |
| Secret scanner / CodeQL | **CONFIGURED, NOT RUN** | Gitleaks and CodeQL jobs were added to GitHub Actions; no Actions run for this worktree exists, and no clean scan result is claimed. |

## Dependency remediation

The initial npm audit found one critical development-tree advisory (`cross-spawn`) and two moderate transitive advisories through `standardwebhooks`/`@stablelib/ed25519`. `npm audit fix` updated compatible transitive versions in `frontend/package-lock.json` only. A clean install, full audit, frontend tests, typecheck, lint, and build passed afterward. Python/npm audits, Gitleaks, and CodeQL are now configured in CI; the workflow has not run on this worktree.

## Findings

### REL-01 — Test logger state leakage affected full-suite capture

- **Severity:** MEDIUM (resolved test-isolation issue)
- **Affected files:** `backend/tests/test_milestone10_autopilot.py:358-393`.
- **Evidence / reproduction:** Earlier full runs showed `pylake.autopilot.disabled == True` at the target test. A test-level `monkeypatch` now enables the logger before asserting the generic error message.
- **Remediation:** Reset the affected logger only for this test; the sensitive-exception-detail assertion remains unchanged.
- **Regression tests:** Final Python 3.12 full suite passes (**183 passed, 4 skipped**); the target test passes independently.
- **Remaining limitation:** The earlier test/fixture setting the logger disabled was not identified; this test is now deterministic regardless.

### REL-02 — Required production and browser evidence is absent

- **Severity:** CRITICAL (release gate)
- **Affected files:** `.github/workflows/backend-tests.yml`, `docker-compose.yml`, `backend/app/api/v1/health.py`.
- **Evidence / reproduction:** Compose syntax and local SQLite tests pass, but the Docker daemon was unavailable. No PostgreSQL/MinIO integration, browser journey, backup/restore, rollback, or production health check ran.
- **Remediation:** Add production-compatible integration and browser jobs; run a disposable restore/rollback drill before release.
- **Regression tests:** Make the integration, browser, security scan, and recovery jobs required release checks.
- **Remaining limitation:** Production availability, recovery, storage isolation, and full product UX remain unverified.

### REL-03 — One full-suite run exposed an intermittent Autopilot message assertion

- **Severity:** MEDIUM (test reliability)
- **Affected files:** `backend/tests/test_autopilot_workflow.py:255-295`, `backend/app/api/v1/autopilot.py:910-915, 945-982`.
- **Evidence / reproduction:** One full Python 3.12 run failed because the last returned message was the user's original `"Clean my data."` rather than the expected clarification. The test passed in isolation and in the next full run (**183 passed, 4 skipped**). Cause not confirmed; stored-message ordering is a hypothesis, not a proven root cause.
- **Remediation:** Investigate message ordering under tied timestamps and add deterministic ordering/regression coverage if reproduced.
- **Regression tests:** The exact test passed in isolation and the full suite passed on retry; rerun the full suite in CI to establish repeatability.
- **Remaining limitation:** One successful rerun does not rule out an intermittent suite-order issue.

## Blocking items

1. Run the new CI dependency, secret, SAST, PostgreSQL, and MinIO jobs; require the `release-gate` check in branch protection.
2. Extend integration coverage to populated migrations, tenant isolation, and worker recovery.
3. Complete browser-authenticated product workflows and responsive/accessibility testing.
4. Perform backup/restore and deployment rollback drills.
5. Confirm production Clerk audience and authorized-party configuration against real token/domain settings.

No screenshots, production benchmarks, deployment status, production availability, or unrun tests are represented as verified. See [production readiness](PRODUCTION_READINESS.md) and [known limitations](KNOWN_LIMITATIONS.md).
