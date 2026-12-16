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

Controlled staging now has a non-root Linux Docker worker, live heartbeat,
test-account and mission allowlists, and unconditional production denial.
Real browser run/test/submit, correct/incorrect grading, history/replay, 120 XP,
cancellation and job ownership checks pass. Actual SIGKILL recovery reclaims the
lease with tries=2 and no duplicate submission evidence. Branch expiration was
removed on the verified free plan. Full authoring and catalog acceptance remain
open. After correcting a shared-policy settings-injection regression, the final
all-container suite passed 889 tests with one live-AI opt-in skip and zero failures.
All 12 previously skipped container tests ran. Ten focused staging policy cases
also passed. The new Preview `dpl_9sd1xDrRua3Rh9XLkh43Pu6JLCsL` is assigned to the
staging domain. Authenticated checks passed for private-key exclusion from all
102 catalog entries, disabled controls on unapproved missions and learner
authoring denial. Bounded two-client load completed 30/30 public runs with zero
job/client failures over 7.63 minutes: 3.93 jobs/minute, end-to-end p95 32.978s,
execution p95 6.8s, maximum sampled controller memory 98.79 MiB. These limited
measurements do not establish production capacity; see the load test report.

Follow-up: hardened the matrix so infrastructure exceptions cannot count as
successful rejection; the combined matrix/staging-policy suite passes 15 tests.
The rerun retained 11 unavailable runtime failures after Docker/C: disk exhaustion.
Added a disposable PostgreSQL dump/restore check for exact rows, constraints,
indexes, triggers and immutable evidence, but execution is blocked by Docker
startup/disk I/O failure. The runner can reuse a pinned dependency image with
current source read-only. Local worker readiness is currently unavailable;
host capacity intervention was requested. Database volumes and production
resources were not modified.

Details: [V4 status](docs/arena/ARENA_V4_IMPLEMENTATION_STATUS.md),
[test report](docs/arena/ARENA_V4_TEST_REPORT.md),
[release gates](docs/arena/ARENA_V4_RELEASE_CHECKLIST.md).
