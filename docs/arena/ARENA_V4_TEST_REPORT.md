# Arena V4 test report

Executed locally and on isolated staging on 2026-12-16 against the working V4 branch. These are engineering checks and limited authenticated smoke acceptance, not independent security review or full workflow acceptance.

## Controlled execution follow-up

Preview `dpl_8T4tWMK69S7K6ednYGPJKCuFAuyS` enabled only two verified SQL missions for three dedicated test identities after a real learner-container isolation probe and worker readiness passed. The browser's actual Run Code, Run Tests and Submit Solution controls completed through the isolated worker and displayed genuine feedback. Correct submission score=100, XP=120, one immutable submission on replay; incorrect/syntax/empty scores=0. Cancellation and author/admin cross-owner job 404 checks passed. Observed browser job waits: run 18,999 ms, tests 14,540 ms, submit 22,930 ms. These few measurements are not sustained-load percentiles.

Actual worker SIGKILL/restart: expired claim reclaimed, tries=2, real SQL timeout, zero submission evidence; 101,295 ms observed. Non-root/network/filesystem/capability/secret/cgroup isolation assertions passed. The staging branch no longer expires December 23; no paid renewal.

The first new all-container full regression was interrupted after failures under host resource pressure; it is not a passing result. The clean serial rerun identified a settings-injection regression in the evaluator gate. Passing the evaluator's active settings into the shared policy fixed it. The final all-container suite passed **889 tests, with 1 skip and zero failures/errors**, in 732.396 seconds. All 12 previously skipped SQL/Parquet/container checks ran. The remaining skip is `test_configured_provider_returns_profile_plan`, an opt-in live AI-provider call; no paid provider call was made. The focused staging admission suite also passed all 10 cases. Frontend 85 tests and the build passed after the staging mission-control UI change.

Preview `dpl_9sd1xDrRua3Rh9XLkh43Pu6JLCsL` built successfully and was assigned to the staging domain after the full regression passed. It includes mission-specific disabled controls for unapproved missions. Bounded load and authenticated post-deployment boundary checks are tracked separately below when executed.

| Check | Result |
| --- | --- |
| Latest full backend regression | 890 collected; 889 passed, 1 live-provider opt-in skip; no failures/errors; 732.396 seconds |
| Focused actual-container and regression matrix | 104 passed, no skips/failures |
| Real timeout/concurrency/orphan operations plus V4 job regressions | 15 passed |
| Post-comparison-fix private evaluator and worker operations | 7 passed, 1 real-container test skipped without opt-in environment |
| Disposable Linux PostgreSQL | Migration through 0027, concurrency/evidence tests, downgrade/re-upgrade, immutable evidence guards passed |
| Frontend unit tests | 85 passed after pending-session fix |
| Frontend production build | Passed, including /arena/missions/[slug] |
| Frontend lint | No errors; existing pipeline graph hook warning |
| Docker Desktop Linux recovery | Engine and WSL2 responsive; Docker CLI, Linux contexts and WSL distributions verified |
| Live SQL container matrix | 3 passed, including timeout/cleanup, concurrent fixtures and orphan sweep |
| Live m060/Parquet container matrix | 16 passed with digest-pinned local image and reviewed seccomp profile |
| Disposable PostgreSQL upgrade/rollback | Passed through revision 0027; rollback/re-upgrade and evidence trigger guards passed |
| 102-mission secret-safe grading matrix | 0 matrix failures across reference, incorrect, empty and syntax cases |
| Opt-in SQL/Parquet container suites | 43 passed |
| Browser exact-reference bundle scan | Passed; no exact known reference of at least 24 characters found |
| Authenticated Clerk browser smoke | Three real staging Clerk sessions: catalog 102, learner authoring denied, author/reviewer allowed, private catalog keys absent; execution disabled |
| Authenticated saved work and ownership | Attempt creation 201, save 200, restored SQL verified; author/admin access to learner attempt 404 |
| Authenticated execution gates | Queue and direct submission return 503; learner XP remains zero |
| Mobile browser geometry | No document overflow at 390px; dedicated workbench action stays in viewport |
| Private staging object storage | Existing S3 adapter upload/read/metadata/delete passed; anonymous read denied |
| Authenticated deployed storage flow | Synthetic workspace and CSV upload 201; ingestion COMPLETED; download 200 with exact content; dataset and workspace cleanup 204 |
| Final admission-gate regressions | 31 passed, 1 opt-in container check skipped |
| Iterative unordered result matching | 5 passed, 1 opt-in container check skipped; 1,100 duplicate rows and a mismatched duplicate count covered without recursive traversal |
| Python F/E9 checks | Passed; broader existing lint rules report style/framework warnings and are not clean |
| Catalog static audit | 102 definitions; no exact starter/reference matches or forbidden top-level public keys |
| Built browser assets | 57 JavaScript/source-map files; no exact known built-in references of at least 24 characters |
| Final backend with containers enabled | Passed; only the opt-in live AI provider smoke remains skipped |

The latest full regression began before the final iterative matching change; the separate focused run covers that change and its new duplicate-heavy test. The 13 full-run skips require explicitly configured real containers or a live AI provider; separately recorded container runs remain distinct evidence. The browser scan does not prove semantic non-leakage, protection of historically published solutions, or absence from every authenticated API path.

Earlier failed checks were retained as diagnostics: a cancellation fixture needed a preflight-to-inflight transition; a stress query hit the memory limit before its timer. The replacement bounded-memory query reached the real interrupt deadline and cleanup passed. Neither earlier failure was counted as passing acceptance.

Not executed: complete authenticated grading/authoring lifecycle, 102-mission authenticated solve matrix, independent penetration review, prolonged load, worker SIGKILL/daemon outage, production deployment. Production read-only inspection is separate from these missing tests.

Machine reports are ignored local .pytest-v4-*.xml files. Reproduce commands and runtime image requirements are in ARENA_V4_DEPLOYMENT.md.

## Staging acceptance findings

The initial 401s were correctly rejected pending Clerk sessions with a required organization task. Dedicated staging organization membership and normal session activation resolved them. The app now renders required Clerk tasks instead of an empty redirect state; two frontend regressions cover protected-content exclusion.

Mobile review found min-content sizing clipped workbench content despite no document overflow. Grid tracks now shrink and action controls wrap. Authenticated desktop/mobile screenshots are saved in ignored frontend/.test-tmp files.

A direct disabled-environment submission with invalid SQL initially recorded a failed result before reaching the execution gate. No code ran and no XP was awarded. The gate now precedes validation and existing-result replay; production/staging regressions verify no new submission evidence. The synthetic staging failure record is retained as historical evidence.

The final authenticated smoke ran against Preview `dpl_2HABXQzNPNqWanM3xHB6BfBerzZu` through the staging domain. Catalog privacy checks recursively inspect nested response keys. Its synthetic CSV traversed real Clerk authentication, the deployed API, isolated PostgreSQL and the private staging object bucket. This does not validate Arena grading, production storage, or multi-browser compatibility.
