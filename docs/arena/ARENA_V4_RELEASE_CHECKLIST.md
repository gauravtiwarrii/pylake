# Arena V4 release checklist

2026-12-17 recovery: Docker starts, all original containers/volumes are preserved, live isolation passes, and fresh disposable PostgreSQL dump/restore passes for 57 tables plus immutable evidence guards. Approved cache pruning reclaimed 24.52 GB inside Docker; adequate C: headroom and disk migration remain unresolved. The staging controller is stopped during maintenance. The strict mission matrix passed 102 definitions with zero failures; this baseline does not close full ranked mission acceptance or establish current staging worker readiness.

- [x] Fresh synthetic PostgreSQL backup/restore, exact rows and restored immutable evidence guards (2026-12-17).
- [x] Original Docker inventory preservation and checksummed volume archives; existing local PostgreSQL archive restored into a new isolated volume with all 25 tables/rows matching.
- [x] Full stopped Docker data-disk backup and Desktop settings; complete decompression SHA-256 matched the source (2026-12-17).
- [ ] Stable 15–20 GiB host free space and supported Docker disk relocation after verified backup.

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
