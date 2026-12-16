# Controlled staging worker — 2026-12-16

The authorized Docker Desktop Linux engine hosts the worker. This is an on-demand staging host, not a dedicated production VM. Production execution remains unconditionally denied.

The trusted controller runs as UID/GID 65532, read-only, with 1 CPU, 1 GiB memory, 128 processes and no added Linux capabilities. Only this controller has the Docker socket and staging database login. Socket access is equivalent to daemon administration; it must never be exposed to learner containers. No Clerk, storage, AI or production credentials are injected.

Learner execution uses the existing digest-pinned SQL image and seccomp profile. Each fixture gets a separate disposable container: UID/GID 65532, network none, read-only root, dropped capabilities, no-new-privileges, 0.5 CPU, 256 MiB memory/no extra swap, 64 processes, 64 file descriptors and a 16 MiB noexec temporary filesystem. SQL interrupts at three seconds; outer container and job deadlines bound cleanup. No host paths, daemon socket or worker environment are mounted into learners.

Live defensive assertions passed for UID, seccomp, zero capabilities, no-new-privileges, missing host credentials/socket, denied root writes, denied external connection and cgroup CPU/memory/PID limits. Reproduce with `python scripts/verify_arena_isolation.py` and the configured digest/profile. These are internal checks, not independent review.

## Build and launch

`Dockerfile.arena-worker` pins the existing dependency image. Extract `/usr/local/bin/docker` from `docker:27-cli@sha256:851f91d241214e7c6db86513b270d58776379aacc5eb9c4a87e5b47115e3065c` into ignored `backend/arena_sandbox/docker-cli` using a disposable named extraction container. The build verifies SHA-256 `242c7a8de606afba2acada7c7af00d77f92c3601678b2f3a60911b49a892c722` and executes `docker --version`. Do not commit or upload that binary to Vercel.

An initial disk-full build produced a zero-filled CLI file. Startup failed closed. Clearing disposable pip/npm caches restored space; an explicitly extracted, checksum-verified binary resolved the damaged cross-stage copy. Keep adequate host disk headroom and place pytest/native temporary directories on D: while this machine is capacity constrained. Never prune persistent Docker volumes to work around this.

Launch the controller with a private ignored env file containing only the staging database URI, `APP_ENV=staging`, `ARENA_STAGING_EXECUTION_ENABLED=true`, the pinned SQL image and `/app/seccomp.json` profile. Use the controller limits above, a Docker socket mount, supplementary socket group 0 on this host, and a 64 MiB tmpfs. The image sets `ARENA_WORKER_PROCESS=1` and isolated SQL mode. No public health port is exposed. Docker's healthcheck reads loopback `/readyz`.

The worker proves a real synthetic SQL execution before writing the `arena-v4-staging` heartbeat. It refreshes that record every 20 seconds; admission requires an ONLINE heartbeat younger than 150 seconds. SIGTERM marks SHUTDOWN. Abrupt process loss expires naturally. Stop the worker outside acceptance windows to allow the free database to suspend; it is not configured for automatic restart.

## Admission and rollback

Only the separate staging project's Preview has the opt-in flag, the three dedicated test account IDs and the mission allowlist. Initially allowed: `customer-retention-sql`, `payment-duplicate-audit`. Admission also checks the evaluator family. Unsupported catalog entries remain visible practice content but cannot execute remotely. Direct API evaluation stays disabled. A production environment is denied even if every staging flag is set.

Disable the Preview opt-in and deploy to close admission, or stop the controller immediately (new admission closes on shutdown heartbeat/staleness). Preserve queued jobs and immutable results. Never relabel production as staging. Roll back the staging domain only to a verified Preview; preserve database additions and evidence.

## Executed acceptance

- Real signed learner browser: Run Code, Run Tests, Submit Solution, visible result table and feedback passed. Submission scored 100; XP became 120; replay retained one submission.
- Incorrect, syntax-error and empty submissions produced zero scores. Cancellation passed. Author and admin could not read the learner's job (404).
- Desktop/mobile screenshots show genuine results; no document overflow at 390px.
- Actual controller SIGKILL during RUNNING, restart, lease reclamation and second attempt passed. The recovered long SQL query reached TIMED_OUT; tries=2 and submission count=0. Observed recovery elapsed 101,295 ms.

Author reference validation still uses its legacy synchronous API path and remains disabled on staging. It requires a separate durable worker validation workflow before full author/admin publication acceptance. No unverified mission was published.
