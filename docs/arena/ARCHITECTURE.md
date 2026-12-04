# Arena architecture

## Implemented foundation

Arena reuses Clerk authentication, SQLAlchemy sessions, Alembic, the read-only SQL
validator, database rate limits, request identifiers and PyLake design tokens.
The two existing missions remain the only published content.

`ArenaMissionVersion` freezes the mission definition, its SHA-256 digest and the
evaluator contract. Migration 0021 seeds the original v1 definitions from a
frozen adjacent JSON artifact. Catalog reads use these stored definitions;
changing source without increasing the version does not replace a published
definition. Unknown historical versions fail closed.

`ArenaAttempt` is the editable projection. PATCH requires an expected revision;
the update predicate includes owner, revision and IN_PROGRESS state. A matching
lost-response retry returns the existing revision. Every actual edit appends an
`ArenaDraftRevision`. Clients must upgrade to the revision-aware save protocol;
revisionless writes receive 422 rather than risk lost updates.

Submission locks the owning user and attempt in a transaction, checks the exact
revision, executes bounded grading, appends an `ArenaSubmission` and an audit
event, and updates the projection. A passing result adds at most one XP ledger
entry per user/mission/version. Reward conflicts use a savepoint. Failed results
leave the draft editable; resubmitting an unchanged revision replays its stored
result. A process crash rolls back the transaction, allowing safe retry.

Completed and surrendered attempts are read-only. Submission, version, draft
revision and audit records reject ORM mutations; migrated databases also reject
direct UPDATE/DELETE of evidence. A trigger guards finalized attempt content.
Hint levels may increase after completion, but earlier submission assistance
snapshots never change. Any prior hint or surrender on the same mission marks
future submissions assisted, including submissions from a different attempt.

## Execution boundary

Run Code executes public example rows. Run Tests compares public results with
the public contract. Neither writes submission evidence or awards XP. Submit
Solution evaluates both public rows and seeded private cases. Only public query
output and pass/fail summaries leave the grader. Seeds are stored per submission.

SQL runs in a fresh Python child that imports DuckDB but no application modules.
The child receives only synthetic schema/rows/SQL, has a scrubbed environment
and temporary working directory, and is killed after five seconds. DuckDB has a
three-second interrupt, one thread, 128 MB limit, no spill storage or external
access, disabled extension loading and locked settings. This is a development
containment layer, not a production OS sandbox. Production execution returns 503.

## Frontend reliability

`ArenaDraft` serializes saves, debounces for 650 ms and retries transient failures
at 500/1000/2000 ms. Saves complete before submit, mission switching or link
navigation. Failed/conflicting saves retain local text, show Failed, and expose
retry and explicit server reload. Tab-local recovery copies survive reloads;
recovery requires user action. Native page unload warns while requests or edits
remain pending. The last attempt is restored through an owner-scoped GET.

## Remaining architecture

Dedicated routes, Monaco panels, incident workspaces, generalized evaluators,
competency progression, AI mentor, passport, competitions, faculty and admin
features are tracked in IMPLEMENTATION_MANIFEST.md. No normal workspace is
created, modified or attached by Arena execution. Existing lakehouse/pipeline,
quality, Copilot and Academy services are integration targets, not claimed
completed integrations.
