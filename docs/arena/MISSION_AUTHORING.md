# Mission authoring

Only two missions are currently published. A target of 20/100 is not an achieved
content count. Do not add a catalog entry until its public and private evaluation
tests pass, including incorrect, hardcoded and alternative valid solutions.

The two original missions remain in `backend/app/arena/catalog.py`. Authorized
authors can create additional persistent drafts at `/arena/authoring`, request
independent review, and publish immutable versions in local/development/test.
Each mission defines
its slug/version, title, track/difficulty, business context, requirements,
acceptance criteria, public synthetic table/schema/rows, expected public output,
XP and progressive hints. Starters must be incomplete and contain no answer.
`public_mission` is an allowlist: new internal fields are private by default.

Publish changed content under a new version. Authors can select an earlier
published version for new attempts; that action is audited and leaves historical
attempts on their original versions. Database snapshots are immutable;
never update an existing version to fix grading silently. Preserve previous
evaluator code/contracts and runtime dependency pins for replay. Migration 0021's
`arena_v1_catalog.json` is a frozen historical artifact, not an editable catalog.

Private cases are generated from a cryptographically random, server-held seed.
Use randomized identifiers, row order and amounts, nonqualifying records and
multiple multiplicities. Tests should distinguish wrong filters, wrong grouping,
incorrect ordering, schema mismatch and public-row hardcoding. Do not return
private rows, seeds or expected outcomes through hints, feedback or previews.

The current format supports one SQL table. Multi-table sources, architecture
diagrams, reference storage, Academy mappings, and detailed post-completion
lessons are still pending. Production publication remains disabled until a
reviewed isolated reference evaluator is available. Reference queries in the
development test suite are not protected content; see SECURITY.md.
