export type AuditItem = { id: string; actor_id: string | null; action: string; target_type: string; target_id: string | null; metadata: Record<string, unknown> | null; created_at: string };

const words: Record<string, string> = {
  WORKSPACE_CREATED: "Created the workspace",
  WORKSPACE_MEMBER_ADDED: "Added a member",
  WORKSPACE_MEMBER_REMOVED: "Removed a member",
  WORKSPACE_MEMBER_ROLE_CHANGED: "Changed a member's role",
  DATASET_UPLOAD_URL_REQUESTED: "Started a dataset upload",
  DATASET_UPLOADED: "Uploaded a dataset",
  DATASET_DELETED: "Deleted a dataset",
  DATASET_TRANSFORMED: "Transformed a table",
  DATASET_VERSION_PROMOTED: "Promoted a table version",
  PIPELINE_CREATED: "Created a pipeline",
  PIPELINE_UPDATED: "Changed a pipeline",
  PIPELINE_DELETED: "Deleted a pipeline",
  PIPELINE_EXECUTION_STARTED: "Started a pipeline run",
  PIPELINE_CANCELLED: "Cancelled a pipeline run",
  PIPELINE_AUTO_RECOVERY_ATTEMPT: "Retried a failed pipeline run",
  PIPELINE_SCHEDULE_CREATED: "Added a pipeline schedule",
  PIPELINE_SCHEDULE_UPDATED: "Changed a pipeline schedule",
  PIPELINE_SCHEDULE_DELETED: "Deleted a pipeline schedule",
  QUALITY_RULE_CREATED: "Added a quality rule",
  QUALITY_RULE_UPDATED: "Changed a quality rule",
  QUALITY_RULE_DELETED: "Deleted a quality rule",
  TRUST_FRESHNESS_TARGET_UPDATED: "Changed a freshness target",
  TRUST_SNAPSHOT_COMPUTED: "Measured a table's trust score",
  IMPACT_SIMULATED: "Simulated a change",
  ASK_QUERY_EXECUTED: "Asked the lakehouse a question",
  AI_CONTEXT_ACCESSED: "Let AI read workspace metadata",
  AI_CONVERSATION_DELETED: "Deleted a Copilot conversation",
  AI_PROVIDER_FAILURE: "The AI provider did not respond",
  AI_SQL_DRAFT_REJECTED: "Blocked an unsafe AI query draft",
  AI_PIPELINE_DRAFT_REJECTED: "Blocked an invalid AI pipeline draft",
  AI_TRANSFORMATION_DRAFT_REJECTED: "Blocked an invalid AI transformation draft",
  AI_AUTOPILOT_PLAN_REJECTED: "Blocked an invalid Autopilot plan",
  AI_RECOMMENDATION_ACCEPTED: "Accepted a recommendation",
  AI_RECOMMENDATION_DISMISSED: "Dismissed a recommendation",
  AUTOPILOT_PLAN_CREATED: "Created an Autopilot plan",
  AUTOPILOT_PLAN_REVISED: "Revised an Autopilot plan",
  AUTOPILOT_PLAN_PREVIEWED: "Previewed an Autopilot plan",
  AUTOPILOT_PLAN_APPROVED: "Approved an Autopilot plan",
  AUTOPILOT_PLAN_REJECTED: "Rejected an Autopilot plan",
  AUTOPILOT_PLAN_CANCELLED: "Cancelled an Autopilot plan",
  AUTOPILOT_PLAN_EXECUTED: "Ran an Autopilot plan",
  AUTOPILOT_APPROVAL_EXPIRED: "An Autopilot approval expired",
  AUTOPILOT_STEP_SUCCEEDED: "Finished an Autopilot step",
  AUTOPILOT_STEP_FAILED: "An Autopilot step failed",
  AUTOPILOT_WORKFLOW_QUEUED: "Queued an Autopilot workflow",
  AUTOPILOT_WORKFLOW_FINISHED: "Finished an Autopilot workflow",
};

const sentence = (value: string) => { const text = value.toLowerCase().replaceAll("_", " "); return text.charAt(0).toUpperCase() + text.slice(1); };

/** What happened, in words. Events added to the API later still read as a sentence. */
export const describeAction = (action: string) => words[action] ?? sentence(action);

/** The parts of an event worth reading at a glance. Identifiers and hashes stay in the details. */
export function describeMetadata(metadata: AuditItem["metadata"]) {
  if (!metadata) return "";
  const { role, target_layer, rows_returned, change_type, step_count, rule_type, resource_count, status, revision } = metadata;
  return [
    typeof role === "string" && `Now ${sentence(role).toLowerCase()}`,
    typeof target_layer === "string" && `To ${sentence(target_layer)}`,
    typeof change_type === "string" && sentence(change_type),
    typeof rule_type === "string" && sentence(rule_type),
    typeof step_count === "number" && `${step_count} ${step_count === 1 ? "step" : "steps"}`,
    typeof resource_count === "number" && `${resource_count} ${resource_count === 1 ? "resource" : "resources"}`,
    typeof rows_returned === "number" && `${rows_returned} ${rows_returned === 1 ? "row" : "rows"}`,
    typeof revision === "number" && revision > 1 && `Revision ${revision}`,
    typeof status === "string" && (["SUCCESS", "SUCCEEDED"].includes(status) ? "Successful" : sentence(status)),
  ].filter(Boolean).join(", ");
}

/** Where the affected item can be opened, unless the event removed it. */
export function targetLink(workspaceId: string, item: Pick<AuditItem, "action" | "target_type" | "target_id">) {
  if (!item.target_id || item.action.endsWith("_DELETED")) return undefined;
  const query = { dataset: "data?dataset_id=", pipeline: "pipelines?pipeline=", autopilot_plan: "autopilot?plan=", catalog_asset: "catalog?asset=" }[item.target_type];
  return query && `/workspaces/${workspaceId}/${query}${item.target_id}`;
}
