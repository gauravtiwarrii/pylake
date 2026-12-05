# Arena V3 release checklist

Status date: 2026-12-05. No production deployment is approved by this checklist
until all required evidence is recorded.

## Preservation and migrations

- [x] Keep migration 0021's V1 seed and evidence guards unchanged.
- [x] Preserve existing attempts, XP, mission snapshots, submissions, and audit
  records as the compatibility baseline.
- [x] Add only additive migrations for V3 authoring and version selection (0023–0024).
- [x] Run migration upgrade, trigger, concurrency, guarded downgrade, and
  re-upgrade checks against disposable PostgreSQL through 0023.
- [ ] Rerun disposable PostgreSQL acceptance for migration 0024 and selection
  event triggers; Docker Linux daemon is unavailable in this workspace.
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

- [ ] 100 additional missions are implemented: 30 Easy, 40 Medium, 30 Hard.
- [ ] Every mission has a typed evaluator and immutable evaluator version.
- [ ] Every mission passes reference, invalid, adversarial, randomized,
  reproducibility, and version tests.
- [ ] Catalog and manifest statuses match actual implementation and test
  evidence; unfinished missions remain unavailable.
- [ ] XP, completion, rankings, and portfolio claims derive from verified
  evidence, never client input or placeholder metrics.

## Runtime security and operations

- [ ] Production execution is unavailable until an isolated broker/worker has
  passed independent security review.
- [ ] Runtime has non-root identity, network denial, read-only root filesystem,
  bounded temporary storage, CPU/memory/pid limits, and restricted
  capabilities/syscalls.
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
- [ ] Production schema changes are applied through the approved migration
  process with backup and rollback plan.
- [ ] Post-deployment smoke checks are read-only unless a separately approved
  test account and safe fixture are used.

Until every applicable item is checked and evidenced, do not claim Arena V3
production readiness and do not enable production evaluation.
