# Arena V4 release checklist

Latest blocker: Docker Desktop cannot start with C: nearly full. The local staging worker is offline, the current matrix contains 11 infrastructure failures, and the new disposable backup/restore check is unverified. Recover host capacity and rerun these checks before treating staging execution as available.

- [ ] Independent security review of dedicated host, runtime, images and seccomp.
- [ ] Approved dedicated Linux infrastructure and cost.
- [ ] Fresh private assessment variants and private asset delivery/recovery.
- [ ] Full type/property/edge-case coverage for each published ranked mission.
- [ ] Sustained concurrent load, worker SIGKILL and daemon outage acceptance.
- [ ] Learner and author Clerk staging journeys, authorization and mobile/two-browser checks.
- [ ] Fresh backup and restore test; coordinated worker/API/frontend rollback.
- [ ] Monitoring, alert routes, quota operations and incident ownership.
- [ ] Explicit user approval for production changes.

Production execution remains disabled until these gates are met. Local tests,
public-page inspection and UI improvements do not close these gates. See
ARENA_V4_TEST_REPORT.md for executed evidence and limitations.

2026-12-16 evidence update:

- [x] PostgreSQL migration, rollback/re-upgrade and evidence-trigger verification passed on a fresh disposable PostgreSQL instance.
- [x] Live SQL and Parquet container isolation matrices passed.
- [ ] Independent external security review remains open.
- [x] Authenticated Clerk learner/author/admin catalog and role smoke checks pass.
- [x] Deployed staging CSV upload/ingestion/download and cleanup pass against isolated private storage.
- [x] Saved-work restoration, cross-account attempt denial, closed execution gates and mobile workbench geometry pass.
- [ ] Complete grading/authoring lifecycle and cross-browser acceptance remain open.

Controlled execution follow-up (2026-12-16):

- [x] Removed the staging Neon branch's scheduled December 23 expiration after verifying the free plan; no paid renewal.
- [x] Deployed the isolated controller to the authorized local Docker Desktop Linux engine; real learner isolation and readiness probes passed.
- [x] Restricted staging admission to three dedicated test identities and two verified SQL missions, with a fresh worker heartbeat required.
- [x] Real browser Run Code, Run Tests and Submit Solution completed through the worker; score, XP, immutable replay, cancellation and cross-owner denial verified.
- [x] Actual worker SIGKILL/restart recovered an expired claim without a duplicate submission.
- [x] Final all-container backend regression: 889 passed, 1 live-provider opt-in skip, zero failures/errors. All 12 prior container skips executed.
- [x] Bounded two-client load: 30/30 public runs, zero failures, 3.93 jobs/minute; latency percentiles and controller resources recorded.
- [ ] Production capacity, hidden-test/submission soak and latency targets remain unverified; staging end-to-end p95 was 32.978 seconds.
- [ ] Durable isolated author-validation workflow remains unimplemented; staging approval/publication stays disabled.
- [ ] Local on-demand worker acceptance does not establish dedicated production hosting, independent review or production capacity.
