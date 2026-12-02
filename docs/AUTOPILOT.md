# PyLake Autopilot

Autopilot composes a small set of existing PyLake operations into a workspace-scoped plan. Open it from **Autopilot** in the workspace navigation. A plan can be generated from a goal when an AI provider is configured, or assembled manually from the same action allowlist.

For the worker workflow, API contracts, deployment settings, and verification procedures, see the [Autopilot architecture](AUTOPILOT_ARCHITECTURE.md).

## Plan lifecycle

1. Create a plan with a goal and optional dataset context. AI planning returns structured JSON; the server validates each action and its arguments against the allowlist and the selected workspace before saving it. Manual plans use the same validation.
2. Preview a `DRAFT` plan. Each action's preview validates its inputs and describes its expected effects without executing the action. The server records the preview and computes a SHA-256 `plan_hash` covering the reviewed revision. Existing plans retain their historical hash format.
3. An `EDITOR`, `ADMIN`, or `OWNER` reviews and approves the `PREVIEWED` plan by submitting that hash. The server checks it against both the stored preview hash and the current plan contents.
4. Execute the approved plan explicitly. An approved pipeline with `queue_run: true` is compiled and queued in one transaction. The inspector shows worker status, node duration, row counts and output links. Legacy action sequences execute in order in the API request.
5. Edit an unexecuted plan to save a new draft, or reject it to close it. Editing invalidates approval. Inspect prior objectives, operations and approval records in revision history.

Execution verifies the approved content again. A workflow also checks the executing and approving actors and the compiled definition when the worker starts. Cancellation skips pending work. A step already processing data can finish.

## Action allowlist and permissions

All action arguments are validated by the backend. Resource IDs must belong to the requested workspace.

| Action | Minimum execution role | Risk | Approval required |
| --- | --- | --- | --- |
| `profile_dataset` | Viewer | Low | No |
| `promote_table` | Editor | Medium | Yes |
| `apply_transformation` | Editor | Medium | Yes |
| `run_readonly_sql` | Viewer | Low | No |
| `create_pipeline` | Editor | Medium | Yes |
| `create_schedule` | Editor | Medium | Yes |
| `compute_trust` | Viewer | Low | No |
| `create_quality_rule` | Editor | Medium | Yes |
| `simulate_impact` | Viewer | Low | No |

Plan approval and execution require at least Editor access, including for plans that contain only lower-risk actions. A viewer may inspect plans and previews but cannot approve or execute them. Workspace membership is checked on every plan and recommendation route.

## Recommendations

The Autopilot page can show contextual recommendations for a selected dataset. Each recommendation includes its evidence, confidence, risk, and suggested tool. **Dismiss** records a decision. **Accept and create plan** creates a one-step `DRAFT` plan; it does not approve or execute the action. Review and preview that plan through the normal lifecycle.

## AI-disabled mode

AI is optional. If the workspace AI status endpoint reports that no provider is configured, the page explains that generated planning is unavailable and opens the manual step builder. Manual plans still receive server-side allowlist, schema, role, and workspace validation.

## Security and limitations

- The server owns action validation, workspace scoping, permission checks, preview generation, hash verification, and execution. Browser-side JSON validation is only an editing aid.
- For new plans the approval hash includes review text, assumptions, ordered actions and their arguments, context digest, goal, plan ID, workspace and revision.
- Previews are designed to perform no writes. They validate arguments and report expected behavior; they do not guarantee that execution will succeed against data that changes afterward.
- Select an executable pipeline to use the durable worker. Legacy standalone actions occupy their API request until they complete.
- Each plan stops after its first failed action. Completed earlier actions are not automatically rolled back; inspect the report and any created resources before retrying.
- AI prompts and bounded workspace context are sent to the configured provider when AI planning is used. Avoid putting secrets or credentials in goals. Review the [AI Copilot security guide](AI_COPILOT_SECURITY.md) before enabling an external provider.

## API routes

- `POST /api/v1/workspaces/{workspace_id}/ai/autopilot/plans`
- `GET /api/v1/workspaces/{workspace_id}/ai/autopilot/plans`
- `GET /api/v1/workspaces/{workspace_id}/ai/autopilot/plans/{plan_id}`
- `POST /api/v1/workspaces/{workspace_id}/ai/autopilot/plans/{plan_id}/preview`
- `POST /api/v1/workspaces/{workspace_id}/ai/autopilot/plans/{plan_id}/approve`
- `POST /api/v1/workspaces/{workspace_id}/ai/autopilot/plans/{plan_id}/execute`
- `POST /api/v1/workspaces/{workspace_id}/ai/autopilot/plans/{plan_id}/cancel`
- `GET /api/v1/workspaces/{workspace_id}/ai/autopilot/plans/{plan_id}/report`
- `GET /api/v1/workspaces/{workspace_id}/ai/recommendations`
- `POST /api/v1/workspaces/{workspace_id}/ai/recommendations`
- `POST /api/v1/workspaces/{workspace_id}/ai/recommendations/{recommendation_id}/dismiss`
- `POST /api/v1/workspaces/{workspace_id}/ai/recommendations/{recommendation_id}/accept`
