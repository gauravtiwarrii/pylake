# Arena V4 release checklist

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
