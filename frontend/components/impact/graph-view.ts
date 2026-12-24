import type { FlowEdge, FlowNode } from "@/components/ui/flow-graph";
import type { GraphEdge, GraphNode, ImpactGraph } from "./DependencyGraph";
import { impactHref, isPastQuery, typeLabels } from "./links";

const kinds: Record<string, FlowNode["kind"]> = { asset: "asset", dataset: "dataset", dataset_version: "table", column: "column", pipeline: "pipeline", pipeline_step: "pipeline", saved_query: "query", observed_query: "query", query_history: "query" };
const looks: Record<string, FlowEdge["look"]> = { RECORDED: "solid", PARSED: "dashed", INFERRED_NAME: "dotted" };
const strength = ["RECORDED", "PARSED", "INFERRED_NAME"];
const past = "past-queries";

/** Columns and versions are detail; the first question is which things depend on this one. */
export const isDetail = (node: GraphNode) => node.type === "column" || node.type === "dataset_version";

/**
 * Turns recorded evidence into a drawing that reads left to right.
 * Sources are recorded as "asset came from dataset", so those lines are turned around.
 * Hidden nodes are bridged, which keeps everything they connected still connected.
 */
export function graphView(graph: ImpactGraph, { detail = false, limit = 60, workspaceId }: { detail?: boolean; limit?: number; workspaceId?: string } = {}) {
  const type = new Map(graph.nodes.map((node) => [node.id, node.type]));
  const pastQueries = graph.nodes.filter((node) => isPastQuery(node.type));
  const grouped = pastQueries.length > 2;
  const at = (id: string) => grouped && isPastQuery(type.get(id)) ? past : id;
  let edges: GraphEdge[] = graph.edges.map((edge) => ["dataset", "dataset_version"].includes(type.get(edge.target) ?? "")
    ? { ...edge, source: edge.target, target: edge.source } : { ...edge, source: at(edge.source), target: at(edge.target) });
  let nodes: GraphNode[] = grouped ? [...graph.nodes.filter((node) => !isPastQuery(node.type)), { id: past, type: "observed_query", name: `${pastQueries.length} past queries` }] : graph.nodes;
  if (!detail) for (const hidden of nodes.filter(isDetail)) {
    const before = edges.filter((edge) => edge.target === hidden.id), after = edges.filter((edge) => edge.source === hidden.id);
    edges = [...edges.filter((edge) => edge.source !== hidden.id && edge.target !== hidden.id),
      ...before.flatMap((from) => after.map((to) => ({ source: from.source, target: to.target, confidence: strength[Math.max(strength.indexOf(from.confidence), strength.indexOf(to.confidence))] ?? to.confidence })))];
  }
  if (!detail) nodes = nodes.filter((node) => !isDetail(node));
  const total = nodes.length;
  nodes = nodes.slice(0, limit);
  const shown = new Set(nodes.map((node) => node.id));
  const unique = new Map<string, GraphEdge>();
  for (const edge of edges) {
    if (edge.source === edge.target || !shown.has(edge.source) || !shown.has(edge.target)) continue;
    const key = `${edge.source}>${edge.target}`, known = unique.get(key);
    if (!known || strength.indexOf(edge.confidence) < strength.indexOf(known.confidence)) unique.set(key, edge);
  }
  const root = graph.nodes.find((node) => node.type === "asset") ?? graph.nodes[0];
  return {
    total,
    nodes: nodes.map((node): FlowNode => ({
      id: node.id, title: node.name, kind: kinds[node.type] ?? "asset", layer: typeof node.layer === "string" ? node.layer : null, current: node.id === root?.id,
      meta: node.type === "column" && typeof node.data_type === "string" ? node.data_type : node.id === root?.id ? "Selected asset" : typeLabels[node.type] ?? node.type, name: `${node.type}: ${node.name}`,
      href: node.id === past || node.id === root?.id ? undefined : impactHref(workspaceId, node),
    })),
    edges: [...unique.values()].map((edge): FlowEdge => ({ from: edge.source, to: edge.target, look: looks[edge.confidence] ?? "dotted" })),
  };
}
