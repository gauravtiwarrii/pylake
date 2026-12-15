# Arena V4 test report

Executed locally on 2026-12-16 against the working V4 branch. These are engineering checks, not independent security review or authenticated staging acceptance.

| Check | Result |
| --- | --- |
| Full backend regression | 868 collected; 858 passed, 10 skipped; no failures/errors |
| Focused actual-container and regression matrix | 104 passed, no skips/failures |
| Real timeout/concurrency/orphan operations plus V4 job regressions | 15 passed |
| Post-comparison-fix private evaluator and worker operations | 7 passed, 1 real-container test skipped without opt-in environment |
| Disposable Linux PostgreSQL | Migration through 0027, concurrency/evidence tests, downgrade/re-upgrade, immutable evidence guards passed |
| Frontend unit tests | 83 passed |
| Frontend production build | Passed, including /arena/missions/[slug] |
| Frontend lint | No errors; existing pipeline graph hook warning |
| Docker Desktop Linux recovery | Engine and WSL2 responsive; Docker CLI, Linux contexts and WSL distributions verified |
| Live SQL container matrix | 3 passed, including timeout/cleanup, concurrent fixtures and orphan sweep |
| Live m060/Parquet container matrix | 16 passed with digest-pinned local image and reviewed seccomp profile |
| Disposable PostgreSQL upgrade/rollback | Passed through revision 0027; rollback/re-upgrade and evidence trigger guards passed |
| 102-mission secret-safe grading matrix | 0 matrix failures across reference, incorrect, empty and syntax cases |
| Opt-in SQL/Parquet container suites | 43 passed |
| Browser exact-reference bundle scan | Passed; no exact known reference of at least 24 characters found |
| Authenticated Clerk browser acceptance | Blocked: invalid local Clerk secret and no authorized staging accounts |
| Python F/E9 checks | Passed; broader existing lint rules report style/framework warnings and are not clean |
| Catalog static audit | 102 definitions; no exact starter/reference matches or forbidden top-level public keys |
| Built browser assets | 57 JavaScript/source-map files; no exact known built-in references of at least 24 characters |
| Final backend with containers enabled | Passed; only the opt-in live AI provider smoke remains skipped |

The full regression preceded the final unordered tolerance matching fix; its focused regression passed afterward. The browser scan does not prove semantic non-leakage, protection of historically published solutions, or absence from every authenticated API path.

Earlier failed checks were retained as diagnostics: a cancellation fixture needed a preflight-to-inflight transition; a stress query hit the memory limit before its timer. The replacement bounded-memory query reached the real interrupt deadline and cleanup passed. Neither earlier failure was counted as passing acceptance.

Not executed: authenticated three-role Playwright acceptance, deployed mobile/desktop acceptance, 102-mission authenticated solve matrix, independent penetration review, prolonged load, worker SIGKILL/daemon outage, production deployment. Production read-only inspection is separate from these missing tests.

Machine reports are ignored local .pytest-v4-*.xml files. Reproduce commands and runtime image requirements are in ARENA_V4_DEPLOYMENT.md.
