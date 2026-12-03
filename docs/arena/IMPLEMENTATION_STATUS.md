# Engineering Arena implementation status

Updated: 2026-12-03

## Phase 1 — Arena Foundation

### Implemented in this slice

- Added the authenticated `/api/v1/arena` API and an `/arena` application route.
- Added an Arena dashboard with account-backed XP, rank, streak, saved attempt count, recent attempts, and a 12-week activity heatmap. Empty skill ratings and competition data are returned as empty/unavailable instead of invented metrics.
- Added two published, versioned, SQL missions: customer retention and duplicate payment audit. Each includes a business brief, schema/data dictionary, requirements, acceptance checks, constraints, progressive hints, synthetic public examples, and protected evaluator rows.
- Added mission discovery, idempotent attempt creation, SQL autosave, submission, progressive hints, surrender, deterministic feedback, and one-time XP rewards.
- Added a responsive SQL workbench using the PyLake visual tokens and account-aware navigation from the landing page and workspace navigation.
- Added migration `20261203_0019` for attempts and XP ledger entries.

### Evaluation and security

- SQL is parsed with the existing PyLake read-only SQL validator.
- Each submission runs in a fresh in-memory DuckDB connection populated only with that mission's synthetic rows. External access and extension loading are disabled before user SQL runs; execution uses one thread, a 128 MB DuckDB memory limit, a three-second interrupt, and a 200-row result cap.
- Public examples and protected fixtures are both evaluated. Reference outcomes and protected rows stay server-side.
- The API authenticates every user route, scopes attempts and progress to the signed-in user, rate limits submissions, and enforces unique reward keys in the database.
- Arbitrary Python, user file uploads, and user-provided pipeline execution are not enabled.

### Verification

- `backend: .venv\\Scripts\\python.exe -m pytest -q --basetemp .pytest-tmp-arena-final -p no:cacheprovider` — passed; three existing tests were skipped.
- `backend: .venv\\Scripts\\python.exe -m pytest -q tests/test_arena_evaluation.py --basetemp .pytest-tmp-arena-api -p no:cacheprovider` — passed (8 tests), including authenticated lifecycle, reward idempotency, hint gating, and user isolation.
- `backend: Alembic upgrade head` against a fresh in-memory SQLite database — passed through `20261203_0019`.
- `frontend: npm.cmd run typecheck` — passed.
- `frontend: npm.cmd run build` — passed; `/arena` is included as a dynamic route.
- `frontend: npm.cmd run lint` — passed with zero errors. One pre-existing warning remains in `components/pipelines/pipeline-graph.tsx`.
- `git diff --check` — passed.

### Known limitations and next work

- Mission definitions are version-controlled Python data; mission authoring and version publication are not yet available in the database or an admin UI.
- Phase 1 currently publishes two runnable SQL missions. Three additional tracks are explicitly labelled coming soon and cannot be started.
- The dashboard does not yet have skill ratings, achievements, competitions, institutional rankings, or verified leaderboard data. Those fields remain empty/unavailable.
- The challenge editor is a SQL textarea rather than Monaco; resizable panels, multiple tabs, terminal, and integrated workspace datasets are not part of this slice.
- Hints are deterministic, mission-authored prompts. The existing Copilot is not yet context-wired to Arena attempts.
- No arbitrary Python execution environment exists; the feature remains disabled as required by the security design.

## Remaining phases

| Phase | Status | Main remaining work |
|---|---|---|
| 1. Arena Foundation | Foundation slice complete | Expand mission/version persistence, improve the mission workspace, and add broader catalogue coverage. |
| 2. Core Engineering Experience | Not started | Expand executable mission content and evaluation rubrics; connect real SQL/lakehouse fixtures. |
| 3. Production Engineering | Not started | Isolated incident scenarios, pipeline and quality evaluations, secure execution boundaries. |
| 4. AI and Learning | Not started | Contextual Copilot mentor, Academy mapping, career mode and recommendations. |
| 5. Competitive and Institutional Features | Not started | Verified leaderboards, competitions, faculty assignments, passport and reports. |
| 6. Production Hardening | Not started | Threat review, performance/accessibility checks, deployment and regression evidence. |

The product-wide definition of done has not been met by this foundation slice.
