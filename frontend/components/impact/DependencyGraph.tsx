"use client";

const NODE_W = 150;
const NODE_H = 44;
const COL_GAP = 200;
const ROW_GAP = 60;
const PAD = 20;
const MAX_RENDER = 60;

export type GraphNode = { id: string; type: string; name: string; [key: string]: unknown };
export type GraphEdge = { source: string; target: string; confidence: string; [key: string]: unknown };
export type ImpactGraph = {
  nodes: GraphNode[];
  edges: GraphEdge[];
  truncated: boolean;
  depth?: number;
  uncovered?: string[];
};

function nodeColor(type: string): string {
  switch (type) {
    case "asset": return "var(--accent)";
    case "pipeline":
    case "pipeline_step": return "var(--warning, #f59e0b)";
    case "saved_query":
    case "observed_query": return "var(--success, #22c55e)";
    case "column": return "var(--muted)";
    default: return "var(--border-strong)";
  }
}

function edgeColor(confidence: string): string {
  if (confidence === "RECORDED") return "var(--success, #22c55e)";
  if (confidence === "PARSED") return "var(--accent)";
  return "var(--muted)";
}

function buildLayout(nodes: GraphNode[], edges: GraphEdge[]): Map<string, { x: number; y: number }> {
  const root = nodes.find((node) => node.type === "asset") ?? nodes[0];
  if (!root) return new Map();
  const adjacency = new Map<string, string[]>();
  for (const edge of edges) adjacency.set(edge.source, [...(adjacency.get(edge.source) ?? []), edge.target]);

  const columns = new Map<string, number>([[root.id, 0]]);
  const queue = [root.id];
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const current = queue[cursor];
    const nextColumn = (columns.get(current) ?? 0) + 1;
    for (const target of adjacency.get(current) ?? []) {
      if (!columns.has(target)) {
        columns.set(target, nextColumn);
        queue.push(target);
      }
    }
  }
  for (const node of nodes) if (!columns.has(node.id)) columns.set(node.id, 0);

  const rows = new Map<number, string[]>();
  for (const [id, column] of columns) rows.set(column, [...(rows.get(column) ?? []), id]);
  const positions = new Map<string, { x: number; y: number }>();
  for (const [column, ids] of rows) ids.forEach((id, row) => positions.set(id, { x: PAD + column * COL_GAP, y: PAD + row * ROW_GAP }));
  return positions;
}

export function DependencyGraph({ graph }: { graph: ImpactGraph }) {
  const nodes = graph.nodes.slice(0, MAX_RENDER);
  const ids = new Set(nodes.map((node) => node.id));
  const edges = graph.edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target));
  const truncated = graph.truncated || graph.nodes.length > MAX_RENDER;
  const positions = buildLayout(nodes, edges);
  const width = Math.max(...[...positions.values()].map((position) => position.x), 0) + NODE_W + PAD;
  const height = Math.max(...[...positions.values()].map((position) => position.y), 0) + NODE_H + PAD;

  if (nodes.length === 0) return <p className="rounded-lg border border-dashed border-[var(--border-strong)] p-6 text-center text-sm text-[var(--muted)]">No dependency graph data to display.</p>;

  return (
    <div className="overflow-auto rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-2">
      <svg role="img" aria-label={`Dependency graph with ${nodes.length} nodes and ${edges.length} edges`} width={width} height={height} className="min-w-full">
        <defs><marker id="impact-arrow" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto"><path d="M0,0 L0,6 L8,3 z" fill="var(--muted)" /></marker></defs>
        {edges.map((edge, index) => {
          const from = positions.get(edge.source);
          const to = positions.get(edge.target);
          if (!from || !to) return null;
          const middle = (from.x + NODE_W + to.x) / 2;
          return <path key={`${edge.source}-${edge.target}-${index}`} d={`M${from.x + NODE_W},${from.y + NODE_H / 2} C${middle},${from.y + NODE_H / 2} ${middle},${to.y + NODE_H / 2} ${to.x},${to.y + NODE_H / 2}`} fill="none" stroke={edgeColor(edge.confidence)} strokeWidth={1.5} strokeOpacity={0.65} markerEnd="url(#impact-arrow)" />;
        })}
        {nodes.map((node) => {
          const position = positions.get(node.id);
          if (!position) return null;
          const color = nodeColor(node.type);
          return (
            <g key={node.id} role="graphics-symbol" aria-label={`${node.type}: ${node.name}`}>
              <rect x={position.x} y={position.y} width={NODE_W} height={NODE_H} rx={6} fill="var(--surface)" stroke={color} strokeWidth={1.5} />
              <text x={position.x + NODE_W / 2} y={position.y + 18} textAnchor="middle" fontSize={10} fill="var(--foreground)" fontFamily="inherit">{node.name.slice(0, 22)}</text>
              <text x={position.x + NODE_W / 2} y={position.y + 34} textAnchor="middle" fontSize={8} fill={color} fontFamily="inherit">{node.type}</text>
            </g>
          );
        })}
      </svg>
      {truncated && <p role="note" aria-label="Graph truncated" className="mt-2 px-2 text-[11px] text-[var(--muted)]">Graph truncated - showing {nodes.length} of {graph.nodes.length} nodes. Some dependencies may not be visible.</p>}
      <ul aria-label="Dependency confidence legend" className="mt-2 flex flex-wrap gap-3 px-2 pb-1 text-[10px] text-[var(--muted)]">
        <li>RECORDED - recorded lineage</li><li>PARSED - parsed from SQL</li><li>INFERRED_NAME - name-only match</li>
      </ul>
    </div>
  );
}
