# UI/UX implementation

| Route or workflow | Delivered in this pass |
|---|---|
| / | Requested headline and CTAs, interactive Bronze/Silver/Gold order example, first-workspace FAQs. |
| /login and /register | Password manager hints and announced errors. |
| /workspaces and workspace overview | Shared theme, persistent sidebar, dismissible guide on the overview, unavailable values for dataset count, pipeline total and storage. |
| data | Editable dataset name for multipart and direct uploads. Direct upload accepts an optional display name independently of its source filename and object key. |
| lakehouse and catalog | Existing version, trust and lineage views retained. In-progress Impact links in these pages still require an Impact route. |
| sql | Expandable editor and a column-selectable frequency distribution for actual returned rows, including null values. |
| pipelines | Zoomable dependency graph, scrollable canvas, node inspection and cycle/missing-dependency feedback. |
| quality | New workspace route. Select from the first 100 assets in the API's trust summary and inspect the existing Trust Passport. Unmeasured scores are explicitly labeled. |
| ai, ask, autopilot and audit | Shared shell changes. Copilot panel can resize horizontally on desktop and remounts its conversation component on workspace changes. |

The command palette opens from the header or Ctrl/Cmd+K. It filters workspace navigation, authorized workspace names, theme choices, workspace creation and Copilot access.

## Files and dependencies

Changes cover frontend/app/globals.css, login/page.tsx, register/page.tsx and workspace overview, data, SQL, pipeline and quality page modules. Components include app-shell, theme-provider, public-landing and its CSS module, trust/TrustPassport, command-palette, workspace-guide, pipeline-graph, result-distribution and workspace-inspection.test. Backend changes cover app/api/v1/datasets.py and tests/test_direct_upload.py. No new package dependencies or schema migration.

## Remaining scope

Dedicated analytics and lineage navigation, SQL query tabs and formatting, graph editing and minimap, asset search in the command palette, full onboarding completion tracking, comprehensive dialog focus testing and responsive browser acceptance remain open. Data distributions currently summarize returned SQL rows. Full-dataset analytics need a guarded aggregation contract or explicit user query. Cross-workspace lineage must only expose relationships authorized by the backend.

Prioritize an authenticated browser run through import, materialization, SQL, pipeline execution, quality inspection and Copilot. Capture desktop and mobile baselines before the next visual pass.
