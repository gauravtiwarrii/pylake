# Arena API

Prefix: `/api/v1/arena`. All endpoints require a valid Clerk bearer token. Other
users' attempt identifiers return 404. UUIDs are untrusted identifiers, not access.

| Method and path | Request / behavior |
|---|---|
| GET `/missions` | Stored published definitions, public data, account completion and latest attempts |
| GET `/dashboard` | Account-backed XP, rank, completion/activity, recent attempts and recommendation; unavailable features remain empty |
| POST `/attempts` | `{mission_slug, idempotency_key: UUID}`; creates or replays an attempt; same key for another mission returns 409 |
| GET `/attempts/{id}` | Draft/status/revision and the exact historical public mission definition |
| PATCH `/attempts/{id}` | `{sql, revision}`; compare-and-swap save; max 20,000 characters; stale/finalized writes 409; missing revision 422 |
| POST `/attempts/{id}/run` | `{sql}`; public examples only, no grading score/XP |
| POST `/attempts/{id}/tests` | `{sql}`; public practice checks only, no XP |
| POST `/attempts/{id}/submit` | `{revision}`; immutable grading result and submission evidence; repeated revision replays result |
| GET `/attempts/{id}/submissions` | Newest first, `limit` 1–100 (default 20), `offset` >= 0; public evidence only |
| GET `/attempts/{id}/revisions` | Newest first, same pagination; saved SQL revisions |
| POST `/attempts/{id}/hints` | `{level: 1..5}`; sequential assistance; level 5 only after completion/surrender |
| POST `/attempts/{id}/surrender` | Finalizes the draft; no reward |

For compatibility, submit without a body grades the revision atomically present
when the attempt is locked. New clients should always send the revision they
reviewed. Revisionless PATCH is intentionally rejected to prevent lost updates.

Run/test responses include mode, public rows/columns, feedback, criteria,
runtime_ms and xp_awarded=0. Submit responses include the attempt projection,
result and submission (ID, revision, SQL, fingerprint, evaluator version,
assisted, hint level, timestamp). Evaluation seeds and private rows are never
response fields. Legacy completed attempts may return stored feedback without a
new submission object; they are not silently regraded.

429 indicates a rate limit. 503 indicates runtime/capacity unavailable; retry with
the same revision. An invalid public run returns a safe 422 message. A graded SQL
error is immutable failed evidence and can be followed by a new draft revision.
