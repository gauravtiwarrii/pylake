"use client";

import { useState } from "react";
import { FlowGraph } from "@/components/ui/flow-graph";
import { graphView, isDetail } from "./graph-view";
import s from "./impact.module.css";

const limit = 60;

export type GraphNode = { id: string; type: string; name: string; [key: string]: unknown };
export type GraphEdge = { source: string; target: string; confidence: string; [key: string]: unknown };
export type ImpactGraph = {
  nodes: GraphNode[];
  edges: GraphEdge[];
  truncated: boolean;
  depth?: number;
  uncovered?: string[];
};

export function DependencyGraph({ graph, workspaceId }: { graph: ImpactGraph; workspaceId?: string }) {
  const [detail, setDetail] = useState(false);
  if (graph.nodes.length === 0) return <p className="muted">Nothing is recorded as connected to this asset yet.</p>;
  const { nodes, edges, total } = graphView(graph, { detail, limit, workspaceId });
  const truncated = graph.truncated || total > limit;
  const details = graph.nodes.filter(isDetail).length;

  return <div className={s.graph}>
    <FlowGraph nodes={nodes} edges={edges} label="Dependency graph" />
    <div className={s.legend}>
      <ul aria-label="How each connection was found"><li data-look="solid"><i aria-hidden />Recorded</li><li data-look="dashed"><i aria-hidden />Read from SQL or settings</li><li data-look="dotted"><i aria-hidden />Name only, not confirmed</li></ul>
      {details > 0 && <label className="check"><input type="checkbox" checked={detail} onChange={(event) => setDetail(event.target.checked)} />Show columns and versions ({details})</label>}
    </div>
    {truncated && <p role="note" aria-label="Graph truncated" className="muted">Showing {nodes.length} of {Math.max(total, nodes.length)} items. Some dependencies may not be visible.</p>}
  </div>;
}
