# Arena V3 security review

Date: 2026-12-05. Scope: repository architecture and code paths relevant to
Arena V3 planning. This is an internal design review, not a penetration test,
external audit, or production approval.

## Findings

| Severity | Finding | Current control / required action |
|---|---|---|
| Critical release blocker | The SQL child process is not an OS sandbox. | Production execution is disabled. Keep it disabled until the separate worker/broker boundary has non-root identity, network isolation, cgroups/job objects, restricted capabilities/syscalls, bounded ephemeral storage, quotas, and cleanup tests. |
| High | Author configuration is an operational security boundary. | The API now uses a server-configured Clerk subject allowlist, `ARENA_AUTHOR_IDS`, which defaults to empty. Deny when absent; never derive global author privileges from workspace roles or request data. Production review remains blocked because reference evaluation is disabled there. |
| High | Hidden fixtures and reference outputs are sensitive grading data. | Keep them server-side, versioned, and out of public serialization, AI context, logs, and errors. Repository source and Git history are not a secrecy boundary. |
| High | Historical evidence must survive schema and product changes. | Keep migrations additive; preserve the frozen 0021 seed, attempts, snapshots, submissions, audit events, and rewards. Downgrades must refuse evidence loss. |
| Medium | Process-local rate/concurrency limits do not provide distributed quotas. | Retain current protection for development; require global quotas, queue bounds, abuse monitoring, and per-tenant limits before production assessment. |
| Medium | AI assistance can disclose hidden grading context if wired carelessly. | Mentor context may include public mission text and the current user's own work only. Exclude hidden rows, expected outputs, private author notes, credentials, and other users' data. |
| Medium | Lab execution could cross into ordinary workspace data or resources. | Use a separate resource broker and disposable namespace with explicit owner checks, quotas, expiry, network policy, and deterministic cleanup. Never accept arbitrary workspace IDs as an execution target. |
| Medium | User code and browser recovery data are untrusted. | Keep current SQL validation and same-origin draft recovery boundaries. Do not store credentials in drafts; show save acknowledgement and errors rather than implying durability. |
| Open | Account deletion and evidence retention policy are not implemented. | Define an authorized retention/archive/anonymization process before offering account-erasure guarantees. Do not bypass append-only protections with manual table deletion. |

## Verified current boundary

- User APIs use the Clerk bearer verifier and scope Arena attempts to their
  owner.
- Authoring routes require a configured Clerk subject allowlist; author review
  requires a different allowlisted subject from the draft author.
- Published versions are inserted as immutable `ArenaMissionVersion` records;
  authoring events are append-only and protected by database triggers.
- Public mission serialization uses an explicit allowlist; hidden fixtures and
  expected outputs are not learner-facing API fields.
- SQL validation rejects unsafe statement classes and scopes the query to the
  mission relation. The worker strips application credentials and limits SQL
  execution/output, but its process still shares the host OS identity.
- Production/staging evaluation fails closed until an isolated runtime is
  reviewed.
- Workspace roles are workspace-scoped; no global Arena author permission is
  currently available.

These controls do not establish protection against a host compromise, a
privileged repository reader, or an operator with grading-database access.

## Required authoring controls

The implemented global author allowlist is configuration-controlled and default
empty. All draft creation, review, and publish operations authenticate the user
and authorize the Clerk subject on the server for every request. Published
versions are immutable. Changes create a new version and an append-only event.
Never accept a role, author ID, or publication state from the client as
authorization evidence. Approval executes the private reference SQL through
the current development evaluator, so it fails closed outside local,
development, and test environments until an isolated reviewer runtime exists.

## Required release evidence

- Negative authorization tests for unauthenticated and non-allowlisted users.
- Hidden-fixture non-disclosure tests for API, mentor, errors, and logs.
- SQL adversarial and resource-exhaustion tests in the actual execution
  boundary.
- Lab cross-tenant/network/cleanup tests.
- Migration and rollback tests proving existing evidence remains intact.
- Operational review of quotas, secrets, audit logging, retention, alerting, and
  incident response.

See [deployment requirements](DEPLOYMENT.md) and the
[release checklist](ARENA_V3_RELEASE_CHECKLIST.md).
