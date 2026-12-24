type Linked = { id?: string; type?: string; pipeline_id?: unknown; asset_id?: unknown; dataset_id?: unknown };

/** Where to open an affected item. Graph IDs carry a type prefix that pages do not use. */
export function impactHref(workspaceId: string | undefined, item: Linked) {
  if (!workspaceId || !item.id) return undefined;
  const base = `/workspaces/${workspaceId}`, id = encodeURIComponent(item.id.replace(/^[a-z_]+:/, ""));
  if (typeof item.pipeline_id === "string") return `${base}/pipelines?pipeline=${item.pipeline_id}`;
  switch (item.type) {
    case "saved_query": return `${base}/sql?saved=${id}`;
    case "query_history": case "observed_query": return `${base}/sql?history=${id}`;
    case "pipeline": return `${base}/pipelines?pipeline=${id}`;
    case "asset": return `${base}/catalog?asset=${id}`;
    case "dataset": return `${base}/data?dataset_id=${id}`;
    default: return undefined;
  }
}

export const typeLabels: Record<string, string> = {
  asset: "Catalog asset", dataset: "Dataset", dataset_version: "Version", column: "Column", pipeline: "Pipeline", pipeline_step: "Pipeline step",
  saved_query: "Saved query", query_history: "Past query", observed_query: "Past query",
};
export const isPastQuery = (type?: string) => type === "query_history" || type === "observed_query";
