# Self-Healing Pipelines

PyLake diagnoses failed pipeline runs from recorded errors, schema history, and step row counts. Diagnoses include their evidence and are visible in the pipeline run detail panel. Suggested repairs remain drafts and are never applied by the diagnosis UI.

## Classification and retry policy

| Classification | Evidence | Retryable | Automatic recovery |
| --- | --- | --- | --- |
| `TIMEOUT` | The recorded step timeout error | Yes | Existing bounded retry only |
| `MISSING_SOURCE` | A recorded missing dataset, table, version, or object error | Yes | Only with explicit step opt-in |
| `ROW_COUNT_ANOMALY` | Actual current and previous successful row counts exceed the 50% deviation threshold | Yes | No; ordinary bounded retry only |
| `UNCLASSIFIED` | No supported cause matched the recorded evidence | Yes | No; ordinary bounded retry only |
| `SCHEMA_DRIFT` | A real added, removed, or type-changed column against schema history at the previous successful run | No | Never |
| `PERMISSION_ERROR` | A recorded authorization or permission error | No | Never |

“Retryable” means the ordinary `max_retries` / `retry_count` policy permits another attempt. It does not mean repeated automatic recovery is safe. Only a missing source can use the opt-in recovery path. Schema drift and permission errors have positive evidence that retrying cannot help and stop immediately.

## Per-step opt-in

Automatic recovery is disabled by default. Add this object to the step's `configuration` to opt in:

```json
{
  "auto_recovery": {
    "enabled": true,
    "classes": ["MISSING_SOURCE"],
    "max_auto_attempts": 1,
    "delay_seconds": 30
  }
}
```

Only `MISSING_SOURCE` is honored for automatic recovery. `max_auto_attempts` must be between 1 and 10, and `delay_seconds` between 0 and 3600. Invalid or absent settings leave auto-recovery off. Both the run-level `max_retries` limit and this separate per-run/per-step automatic attempt limit apply. A delayed attempt is held until `retry_after` is due; it does not sleep inside the worker.

With no opt-in, the existing retry behavior remains unchanged. With opt-in, only the diagnosed missing-source step can schedule the delayed policy-driven path. Once its auto-attempt limit or the overall run retry limit is reached, the run fails.

## Audit and workspace access

Each scheduled policy-driven attempt writes a `PIPELINE_AUTO_RECOVERY_ATTEMPT` audit event. The event records the workspace, pipeline run, step, failure class, attempt number, configured bound, and delay. Ordinary bounded retries do not use this action, so operators can distinguish auto-recovery decisions in the existing audit log, including through the admin-only `GET /api/v1/workspaces/{workspace_id}/pipelines/audit` endpoint.

Diagnosis and repeated-failure endpoints are workspace-scoped and readable by workspace members, including viewers:

- `GET /api/v1/workspaces/{workspace_id}/pipelines/runs/{run_id}/diagnosis`
- `GET /api/v1/workspaces/{workspace_id}/pipelines/{pipeline_id}/repeated-failures`

The UI displays returned evidence, explanation, retryability, and draft repair proposals. It has no apply action.
