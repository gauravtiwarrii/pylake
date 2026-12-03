# PyLake Academy overnight session report

3 December 2026. **Ready for branch review.** The Clerk regression is fixed, Academy access boundaries have regression coverage, and both lessons in *Reconciling Order Counts* were expanded and exercised. The full Academy 2.0 program remains in progress.

## Handoff

| Item | Verified state |
| --- | --- |
| Base and remote main | `2f7f4cc6dad8158b841b4115d87f82dd5c76afc0`, the merge of `ci/clerk-cutover` |
| Review branch | `ci/academy-2-phase0` in `D:\PyLake-academy-2-phase0`; local HEAD and remote branch match |
| Phase 0 commit | `170df24af664babde6e526cd65da4eee89e4b76f` - Clerk audit, regression coverage, course-player fixes and tracker |
| Course commit and branch tip | `3ca735efbb437e79a8d5ca7ecc0f0ccc70cef28e` - two reconciliation lessons, worked query expectations, grading regression and tracker update |

The branch is two commits ahead of its base and its worktree is clean. The report is a separate local handoff in the requested original checkout. The existing changes in `D:\PyLake`, other worktrees and the named stash were left alone. [Review the branch diff](https://github.com/gauravtiwarrii/pylake/compare/main...ci/academy-2-phase0) and [open the persistent manifest](https://github.com/gauravtiwarrii/pylake/blob/ci/academy-2-phase0/docs/ACADEMY_IMPLEMENTATION_MANIFEST.md).

## What failed and what changed

I reproduced the exact `200 == 403` failure at the original commit. The workspace helper signs in and sets `client.headers["Authorization"]`. After enrollment, omitting the request-level headers still sent that token. The tutor correctly returned guidance to the enrolled learner. The revised test deletes the default header and expects 401 from the bearer-only dependency. It then verifies that the same learner can get guidance using the saved, explicit header. [Original main CI](https://github.com/gauravtiwarrii/pylake/actions/runs/46985689427).

The audit found two independent course-player regressions. The private PDF link could not attach a bearer token, so the owner download could fail despite valid server-side ownership checks. The player now uses the existing authenticated download helper and offers a retry after a failed request. It also remounts learner-specific state when Clerk changes identity so a previous learner's assessment, lesson notes or lab state cannot remain on screen during the next fetch. The browser scripts' download selectors follow the new button.

| Academy boundary | Evidence from the branch |
| --- | --- |
| Enrollment | Two enrolled Clerk identities saved different notes on the same lesson. Each retained its own notes and workspace. Existing Clerk tests also cover linking a legacy local user and rejecting a conflicting subject. |
| Workspace | Peer access to the other learner's workspace returned 404. The receiving lab rejected the right upload in the wrong workspace and changed data in the correct workspace. The worker verified each course's stored regional output. |
| Tutor | Guest 401, unenrolled 404, authored fallback, scoped provider context and malformed reply fallback passed. Tests enforced request and daily token limits, showed a fresh budget for the second learner and denied coaching after workspace membership was removed. |
| Certificate | Private and unknown IDs returned the same 404 detail. Tests covered owner download, opt-in sharing and withdrawal, guest and cross-account restrictions, and revocation. A component regression covers the private download action, failure/retry and account switch. |

## What the learner can do

In *Count at the right grain*, the learner groups the five receipts by order ID, finds the duplicate and predicts a replay. The investigation returned order 1 with two deliveries and two measurements. Replaying it once yielded six deliveries, four order identities and five measured deliveries.

In *Reconcile valid orders by region*, the learner traces the positive-quantity filter and deduplication, challenges an incorrect report whose grand total still balances, and verifies the worker's Gold output. The discussion query returned three positive deliveries and two valid IDs for East, one and one for West. The graded output is East 2 / West 1. A regression exercises the reversed allocation and verifies that grading rejects it.

Both lessons include objectives, sample-based walkthroughs, executable SQL, expected output, knowledge checks, practical assignments, interview questions and production handover guidance. The same two lesson IDs and version-1 enrollment and assessment contracts are retained. Counts remain at two partial paths, three courses and 16 lessons.

## Verification

| Check | Result |
| --- | --- |
| Phase 0 | Full local backend suite: 174 passed, one opt-in live-provider test skipped. Frontend: 29 passed. Backend undefined-name lint, frontend TypeScript and Next build passed. Both hosted jobs passed. [Phase 0 CI](https://github.com/gauravtiwarrii/pylake/actions/runs/47007756116) |
| Final branch | Full local backend suite: 175 passed, one opt-in live-provider test skipped. Frontend: 29 passed. Focused Academy API and content suite: 13 passed. Both hosted jobs passed, including Ruff, pytest, disposable SQLite migration round trip, ESLint, TypeScript, Vitest and Next build. [Final CI](https://github.com/gauravtiwarrii/pylake/actions/runs/47008479947) |
| Course content check | FastAPI returned both published lessons. The documented HAVING investigation, replay prediction and regional query ran against the teaching data and matched the authored results. |
| Known warning | Frontend lint exited successfully with the existing hook dependency warning at `frontend/components/pipelines/pipeline-graph.tsx:37`. |

## Before merge or rollout

1. Review both commits together. The full regression results cover the application with local signing keys, disposable SQLite, local storage and a deterministic tutor provider. The pre-Clerk browser scripts still assume the old signup and login forms. A hosted Clerk test-tenant browser run through sign-in, course resume, private PDF download and consent withdrawal remains open.
2. Keep Neon migration `20261203_0018` on hold. Merged source no longer uses the session table, and GitHub records a successful Vercel deployment for that merge. The production alias, every running backend instance and the live database revision were not independently verified. The default API Docker command runs `alembic upgrade head` on startup, so review the actual release entry point before rollout. Dropped session rows cannot be recovered by a schema downgrade. Any production SQL action requires your live involvement in Vercel's SQL editor. This session performed no production migration, merge or production deployment. [Deployment recorded for the merge](https://vercel.com/gaurvx/pylake/BYGJLckPDV1eUSMoSZHCjmSwYiWA)
3. The manifest tracks the remaining curriculum and media, broader search, mentor and learner-dashboard work, lab lifecycle and resource limits, accessibility, staging tests and documentation. At least 10 additional paths, 57 courses and 284 lessons are needed to reach the stated minimum counts. The 15 Arena projects, six certification pathways, institutional/faculty tenancy and new code-execution sandbox remain deferred for design review.
