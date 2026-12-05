# Arena V2 implementation roadmap

Deliver complete vertical slices and preserve saved attempts and XP. Production deployment, destructive operations and paid provisioning require explicit approval.

| Phase | Deliverables | Acceptance gate |
|---|---|---|
| A: Foundation | Monaco workbench, immutable version resolution, durable bounded evaluation jobs, persistent mission publishing | Signed-auth regression, owner isolation, job retry/fencing, reward idempotency, SQLite/PostgreSQL migration checks, authenticated browser journey |
| B: Core engineering | First 25 independently verified missions, isolated temporary labs using native pipeline worker, configurable scoring | Reference and adversarial cases for every mission; quotas, expiry and cleanup; real output artifacts |
| C: Incident Lab | Deterministic event clock, five incidents, native pipeline recovery, lineage and monitoring | Alternate valid recovery paths produce correct actual outputs; reset/replay isolation |
| D: Intelligence | Public-context mentor, skill evidence, Academy recommendations, private-by-default passport | Provider failure/cancellation, no private grading data in prompts, evidence-backed scores, privacy tests |
| E: Competition and institutions | Server-timed contests, opt-in leaderboards, capstones, explicit institutional membership | Deadline races, authorization and tenant isolation, appeal workflow; institutional features remain flagged until verified |
| F: Readiness | Reviewed worker sandbox, monitoring, backup/recovery, accessibility, load and deployment validation | Operational security approval and all regression/acceptance evidence recorded |

## Current work

Phase A is in progress. Existing version snapshots, revision checks and immutable submissions are retained. Advanced phases remain pending; no placeholders count as completion. See `ARENA_V2_AUDIT.md` for the integration inventory and `IMPLEMENTATION_STATUS.md` for executed verification.
