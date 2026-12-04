# Arena security boundary

## Current controls

- Every user API requires the existing Clerk bearer verifier; attempts, history,
  drafts, hints and execution check ownership. No authentication bypass was added.
- Public mission serialization uses an allowlist. Seeds, generated private rows,
  expected hidden outputs and internal mission definitions are never API fields.
- SQL uses the existing read-only parser plus mission table scoping. DuckDB
  resolves aliases so valid CTE/window alternatives are accepted. File/network
  access, extension installation/loading, mutation and multiple statements are
  denied. Worker errors never echo private values or SQL engine diagnostics.
- Per-user execution limit is 30 requests per configured rate window (default
  900 seconds), shared across run, tests and submit. Attempt creation allows 60.
  A process-local semaphore admits two workers. This is not a distributed quota.
- Worker environment excludes database, Clerk, AI and object-storage credentials.
  The working directory is disposable. Results are capped at 200 rows, 20 columns,
  16 KiB per string cell and 256 KiB total encoded output.
- CAS prevents stale draft writes; transaction locks serialize submission and
  assistance. Unique constraints prevent duplicate submission/reward records.
- SQL/results are immutable evidence after grading. Audit events contain hashes,
  revision, assistance, score and pass/fail, not private fixtures or credentials.

## Explicit limitations

The child process shares the host OS identity. DuckDB limits are not an OS memory
or CPU boundary, and disabled external access is not network namespace isolation.
Production/staging execution is deliberately disabled. Do not expose the local
development runtime as a production assessment worker. Python, shell, terminal
and arbitrary pipeline execution are unavailable.

Production needs a separate, reviewed worker/broker with non-root identity,
read-only root filesystem, network isolation, resource cgroups/job objects,
restricted capabilities/syscalls, ephemeral volumes, bounded queues and global
quotas. The API must not receive an unrestricted Docker socket.

Source-controlled synthetic generator algorithms are not secret. Random seeds
and private per-submission data are protected by server/database access. The
repository still contains evaluator reference queries in regression tests; it
must not be distributed as a secret assessment bank. Keep high-stakes reference
implementations and authoring tests in access-controlled storage/packages before
claiming source-level secrecy. Existing git history cannot be made secret by
deleting a working-tree file.

Assistance records only assistance provided through PyLake; they cannot prove
absence of outside help. Legacy attempts are retained but are not retroactively
converted into new immutable evidence or certified as unassisted. Fingerprints
are integrity identifiers, not proof of plagiarism.

Draft recovery text lives in same-origin sessionStorage and must be treated as
user code; do not place credentials in solutions. Browser Back navigation can
unmount the component before a save completes; the recovery copy preserves edits
but is not a substitute for server acknowledgement. Private browsing/storage
restrictions can make this recovery unavailable.

The migration's append-only triggers intentionally prevent cascade erasure of
graded evidence. A future account-erasure/retention process needs a separately
authorized archival/anonymization policy. No such administrative action is
exposed by this change.
