# Arena career practice progress

`GET /api/v1/arena/career` is an authenticated, owner-scoped, uncached view of
internal practice pathways. It reads immutable Arena submissions, matching
mission-version snapshots, and the current published mission taxonomy. It
counts only passing 100-point results with a matching evaluator version and a
completed attempt. Multiple passes or published versions of one mission count
once; an unassisted pass takes precedence. It returns evidence IDs, mission
version, category, difficulty and assistance status, without SQL, hidden
fixtures, seeds or other users' submissions.

The three practice pathways have explicit thresholds:

| Pathway | Evidence required |
| --- | --- |
| Foundation practice | 3 Easy missions and 1 unassisted mission |
| Applied data engineering | 3 Medium missions, 2 skill categories and 1 unassisted Medium mission |
| Cross-domain engineering | 8 Medium missions, 3 skill categories and 3 unassisted Medium missions |

Each pathway reports its supporting mission count. Each requirement includes
the actual count, target, remaining count and met state. Skill coverage uses
the published mission category and reports counts,
not a synthetic rating. The next mission is an unfinished published mission
selected for the first unmet threshold. These are **Arena learning milestones**,
not claims about employment, certification, hiring, compensation or external
professional readiness. A learner with no verified evidence sees zero counts
and unmet requirements; no readiness is inferred from XP, attempts, practice
runs or AI assistance alone.
