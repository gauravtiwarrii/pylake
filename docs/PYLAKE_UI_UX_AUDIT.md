# PyLake UI/UX audit

The frontend uses Next App Router, React, Tailwind, Lucide, Monaco and Recharts. FastAPI authorizes workspace-scoped requests with Clerk Bearer JWTs and database membership checks. DuckDB executes guarded queries. A separate worker handles pipeline runs.

| Surface | Finding and priority |
|---|---|
| Landing | Original medallion artwork and feature descriptions exist. Align hero and registration path with the brief. |
| Login, register, workspace list | Existing session and creation forms. Preserve contracts. |
| Workspace overview | Metrics use live APIs. Missing responses can fall back to zero. Distinguish unavailable data in a later review. |
| Shell | Search and notifications have no action. Monitoring duplicates Pipelines. Settings points to overview. Prioritize honest navigation and keyboard search. |
| Data Explorer | Upload, preview and schema are existing workflows. Validate with a real session. |
| Lakehouse and catalog | Quality, trust, lineage and impact components already exist. Both pages contain local edits. |
| SQL | Monaco is lazy-loaded with execution and save shortcuts, history and adjustable editor height. |
| Pipelines | Execution and scheduling use the worker. Verify node editing and runtime states independently. |
| AI, Ask, Autopilot | Preserve workspace context and preview/approval controls. |

Sequence: unify tokens and theme selection, improve public entry, implement shell discovery, extend existing workspace views, validate end to end. Independent Impact page is absent from the route tree at audit time.
