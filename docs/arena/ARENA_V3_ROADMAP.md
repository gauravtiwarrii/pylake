# Arena V3 roadmap

Status date: 2026-12-06. This is a working execution checklist; unchecked items
are not implemented or accepted.

## Phase 0 - Baseline and preservation

- [x] Audit the existing Arena API, evaluator, worker, persistence, UI, and
  deployment boundary.
- [x] Record the existing test baseline and known production gate.
- [x] Create the 100-entry mission verification matrix and machine-readable
  manifest.
- [x] Run the disposable PostgreSQL migration/concurrency verifier against
  migration 0023: full upgrade, evidence trigger, Arena integrity/jobs tests,
  guarded downgrade, and re-upgrade passed.
- [x] Keep the migration 0021 frozen seed and existing user evidence unchanged.
- [x] Remove application-startup `create_all` schema substitution and add a
  regression that prevents it from returning.

## Phase 1 - Persistent, authorized mission publishing

- [x] Add persistent mission drafts, immutable published versions, review state,
  author identity, and append-only authoring events through additive migration
  0023.
- [x] Authorize global Arena authors using a server-configured Clerk subject
  allowlist (`ARENA_AUTHOR_IDS`, default empty). Reject access if configuration
  is absent; do not grant rights from workspace membership.
- [x] Add authenticated draft, validation, independent-review, and publish
  APIs; published versions remain immutable. Version selection is available
  through the authoring UI and API.
- [x] Add authoring UI with explicit draft/published state and validation errors.
- [x] Test fail-closed authorization, independent review, publication, private
  fixture serialization, and historical attempt grading.
- [x] Add an explicit concurrent-publish regression: exactly one request
  publishes a reviewed draft and the competing request conflicts.
- [x] Add rollback-selection regression tests. Migration 0024 stores the active
  version separately from immutable definitions and records append-only selection
  events; concurrent selection and historical-attempt checks pass on SQLite.
- [ ] Enable production author approval only after reference evaluation runs in
  the reviewed isolated worker.

## Phase 2 - Versioned evaluator registry and 70 Easy/Medium missions

Current evidence (2026-12-06): all **70/70 Easy/Medium** missions are published
to development. m060 passed a real-container isolation and grading matrix and
uses exact `parquet-artifact-v1` dispatch. All 100 roadmap missions now have
development definitions; the last 13 Hard missions use bounded simulations.
The remaining unchecked evaluator item covers future executable families and
the production worker boundary.

- [x] Route the existing SQL evaluator through an exact type/version registry
  with bounded input and checked practice/submission outcomes. Frozen V1
  definitions retain their explicit compatibility exception; unknown versions
  fail closed.
- [ ] Define typed evaluator contracts, version dispatch, input/output schemas,
  deterministic grading semantics, and safe failure behavior for every planned
  evaluator family and the full outcome contract.
- [x] Preserve `sql-result-v2` replay compatibility; do not relabel old evidence
  as a new evaluator version.
- [x] Extend the supported SQL evaluator with strict Pydantic input/output
  contracts, duplicate-safe exact registration, measured runtime, ledger-derived
  XP delta, multi-table read-only SQL, seed-versioned fixtures, and safe
  mission-specific guidance. The two frozen V1 grading paths remain intact.
- [x] Implement 30 Easy and 32 SQL-evaluable Medium missions in the development
  catalog with public examples, reference SQL, protected seeded inputs,
  progressive hints, XP policies, and grading matrices.
- [x] Implement and verify the 30 Easy and 40 Medium missions from the
  [catalog](ARENA_V3_MISSION_CATALOG.md). All 70 are published to development;
  m060 passed a real-container matrix and its registered evaluator passed an
  isolated reference submission.
- [x] For every mission, add public examples, reference implementation, invalid
  inputs, adversarial cases, randomized fixtures, deterministic reproduction,
  and version compatibility coverage.
- [x] Publish only validated development versions; keep production execution
  disabled until its separate security gates pass.

## Phase 3 - Isolated labs and 30 Hard missions

Current evidence (2026-12-06): all **30/30 Hard** definitions are registered and
development-published: 11 isolated Hard SQL missions and 19 bounded declarative
incident/capstone simulations. The SQL worker passed 55 candidate cases, 22
registered real-container submissions, and an opt-in HTTP XP journey. The final
13 simulations passed 129 content tests plus 20 registered/API integration
tests. Worker lease heartbeat and fail-closed broker reservations are
implemented. These bounded simulations do not run arbitrary learner code, and
production execution remains disabled pending independent security review.

- [ ] Design a lab resource broker with explicit ownership, quotas, expiry,
  cleanup, and a deny-by-default boundary from ordinary workspaces. Additive
  migration 0025, durable lease/events, and a digest-pinned Docker adapter
  exist; m060 container isolation was tested live, while independent production
  review remains pending.
- [ ] Do not execute arbitrary Python, shell, or user pipelines on the API host.
- [ ] Implement verified incident/recovery and end-to-end hard missions only
  after their disposable lab boundary is reviewed.
- [ ] Test cross-user isolation, network restrictions, resource exhaustion,
  cleanup after failure, and replayable grading evidence.

## Phase 4 - Discovery, workbench, learning, and portfolio

- [x] Add a paginated, searchable public catalog API with category/difficulty
  filters and cache-safe metadata; connect mission-board search and pagination.
- [x] Extend the existing workbench with mission-specific JSON or SQL editing,
  multi-table schemas, mentoring, and catalog search while retaining Monaco,
  serialized autosave, and queue protocols.
- [x] Add real, evidence-backed skill progress and achievement data; display an
  explicit unavailable state when evidence is absent. Dashboard skill coverage,
  achievements, and owner-scoped practice pathways derive from persisted
  evaluation evidence.
- [x] Add an owner-scoped Academy mentor whose context excludes hidden
  fixtures, expected outputs, credentials, and other users' data. Production
  serves published course guidance without sending learner work to AI.
- [x] Implement portfolio, career, and competition features only with verified
  records; do not introduce mock leaderboards or metrics. Career practice
  pathways and pseudonymous competition rankings derive from passing,
  versioned submissions. Competition creation is development-only pending
  production isolation review.
- [x] Add an owner-scoped mission evaluation report from the immutable
  submission, historical mission version, and XP ledger, and show it in the
  workbench after grading. No protected fixtures or evaluation seeds are
  returned.

## Phase 5 - Release verification

- [x] Run backend and frontend regression suites, focused tests, type checks,
  lint, and production builds on the development checkpoint. Backend: 847
  collected, 839 passed, zero failures/errors, eight skips in Python 3.12.
  Frontend: 80 tests, typecheck, lint (one warning), and production build passed.
- [x] Run disposable PostgreSQL migration, trigger, concurrency, downgrade
  guard, and re-upgrade checks through migration 0027 on a disposable database.
- [ ] Complete authenticated browser journeys, accessibility/mobile checks, and
  performance/load measurements against stated budgets.
- [ ] Complete the security review and operational runbook for isolated
  execution, abuse controls, privacy, and retention.
- [ ] Update API and deployment documentation and complete the
  [release checklist](ARENA_V3_RELEASE_CHECKLIST.md).
- [ ] Do not deploy until every release gate is evidenced and explicitly
  authorized.
