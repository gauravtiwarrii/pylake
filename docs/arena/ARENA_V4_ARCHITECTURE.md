# Arena V4 architecture

Status: local candidate; production execution remains disabled.

The Vercel frontend/API is the control plane. It authenticates Clerk requests,
checks ownership, serializes draft revisions and admits bounded durable jobs.
The dedicated worker owns execution, reference evaluation and finalization.
Learner containers receive only synthetic schemas, one fixture and one query.
No API/database/Clerk/AI credentials, expected answers or Docker socket enter
them. Trusted comparison and the immutable submission/XP transaction remain
outside the learner container.

`QUEUED → STARTING → RUNNING → EVALUATING → COMPLETED` is the normal lifecycle.
Failures end in FAILED, TIMED_OUT or CANCELLED. Historical SUCCEEDED rows remain
readable. Every worker transition and finalization requires the current claim
token and an unexpired lease. Heartbeats renew every 20 seconds against a
60-second lease; attempts stop after three claims or ten minutes of queue age.
An evaluation has a 120-second total budget. Cancellation is polled at most
twice per second from the container callback. Cancelled claims retain their
physical-capacity reservation through the old lease expiry. Old results cannot
write submissions or XP after cancellation, expiry or reclamation.

The worker entrypoint forces `ARENA_SQL_EXECUTION_MODE=isolated` for legacy
SQL. This reuses historical fixtures and exact evaluator versions while moving
execution to the pinned container. Missing policy never falls back to a host
process. The performance evaluator refuses this mode until its own isolated
adapter exists. Typed JSON simulators execute bounded trusted algorithms;
they do not execute arbitrary submitted Python or pipeline code.

V4 containers have owned labels and expiry timestamps. A worker sweep removes
only labeled expired containers and verifies absence. Existing unlabelled
containers are never swept. This supports crash recovery while the worker is
restarted, but does not guarantee cleanup during daemon/host outage. Operators
must alert and reconcile the dedicated host before reopening readiness.

The candidate `private-sql-v4` evaluator accepts three to eight public cases
and eight to thirty private cases. The trusted worker loads a size-bounded
JSON asset named by SHA-256, verifies its content hash and schema, then runs
reference and learner queries in separate containers. Seed-driven row shuffles
are deterministic. Ordered or duplicate-preserving unordered comparison and
explicit absolute numeric tolerance are supported; null and boolean semantics
are preserved. Full SQL output type metadata is not yet implemented.

Private assets must be authored and delivered outside this public repository.
The new contract has no published ranked missions. Existing 102 definitions
and Git history remain practice content; moving a file cannot restore secrecy.
Never replace historical grading definitions or silently increase their case
counts. Publish reviewed new versions with fresh private assets instead.

The frontend retains the serialized autosave protocol. Dedicated
`/arena/missions/[slug]` routes ignore unrelated session recovery pointers,
label saved/completed work, offer a focus view, public dataset previews and
owner-scoped submission history. Daily practice rotates deterministically in
UTC and awards no extra XP. Mentor requests are append-only assistance events;
new attempts cannot erase that assistance provenance.
