# Progress

2026-12-16: Arena V4 local candidate adds execution fencing/cancellation/timeouts,
isolated SQL integration, private grading adapter, cleanup/health checks and
workbench improvements. Full backend regression: 858 passed, 10 skipped;
frontend: 83 passed and production build passed. Separate staging infrastructure
is being prepared. Production untouched and execution disabled.

Docker Desktop/Linux and WSL2 were restored and verified. Live SQL and m060
Parquet container matrices passed (3 and 16 tests). Disposable PostgreSQL now
passes after host-storage diagnosis: empty-schema migration through 0027,
rollback/re-upgrade and evidence trigger guards all passed. The 102-mission
secret-safe grading matrix has 0 failures; 43 opt-in SQL/Parquet container
tests pass. Staging is live on a separate Vercel project with an isolated Neon
database/queue and Clerk test accounts. Authenticated learner/author/admin tests
pass for catalog access, role checks, saved-work restoration, cross-account
denial, execution gates and mobile layout. Frontend regression now has 85 passes.
Private staging object storage passed upload/read/metadata/delete and anonymous
access-denial checks. Production remains untouched; hosted worker and full
grading/authoring acceptance remain open.

The deployed authenticated CSV flow also passes ingestion, exact download and
dataset/workspace cleanup. Private SQL unordered matching now uses iterative
augmenting paths; a 1,100-row duplicate-heavy regression passes without recursive
stack exhaustion.

Latest full backend regression: 867 passed, 13 explicit opt-in skips, zero
failures/errors (880 collected). The iterative matching follow-up separately
passes 5 tests with 1 opt-in container skip. Final Preview
`dpl_2HABXQzNPNqWanM3xHB6BfBerzZu` passes the expanded authenticated smoke.

Details: [V4 status](docs/arena/ARENA_V4_IMPLEMENTATION_STATUS.md),
[test report](docs/arena/ARENA_V4_TEST_REPORT.md),
[release gates](docs/arena/ARENA_V4_RELEASE_CHECKLIST.md).
