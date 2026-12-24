import type { AutopilotPlan } from "./types";

export const actionLabels: Record<string, string> = {
  profile_dataset: "Profile a dataset", promote_table: "Promote a table", apply_transformation: "Transform a table", run_readonly_sql: "Run read-only SQL",
  create_pipeline: "Create a pipeline", create_schedule: "Schedule a pipeline", compute_trust: "Measure trust",
};

/** Plans made in a planning conversation store the whole exchange as their goal. */
export function planTitle(goal: string) {
  return goal.split("\n")[0].replace(/^(user|assistant): /i, "").trim() || "Untitled plan";
}

export const planStages = ["Draft", "Preview", "Approve", "Run"] as const;
/** How many stages are finished, and whether the plan stopped early. */
export function planProgress(status: AutopilotPlan["status"]) {
  const done = { DRAFT: 1, REJECTED: 1, PREVIEWED: 2, APPROVED: 3, RUNNING: 3, FAILED: 3, CANCELLED: 3, SUCCEEDED: 4 }[status];
  return { done, stopped: status === "REJECTED" || status === "FAILED" || status === "CANCELLED" };
}

/** Starting settings for a hand-made step. `resource` is the field that names something in the workspace. */
export function actionTemplate(action: string): { values: Record<string, unknown>; resource?: "dataset_id" | "table_id" | "pipeline_id" | "asset_id" } {
  switch (action) {
    case "profile_dataset": return { values: { dataset_id: "" }, resource: "dataset_id" };
    case "promote_table": return { values: { table_id: "", target_layer: "SILVER", partition_columns: [] }, resource: "table_id" };
    case "apply_transformation": return { values: { table_id: "", transformation_type: "deduplicate", configuration: {}, target_layer: "SILVER" }, resource: "table_id" };
    case "run_readonly_sql": return { values: { sql: "SELECT * FROM table_name LIMIT 100", limit: 100 } };
    case "create_pipeline": return { values: { name: "New pipeline", queue_run: true, steps: [{ step_key: "source", name: "Read dataset", step_type: "SOURCE_DATASET", configuration: { dataset_id: "" }, dependencies: [], execution_order: 1 }] }, resource: "dataset_id" };
    case "create_schedule": return { values: { pipeline_id: "", cron_expression: "0 9 * * *", timezone: "UTC", enabled: true }, resource: "pipeline_id" };
    case "compute_trust": return { values: { asset_id: "" }, resource: "asset_id" };
    default: return { values: {} };
  }
}
export function withResource(action: string, values: Record<string, unknown>, id: string): Record<string, unknown> {
  const { resource } = actionTemplate(action);
  if (!resource) return values;
  if (action !== "create_pipeline") return { ...values, [resource]: id };
  const steps = Array.isArray(values.steps) ? values.steps as Record<string, unknown>[] : [];
  return { ...values, steps: steps.map((step) => step?.step_type === "SOURCE_DATASET" ? { ...step, configuration: { ...(step.configuration as object ?? {}), dataset_id: id } } : step) };
}
