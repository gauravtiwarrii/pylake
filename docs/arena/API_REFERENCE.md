# Arena API

Prefix: `/api/v1/arena`. All endpoints except `/catalog` require a valid Clerk bearer token. Other
users' attempt identifiers return 404. UUIDs are untrusted identifiers, not access.

| Method and path | Request / behavior |
|---|---|
| GET `/catalog` | Public, cache-safe metadata with `q`, exact `category`/`difficulty`, `limit` 1–50 (default 10), and `offset` >= 0; returns `total` and `next_offset` without account or private grading fields |
| GET `/missions` | Stored published definitions, public data, account completion and latest attempts |
| GET `/dashboard` | Account-backed XP, level, skill coverage, achievements, completion/activity, recent attempts and recommendation; no global leaderboard is synthesized |
| GET `/portfolio` | Owner-scoped passing, versioned submission evidence; `limit` 1–50 (default 20), `offset` >= 0; returns score, evaluator version, assistance flag, fingerprint and verification time |
| GET `/career` | Owner-scoped internal practice pathways, actual passing mission evidence, unmet criteria, skill coverage, and next unfinished published mission; no hiring claim |
| POST `/attempts` | `{mission_slug, idempotency_key: UUID}`; creates or replays an attempt; same key for another mission returns 409 |
| GET `/attempts/{id}` | Draft/status/revision and the exact historical public mission definition |
| PATCH `/attempts/{id}` | `{sql, revision}`; compare-and-swap save; max 20,000 characters; `sql` contains JSON text for `pipeline-config-v1`; stale/finalized writes 409; missing revision 422 |
| POST `/attempts/{id}/run` | `{sql}`; public examples only, no grading score/XP; accepts the mission's SQL or JSON text |
| POST `/attempts/{id}/tests` | `{sql}`; public practice checks only, no XP |
| POST `/attempts/{id}/submit` | `{revision}`; immutable grading result and submission evidence; repeated revision replays result |
| GET `/attempts/{id}/report` | Owner-scoped summary of the latest persisted grading submission, historical mission version, feedback, criteria, assistance, fingerprint, and XP from the ledger; 409 before grading; no code, evaluation seed, or protected cases |
| GET `/attempts/{id}/submissions` | Newest first, `limit` 1–100 (default 20), `offset` >= 0; public evidence only |
| GET `/attempts/{id}/revisions` | Newest first, same pagination; saved SQL revisions |
| POST `/attempts/{id}/hints` | `{level: 1..5}`; sequential assistance; level 5 only after completion/surrender |
| POST `/attempts/{id}/mentor` | `{mode: "concept" | "next_step" | "debug"}`; owner-scoped Academy lesson guidance; AI only for an enrolled, authorized development workspace; no learner SQL or private grading data sent |
| POST `/attempts/{id}/surrender` | Finalizes the draft; no reward |

For compatibility, submit without a body grades the revision atomically present
when the attempt is locked. New clients should always send the revision they
reviewed. Revisionless PATCH is intentionally rejected to prevent lost updates.

Run/test responses include mode, public rows/columns, feedback, criteria,
runtime_ms and xp_awarded=0. Submit outcomes include measured `runtime_ms`,
safe criterion feedback, and the XP ledger delta; a repeat submit reports zero
new XP. `query-performance-v1` submissions also report measured candidate,
baseline, and budget rows scanned over two seeded workloads. Submit responses include the attempt projection,
result and submission (ID, revision, SQL, fingerprint, evaluator version,
assisted, hint level, timestamp). Evaluation seeds and private rows are never
response fields. Legacy completed attempts may return stored feedback without a
new submission object; they are not silently regraded.

429 indicates a rate limit. 503 indicates runtime/capacity unavailable; retry with
the same revision. An invalid public run returns a safe 422 message. A graded SQL
error is immutable failed evidence and can be followed by a new draft revision.

## Mission authoring

All `/authoring` endpoints require a Clerk subject in the server-configured
`ARENA_AUTHOR_IDS` allowlist. The default empty allowlist denies access. Draft
definitions include private reference SQL and protected fixtures and must never
be cached or exposed to ordinary mission clients. The `/arena/authoring` UI uses
these endpoints; independent review requires a different allowlisted author.

| Method and path | Request / behavior |
|---|---|
| GET `/authoring/drafts` | Own drafts, including definition and revision |
| GET `/authoring/reviews` | Up to 100 other authors' drafts awaiting review |
| POST `/authoring/drafts` | `{definition}`; validates and creates revision 1 |
| PATCH `/authoring/drafts/{id}` | `{revision, definition}`; owner-only compare-and-swap edit while DRAFT |
| POST `/authoring/drafts/{id}/request-review` | `{revision}`; locks the validated draft for review |
| POST `/authoring/drafts/{id}/review` | `{revision, approved}`; independent review, reference evaluation on approval |
| POST `/authoring/drafts/{id}/publish` | `{revision}`; owner publishes unchanged APPROVED draft as an immutable version |
| GET `/authoring/versions/{slug}` | Published version numbers, fingerprints, evaluator versions, and active selection; no private definition |
| POST `/authoring/versions/{slug}/select` | `{version, expected_version}`; compare-and-swap selection of a published version for new attempts; stale request 409 |

Publishing and review approval return 503 outside local/development/test until
the isolated author-validation runtime is reviewed. Selecting a previously
published version changes only new attempts. Existing attempts and submissions
continue to use their stored version snapshots. Selection events are append-only.

## Competitions

All competition endpoints require Clerk authentication. Creation also requires
an author subject in `ARENA_AUTHOR_IDS` and a local/development/test
environment; production creation returns 503 until isolation review. Each
competition pins one published mission version and has a fixed time window.
Definitions and enrollments are append-only. Rankings use pseudonyms only and
count a user's first 100-point, unassisted, passing submission after enrollment
from an attempt started in the window on the pinned evaluator version.

| Method and path | Request / behavior |
|---|---|
| GET `/competitions` | List definitions with `limit` 1–100 and `offset` >= 0 |
| POST `/competitions` | Allowlisted development organizer creates `{slug,title,mission_slug,mission_version,opens_at,closes_at}`; window must be future and at most 30 days |
| GET `/competitions/{slug}` | Competition metadata for an authenticated user |
| POST `/competitions/{slug}/enrollment` | Enroll current account once; returns stable pseudonym; closed or unavailable mission version returns 409 |
| GET `/competitions/{slug}/me` | Current account's pseudonym and enrollment time, or 404 |
| GET `/competitions/{slug}/leaderboard` | Actual verified rankings with `limit` 1–100 and `offset` >= 0; returns enrolled and verified counts, with an empty array when no one qualifies |
