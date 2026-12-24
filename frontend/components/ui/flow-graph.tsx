import Link from "next/link";
import { useId, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Boxes, Columns3, Database, SquareTerminal, Table2, Workflow } from "lucide-react";
import s from "./flow-graph.module.css";

export type FlowNode = {
  id: string; title: string; meta?: ReactNode; kind: "dataset" | "table" | "query" | "pipeline" | "column" | "asset";
  layer?: string | null; current?: boolean; href?: string;
  /** Full spoken name, for when the title alone does not say what the node is. */
  name?: string;
};
export type FlowEdge = { from: string; to: string; label?: string; look?: "solid" | "dashed" | "dotted" };

const icons: Record<FlowNode["kind"], LucideIcon> = { dataset: Database, table: Table2, query: SquareTerminal, pipeline: Workflow, column: Columns3, asset: Boxes };
const width = 188, height = 54, gapX = 92, gapY = 22, pad = 24;

/** Column = longest path from a source, so data always reads left to right. Cycles are cut. */
function columnsOf(nodes: FlowNode[], edges: FlowEdge[]) {
  const parents = new Map<string, string[]>();
  for (const edge of edges) if (edge.from !== edge.to) parents.set(edge.to, [...(parents.get(edge.to) ?? []), edge.from]);
  const depth = new Map<string, number>();
  const visit = (id: string, path: Set<string>): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    if (path.has(id)) return 0;
    path.add(id);
    const level = (parents.get(id) ?? []).reduce((max, parent) => Math.max(max, visit(parent, path) + 1), 0);
    path.delete(id);
    depth.set(id, level);
    return level;
  };
  const columns: FlowNode[][] = [];
  for (const node of nodes) (columns[visit(node.id, new Set())] ??= []).push(node);
  return Array.from(columns, (column) => column ?? []);
}

/** Read-only left-to-right dependency drawing used for lineage and impact. */
export function FlowGraph({ nodes, edges, label }: { nodes: FlowNode[]; edges: FlowEdge[]; label: string }) {
  const marker = useId().replaceAll(":", "");
  const columns = columnsOf(nodes, edges);
  const rows = Math.max(1, ...columns.map((column) => column.length));
  const totalW = pad * 2 + columns.length * width + (columns.length - 1) * gapX;
  const totalH = pad * 2 + rows * height + (rows - 1) * gapY;
  const at = new Map<string, { x: number; y: number }>();
  columns.forEach((column, x) => {
    const free = totalH - (column.length * height + (column.length - 1) * gapY);
    column.forEach((node, y) => at.set(node.id, { x: pad + x * (width + gapX), y: free / 2 + y * (height + gapY) }));
  });
  const drawn = edges.filter((edge) => edge.from !== edge.to && at.has(edge.from) && at.has(edge.to));
  return <div className={s.scroll} tabIndex={0} role="group" aria-label={`${label}: ${nodes.length} nodes, ${drawn.length} connections`}>
    <div className={s.canvas} style={{ width: totalW, height: totalH }}>
      <svg width={totalW} height={totalH} aria-hidden="true">
        <defs><marker id={marker} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M1 1 7 4 1 7" fill="none" stroke="var(--control-line)" strokeWidth="1.4" /></marker></defs>
        {drawn.map((edge, index) => {
          const a = at.get(edge.from)!, b = at.get(edge.to)!;
          const x1 = a.x + width, y1 = a.y + height / 2, x2 = b.x - 3, y2 = b.y + height / 2, bend = Math.max(34, Math.abs(x2 - x1) / 2);
          return <path key={index} d={`M${x1} ${y1}C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`} data-look={edge.look} markerEnd={`url(#${marker})`} />;
        })}
      </svg>
      {drawn.map((edge, index) => {
        if (!edge.label) return null;
        const a = at.get(edge.from)!, b = at.get(edge.to)!;
        return <span key={index} className={s.label} style={{ left: (a.x + width + b.x) / 2, top: (a.y + b.y + height) / 2, maxWidth: gapX - 16 }} title={edge.label}>{edge.label}</span>;
      })}
      <ul>{nodes.map((node) => {
        const Icon = icons[node.kind], point = at.get(node.id)!;
        const body = <><Icon size={16} strokeWidth={1.6} aria-hidden /><span><strong>{node.title}</strong><small>{node.meta}</small></span></>;
        return <li key={node.id} style={{ left: point.x, top: point.y, width, height }} data-layer={node.layer?.toLowerCase()} data-kind={node.kind} data-current={node.current || undefined}>
          {node.href ? <Link href={node.href} aria-label={node.name}>{body}</Link> : <div aria-current={node.current || undefined} role={node.name ? "graphics-symbol" : undefined} aria-label={node.name}>{body}</div>}</li>;
      })}</ul>
    </div>
  </div>;
}
