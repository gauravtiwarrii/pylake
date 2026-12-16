# Arena V4 test report

Executed locally and on isolated staging on 2026-12-16 against the working V4 branch. These are engineering checks and limited authenticated smoke acceptance, not independent security review or full workflow acceptance.

## Storage recovery verification — 2026-12-17

Docker Desktop restarted with bounded WSL2 resources. Approved unused build-cache pruning reclaimed 24.52 GB inside Docker, but did not achieve the 15–20 GiB C: free-space target. All nine original container identities/images/mounts and 21 original volumes were verified against the backup inventory. All 21 volume archives have readable headers and freshly verified SHA-256 checksums. The existing PostgreSQL container passed health and catalog checks before its graceful maintenance shutdown. A full stopped Docker data-disk backup also passed decompression/SHA-256 verification: 33.433 GiB source, 17.171 GiB compressed, with Desktop settings retained. Final C: free was 10.36 GiB (net +2.605 GiB); D: free 8.20 GiB. Compaction requires separate approval/elevation; migration remains capacity-blocked. See [storage recovery evidence](ARENA_V4_STORAGE_RECOVERY.md).

The fresh disposable PostgreSQL runner **passed**, using the digest-pinned existing dependency image and current read-only source mounts. It completed migrations, selected integrity/job/execution/competition tests (one opt-in sandbox check skipped), rollback/re-upgrade, historical evidence downgrade rejection and 0027 consent/appeal guards. Its custom-format dump restored successfully into a separate synthetic database: **57 tables**, exact canonical row contents, constraint/index/trigger counts, and append-only submission mutation rejection all passed.

A separate recovery check restored the checksummed **existing local PostgreSQL volume archive** into a newly created volume and started PostgreSQL with `--network none`. All **25 public tables and exact canonical row contents matched** the original local database. The original volume was untouched. The disposable restored container was stopped and removed; its new volume remains retained under the user's no-volume-deletion rule. Other volume archives have checksum/header verification only. No production restore or data access occurred.

The live learner-container isolation probe passed all assertions: non-root, seccomp, no-new-privileges, no effective capabilities, no credentials/socket, read-only root, network denied, and exact memory/CPU/PID limits. The strict mission matrix completed **102 definitions, zero failures**, replacing the prior 11-infrastructure-failure artifact. This checks reference/incorrect/empty/syntax/public-boundary behavior, not complete ranked edge-case acceptance; the matrix retains explicit unverified categories and publication blockers. The staging controller remains stopped during storage maintenance; production execution remains disabled.

## Previous verification interruption (superseded only by checks above)

After the successful regression/load runs below, Docker Desktop became unavailable and C: filled again (approximately 0.19 GiB free after moving disposable updater cache). Docker reports that it cannot start. The staging worker is therefore unavailable; admission requires a fresh heartbeat and fails closed after its expiry. No production deployment or database volume was changed.

The stricter mission-matrix rerun recorded **11 infrastructure failures** (`ExecutionUnavailable` on reference checks) among 102 definitions. The current JSON preserves these failures; earlier zero-failure runs do not replace them. Five focused matrix tests verify that unavailable runtimes, timeouts and unexpected exceptions cannot count as correct answer rejection. Error output includes exception class names only. The combined matrix/staging-policy focused suite passed all 15 tests.

A new disposable PostgreSQL dump/restore check was implemented but **has not passed**: the first run could not connect to Docker, and the second test-image build failed with disk-related I/O errors before the restore phase. The runner now supports reusing an existing digest-pinned dependency image with current source mounted read-only, avoiding a fresh dependency build. Python compilation passed; real restore assertions remain pending. Existing successful migration/concurrency evidence below does not constitute a successful backup restore.

## Controlled execution follow-up

Preview `dpl_8T4tWMK69S7K6ednYGPJKCuFAuyS` enabled only two verified SQL missions for three dedicated test identities after a real learner-container isolation probe and worker readiness passed. The browser's actual Run Code, Run Tests and Submit Solution controls completed through the isolated worker and displayed genuine feedback. Correct submission score=100, XP=120, one immutable submission on replay; incorrect/syntax/empty scores=0. Cancellation and author/admin cross-owner job 404 checks passed. Observed browser job waits: run 18,999 ms, tests 14,540 ms, submit 22,930 ms. These few measurements are not sustained-load percentiles.

