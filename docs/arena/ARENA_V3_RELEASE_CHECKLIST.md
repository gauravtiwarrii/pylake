# Arena V3 release checklist

Status date: 2026-12-06. No production deployment is approved by this checklist
until all required evidence is recorded.

## Preservation and migrations

- [x] Keep migration 0021's V1 seed and evidence guards unchanged.
- [x] Preserve existing attempts, XP, mission snapshots, submissions, and audit
  records as the compatibility baseline.
- [x] Add only additive migrations for V3 authoring, version selection,
  lab leases/events, competitions, Passport sharing, and appeals (0023–0027).
  The 0027 SQLite upgrade, downgrade, and re-upgrade tests passed.
- [x] Run migration upgrade, trigger, concurrency, guarded downgrade, and
  re-upgrade checks against disposable PostgreSQL through 0023.
- [x] Run disposable PostgreSQL acceptance through migration 0027: upgrade,
  32 Arena integrity, jobs, and competition tests, empty-schema downgrade and
  re-upgrade, immutable evidence trigger, historical selection downgrade guard,
  and Passport/appeal immutability and downgrade guards passed.
- [x] Verify app startup does not substitute `create_all` for migrations.

## Authorization and publishing

- [x] Author allowlist is server-configured, global, and empty by default.
- [x] Anonymous and non-allowlisted author actions are denied.
- [x] Mission drafts, review, publish, and version changes are audited.
- [x] Published versions are immutable; updates publish a new version.
- [x] Historical attempts continue to reference their original snapshots.
- [x] Authoring UI exposes draft, review, published, and selected version states;
  server validation errors are surfaced.
- [x] Earlier published versions can be selected for new attempts without
  rewriting historical attempts; selection changes are audited (migration 0024).
- [ ] Production-safe reference review is implemented in an isolated worker.

## Mission and evaluation quality

- [x] 100 additional missions are implemented for development: 30 Easy,
  40 Medium, 30 Hard. The final 13 Hard missions are bounded simulations.
- [x] All 30 Easy and 40 Medium missions pass the development grading matrix.
  Nineteen Hard bounded simulations and 11 isolated Hard SQL missions also pass
  and are development-published.
- [x] Every published development mission has a registered, typed, versioned
  evaluator contract; unsupported types fail closed. Historical sql-result-v2
  snapshots retain their grading path.
- [ ] All 100 missions pass reference, invalid, adversarial, randomized,
  reproducibility, and version tests on the release commit. Targeted matrices
  pass for the 100 development definitions and the 849-test source-pinned
  backend regression passed at this development checkpoint; release-commit
  acceptance remains open.
- [x] Catalog and manifest statuses match 100 verified development missions;
  production execution remains gated.
- [x] Current XP, completion, level, skill coverage, achievements, portfolio,
  career practice counts, and competition rankings derive from persisted
  evaluation/ledger evidence. No placeholder leaderboard is shown.
- [x] Mission evaluation reports read owner-scoped immutable submissions,
  historical mission versions, and the XP ledger; no protected fixtures or
  evaluation seeds are returned.

## Runtime security and operations

- [ ] Production execution is unavailable until an isolated broker/worker has
  passed independent security review.
- [ ] Production runtime has independently reviewed non-root identity, network
  denial, read-only root filesystem, bounded temporary storage, CPU/memory/pid
  limits, and restricted capabilities/syscalls. The pinned development m060
  worker passed a 16-case live Linux container matrix with these controls;
  that evidence does not approve production execution.
- [ ] Queue, global concurrency, per-user/per-tenant quotas, lease recovery,
  expiry, cleanup, and abuse alerts are tested.
- [ ] Hidden fixtures, expected outputs, secrets, and other-user data are absent
  from APIs, logs, errors, and any future AI context.
- [ ] Retention, account erasure, privacy, and incident-response procedures are
  documented and authorized.

## Product and verification

- [ ] Search, filters, pagination, authoring, and expanded workbench flows are
  verified against real persisted data.
- [ ] Browser journey passes with a real authenticated Clerk session.
- [ ] Accessibility and mobile checks pass.
- [ ] Performance/load budgets are measured and met; report measured values.
- [ ] Backend and frontend tests, typecheck, lint, production build, and
  disposable PostgreSQL checks pass on the release commit.
- [ ] API and deployment documentation match the deployed behavior.

## Deployment decision

- [ ] Release owner explicitly authorizes deployment after reviewing all
  evidence above.
- [x] Production schema changes through 0027 were applied with a verified
  production-derived Neon test branch and separate pre-migration recovery
  branch. The production upgrade preserved row counts and restored catalog
  HTTP 200. Additive-schema application rollback is by application binary;
  restore from the recovery branch only after separately reviewing any writes
  made after the branch point. This does not approve production execution.
- [ ] Post-deployment smoke checks are read-only unless a separately approved
  test account and safe fixture are used.

Until every applicable item is checked and evidenced, do not claim Arena V3
production readiness and do not enable production evaluation.
