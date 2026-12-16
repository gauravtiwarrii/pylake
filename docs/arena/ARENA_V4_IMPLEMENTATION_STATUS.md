# Arena V4 implementation status

Updated 2026-12-16. Local candidate, not production-ready. Production remains unchanged and execution-disabled.

Latest state: Docker Desktop cannot start after C: disk exhaustion; local worker execution is currently unavailable. The stricter matrix retains 11 infrastructure failures and the new disposable restore check has not run successfully. Combined matrix/policy regressions pass 15 tests. Recover host capacity before resuming container acceptance. The successful execution/load evidence below predates this interruption.

Controlled staging update: the authorized Docker Desktop Linux worker now serves two verified SQL missions for three allowlisted test accounts. Real browser run/test/submit, grading, history, XP, cancellation, ownership, and SIGKILL/lease recovery passed. See ARENA_V4_STAGING_WORKER.md. The staging branch's December 23 expiration was removed on its verified free plan. Full author/admin publishing and catalog-wide execution acceptance remain incomplete.

| Area | Implemented and locally verified | Remaining |
| --- | --- | --- |
| Execution | Durable states, lease fencing, cancellation, 120-second deadline, isolated SQL, controlled staging browser execution and actual SIGKILL recovery | Dedicated reviewed production worker, daemon-outage and sustained load acceptance |
| Grading privacy | Public allowlists, 102-mission inventory, browser bundle exact-reference scan, private digest-pinned SQL adapter | Fresh ranked assets for every mission, full type/property checks and authenticated leakage testing |
| Sandbox | Real SQL/Parquet containers, cancellation and timeout cleanup, expired-container sweep, loopback health | Independent host/runtime review, cleanup-failure capacity recovery audit |
| UI | Dedicated mission route, focus mode, public dataset preview, starter/saved-work labels, reset confirmation, undo/redo, history; authenticated desktop/mobile smoke | Further editor/workbench polish and full workflow visual acceptance |
| Progression | Existing immutable XP/evidence preserved; UTC daily practice, mentor-assisted attribution | Expanded ranked seasons/competitions require fresh secure assessment content |
| Runtimes | SQL and Parquet real isolated execution; other existing families remain explicit simulators | Real Spark/Kafka/Airflow/dbt deployment and acceptance; no compatibility claims |
| Mentor/career/admin | Mentor audit/locking and starter review strengthened; existing portfolio/review workflows preserved | Full authenticated learner/author/admin journeys, expanded career/admin functionality |
| Staging | Live Preview and staging domain; separate database/login/queue/private bucket; three real Clerk test accounts verified | Hosted execution worker, complete grading/authoring acceptance |

Do not treat scaffold APIs or simulations as completed real runtimes. Existing public-source references cannot become secure ranked assessments merely by hiding response fields. Historical submissions, XP and mission versions have not been rewritten.

See ARENA_V4_TEST_REPORT.md, ARENA_V4_SECURITY_REVIEW.md and ARENA_V4_RELEASE_CHECKLIST.md for evidence and open gates.