Actual worker SIGKILL/restart: expired claim reclaimed, tries=2, real SQL timeout, zero submission evidence; 101,295 ms observed. Non-root/network/filesystem/capability/secret/cgroup isolation assertions passed. The staging branch no longer expires December 23; no paid renewal.

The first new all-container full regression was interrupted after failures under host resource pressure; it is not a passing result. The clean serial rerun identified a settings-injection regression in the evaluator gate. Passing the evaluator's active settings into the shared policy fixed it. The final all-container suite passed **889 tests, with 1 skip and zero failures/errors**, in 732.396 seconds. All 12 previously skipped SQL/Parquet/container checks ran. The remaining skip is `test_configured_provider_returns_profile_plan`, an opt-in live AI-provider call; no paid provider call was made. The focused staging admission suite also passed all 10 cases. Frontend 85 tests and the build passed after the staging mission-control UI change.

Preview `dpl_9sd1xDrRua3Rh9XLkh43Pu6JLCsL` built successfully and was assigned to the staging domain after the full regression passed. Authenticated post-deployment checks passed for private-key exclusion from all 102 catalog entries, disabled execution buttons on an unapproved mission and learner authoring denial.

Bounded load passed 30/30 public-run jobs with two real authenticated clients, zero job/client failures, 457,951 ms total duration and 3.93 jobs/minute. End-to-end p95/p99 were 32,978/33,865 ms; execution p95/p99 were 6,800/8,011 ms. Forty-six controller resource samples had no collection errors. See ARENA_V4_LOAD_TEST_REPORT.md for methodology, full percentiles and limitations; this does not establish production capacity.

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
| Initial authenticated Clerk browser smoke | Three real staging Clerk sessions: catalog 102, learner authoring denied, author/reviewer allowed, private catalog keys absent; execution was disabled for this baseline |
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

The final 890-test collection includes the iterative matching change and its duplicate-heavy regression, together with all available real-container opt-ins. Only the live AI-provider smoke remains skipped. The browser scan does not prove semantic non-leakage, protection of historically published solutions, or absence from every authenticated API path.

Earlier failed checks were retained as diagnostics: a cancellation fixture needed a preflight-to-inflight transition; a stress query hit the memory limit before its timer. The replacement bounded-memory query reached the real interrupt deadline and cleanup passed. Neither earlier failure was counted as passing acceptance.

Not executed: complete authenticated grading/authoring lifecycle, 102-mission authenticated solve matrix, independent penetration review, prolonged load, worker SIGKILL/daemon outage, production deployment. Production read-only inspection is separate from these missing tests.

Machine reports are ignored local .pytest-v4-*.xml files. Reproduce commands and runtime image requirements are in ARENA_V4_DEPLOYMENT.md.

## Staging acceptance findings

The initial 401s were correctly rejected pending Clerk sessions with a required organization task. Dedicated staging organization membership and normal session activation resolved them. The app now renders required Clerk tasks instead of an empty redirect state; two frontend regressions cover protected-content exclusion.

Mobile review found min-content sizing clipped workbench content despite no document overflow. Grid tracks now shrink and action controls wrap. Authenticated desktop/mobile screenshots are saved in ignored frontend/.test-tmp files.

A direct disabled-environment submission with invalid SQL initially recorded a failed result before reaching the execution gate. No code ran and no XP was awarded. The gate now precedes validation and existing-result replay; production/staging regressions verify no new submission evidence. The synthetic staging failure record is retained as historical evidence.

The final authenticated smoke ran against Preview `dpl_2HABXQzNPNqWanM3xHB6BfBerzZu` through the staging domain. Catalog privacy checks recursively inspect nested response keys. Its synthetic CSV traversed real Clerk authentication, the deployed API, isolated PostgreSQL and the private staging object bucket. This does not validate Arena grading, production storage, or multi-browser compatibility.
