# Impact Simulator

The Impact Simulator previews the downstream effects of a proposed catalog asset or pipeline change. It reads existing catalog, lineage, parsed SQL, pipeline, saved query, and recent query evidence. A simulation records an audit event; it does not execute the proposed change.

## Evidence and confidence

Each dependency is labelled by how it was found:

- **RECORDED** - explicit lineage recorded by the platform, such as a catalog lineage edge or pipeline relationship.
- **PARSED** - a dependency extracted from SQL text by the SQL reference parser.
- **INFERRED_NAME** - a possible match based on a shared column name. The table or asset relationship is not confirmed. These matches appear separately under **Name-only matches (not confirmed)** and are not counted as confirmed dependencies.

The confidence label describes evidence quality. It is not a probability that a change will fail. Coverage depends on the evidence available in the workspace at simulation time.

## Supported change types

- `rename_column` - requires the existing column and a new column name.
- `drop_column` - requires the existing column.
- `change_type` - requires the existing column and proposed data type.
- `rename_table` - requires the proposed table name.
- `drop_table` - removes the asset from the simulated contract.
- `change_transformation` - requires the affected pipeline step ID.
- `remove_pipeline_step` - requires the pipeline step ID.

Column choices come from the selected asset schema. Pipeline step choices come from the selected asset's dependency graph.

## Severity

- **BREAKING** - the proposed change invalidates a confirmed dependency or removes a referenced object.
- **WARNING** - compatibility may be affected, or evidence indicates possible impact that needs review.
- **INFO** - an informational or compatible effect that does not indicate a confirmed break.

Severity is a rule-based assessment from known evidence, not a guarantee of runtime behavior. Review the affected objects and their confidence labels before making a change.

## Draft repairs

Suggested SQL repairs show before and after text. They are drafts only and are never applied to saved queries or executed by the simulator. Copying a draft is the only action provided by the UI; applying it remains a separate user task.

## Coverage and limits

The simulator only sees dependencies represented in available catalog lineage, pipeline metadata, parsed SQL references, and recent successful query records. Dynamic SQL, external consumers, unregistered jobs, incomplete lineage, and references the parser cannot resolve may be missed. Name-only matches are shown as unconfirmed leads. Graph depth and result limits can truncate large dependency sets; the UI indicates when the graph is truncated. The `uncovered` response lists known sources or relationships that could not be assessed.

Treat the output as a planning aid. It cannot prove that every downstream consumer has been found or that a proposed change is safe.

## Database changes

Phase 4a and Phase 4b add no database tables or schema changes, so no migration is required.
