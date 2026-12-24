import { FlowGraph, type FlowEdge, type FlowNode } from "@/components/ui/flow-graph";
import { plural } from "@/lib/format";

export type Lineage = {
  nodes: { id: string; name: string; asset_type?: string; layer?: string | null; deleted?: boolean }[];
  edges: {
    id: string; source_asset_id: string | null; target_asset_id: string | null; relation_type: string; source_type?: string; target_type?: string;
    execution_status: string | null; execution_id?: string | null; metadata?: Record<string, unknown>; created_at?: string;
  }[];
  truncated?: boolean;
};

/**
 * Asset lineage as a drawing. Many recorded events can join the same two assets, so they are
 * merged into one line with a count; reads by SQL queries are gathered into one node per asset.
 */
export function LineageGraph({ lineage, current, href }: { lineage: Lineage; current: string; href?: (node: Lineage["nodes"][number]) => string | undefined }) {
  const nodes: FlowNode[] = lineage.nodes.map((node) => ({
    id: node.id, title: node.deleted ? "Deleted asset" : node.name, layer: node.layer, kind: node.asset_type === "DATASET" ? "dataset" : "table",
    meta: node.asset_type === "DATASET" ? "Source file" : node.layer ? `${node.layer[0]}${node.layer.slice(1).toLowerCase()} table` : "Table",
    current: node.id === current, href: node.deleted || node.id === current ? undefined : href?.(node),
  }));
  const joined = new Map<string, number>();
  const reads = new Map<string, Set<string>>();
  for (const edge of lineage.edges) {
    if (edge.source_asset_id && edge.target_asset_id && edge.source_asset_id !== edge.target_asset_id) {
      const key = `${edge.source_asset_id}>${edge.target_asset_id}`;
      joined.set(key, (joined.get(key) ?? 0) + 1);
    }
    if (edge.relation_type === "QUERY" && edge.source_asset_id) reads.set(edge.source_asset_id, (reads.get(edge.source_asset_id) ?? new Set()).add(edge.execution_id ?? edge.id));
  }
  const edges: FlowEdge[] = [...joined].map(([key, count]) => { const [from, to] = key.split(">"); return { from, to, label: plural(count, "change") }; });
  for (const [asset, runs] of reads) {
    nodes.push({ id: `queries:${asset}`, title: plural(runs.size, "query", "queries"), meta: "Read this table", kind: "query" });
    edges.push({ from: asset, to: `queries:${asset}`, look: "dashed" });
  }
  return <FlowGraph label="Lineage" nodes={nodes} edges={edges} />;
}
