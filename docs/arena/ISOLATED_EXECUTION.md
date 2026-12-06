# Arena isolated execution boundary (development implementation)

Status: implemented adapter and durable lab leases; **production execution remains disabled**. The existing API admission gate, queue worker gate, and evaluator gate still reject production execution. The local Python SQL child remains a development-only process.

## Dedicated worker design

The proposed deployment runs the queue consumer on a dedicated host with no API listener or ordinary user workspace access. Its only application credentials are the minimum needed to claim Arena jobs and read immutable mission snapshots. It passes each synthetic fixture plus learner SQL to `app.arena.isolated_runtime.run_sql` through stdin. The Docker client starts a one-shot container from a reviewed image pinned to a registry SHA-256 digest; the image contains only Python, DuckDB, and `sql_worker.py`. Container stderr is discarded. Audit callbacks receive a random execution ID and an event code, never SQL, fixture rows, expected outputs, credentials, or user content.

The runner specifies non-root UID/GID 65532, no network, read-only root, no capabilities, no new privileges, an explicit seccomp profile, private IPC, 64 PIDs, 256 MiB memory and swap, half a CPU, 64 file descriptors, a 16 MiB `noexec` temporary filesystem, a 5-second default wall deadline, 1 MiB input, and 256 KiB output. It creates no bind mounts and passes no environment variables to the container. Cancellation kills the Docker client and force-removes its named container. Cleanup failure is reported as an unavailable sandbox and requires operator investigation.

The build context is `backend/` and the image recipe is `backend/arena_sandbox/Dockerfile`. A reviewed, digest-pinned Python base must be passed as `PYTHON_BASE`, and the built image must be pushed and referenced by its immutable registry digest. The caller must supply an absolute, existing seccomp profile path. The profile and image require independent review; this repository does not claim those reviews have happened.

## Lab resource broker

Migration 0025 adds owner-scoped `arena_lab_leases` and append-only `arena_lab_events`. `reserve_lab` checks that the attempt is in progress and belongs to the user, serializes admission with a PostgreSQL advisory transaction lock, and enforces at most 20 global and one active lab per user by default. Namespace and claim token are generated server-side. A partial unique index prevents two active leases for one attempt. A lease expires within 15 minutes. `release_lab` requires owner and claim token, calls physical cleanup before closing the lease, and is idempotent. `expire_labs` retries failed cleanup and leaves the lease active, continuing to consume quota. The broker accepts no workspace identifier or caller-selected namespace.

The lab broker does **not** launch a lab or enable Hard missions. A disposable namespace driver, network policy, storage lifecycle, resource isolation, cancellation wiring, per-tenant quotas, abuse alerts, and cross-tenant tests in the deployed runtime are still required. Do not expose the broker functions directly as an API.

## Required integration and release evidence

1. Deploy the dedicated worker on a separate host or node pool with a restricted container runtime endpoint. Keep the API host unable to start user-code containers.
2. Wire the worker claim path to `run_sql` with lease-aware cancellation and persistent audit events. Preserve the existing fenced result commit and historical grading compatibility.
3. Build and review the pinned image and seccomp profile; run adversarial SQL, resource exhaustion, network, filesystem, identity, secret isolation, timeout, cancellation, and cleanup tests against that actual runtime.
4. Implement and test the lab namespace driver, expiry sweeper, cross-tenant isolation, and quotas under concurrent PostgreSQL transactions.
5. Complete independent security and operational review. Only then consider a separate explicit change to remove production gates.

Local unit tests cover command policy, fail-closed errors, private input handling, cleanup behavior, broker ownership and quota, expiry, and SQLite migration upgrade/downgrade/re-upgrade. They do not establish production sandbox safety.
