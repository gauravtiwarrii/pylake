import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ConfidenceBadge } from "./ConfidenceBadge";
import { DependencyGraph } from "./DependencyGraph";
import { graphView } from "./graph-view";
import { ImpactResults, type SimulationResult } from "./ImpactResults";
import { RepairDiff } from "./RepairDiff";
import { SeverityBadge } from "./SeverityBadge";

const emptyResult = (): SimulationResult => ({
  asset_id: "asset-1",
  asset_name: "orders",
  change: { type: "drop_column", column: "amount" },
  summary: { breaking: 0, warning: 0, info: 0, downstream_nodes: 0, truncated: false },
  direct_impacts: [],
  downstream: [],
  affected_pipelines: [],
  affected_steps: [],
  affected_saved_queries: [],
  recent_queries_using: { count: 0, latest_id: null, items: [] },
  inferred_name_matches: [],
  compatibility_findings: [],
  suggested_repairs: [],
  uncovered: [],
  graph: { nodes: [], edges: [], truncated: false },
});

describe("Impact Simulator components", () => {
  it("renders severity and confidence badges accessibly", () => {
    render(<><SeverityBadge severity="BREAKING" /><ConfidenceBadge confidence="PARSED" /></>);
    expect(screen.getByLabelText("Severity: Breaking change")).toHaveTextContent("BREAKING");
    expect(screen.getByLabelText("Confidence: Parsed from SQL")).toHaveTextContent("PARSED");
  });

  it("shows inferred name matches in their own unconfirmed section", () => {
    const result = emptyResult();
    result.direct_impacts = [{ id: "confirmed-1", name: "Confirmed saved query", type: "saved_query", confidence: "RECORDED" }];
    result.inferred_name_matches = [{ id: "inferred-1", name: "Possible name match", type: "observed_query", confidence: "INFERRED_NAME" }];
    render(<ImpactResults result={result} />);
    const section = screen.getByRole("region", { name: /Name-only matches \(not confirmed\)/ });
    expect(within(section).getByText("Possible name match")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: /^Direct impacts/ })).queryByText("Possible name match")).not.toBeInTheDocument();
    expect(screen.getByText("Confirmed saved query")).toBeInTheDocument();
  });

  it("shows before and after repair drafts without an Apply action", () => {
    render(<RepairDiff repair={{ type: "rewrite", record_id: "query-1", before: "SELECT old_col", after: "SELECT new_col", status: "DRAFT", validated_read_only: true }} />);
    expect(screen.getByLabelText("SQL before")).toHaveTextContent("SELECT old_col");
    expect(screen.getByLabelText("SQL after")).toHaveTextContent("SELECT new_col");
    expect(screen.getByText("Before")).toBeInTheDocument();
    expect(screen.getByText("After (draft)")).toBeInTheDocument();
    // Only the words that differ are marked.
    expect(screen.getAllByText(/_col$/, { selector: "mark" }).map((mark) => mark.textContent)).toEqual(["old_col", "new_col"]);
    expect(screen.getByText("Draft only - not applied")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /apply/i })).not.toBeInTheDocument();
  });

  it("renders dependency nodes and explains when the graph is truncated", () => {
    render(<DependencyGraph graph={{
      nodes: [
        { id: "asset-1", type: "asset", name: "orders" },
        { id: "query-1", type: "saved_query", name: "monthly revenue" },
      ],
      edges: [{ source: "asset-1", target: "query-1", confidence: "RECORDED" }],
      truncated: true,
    }} />);
    expect(screen.getByRole("graphics-symbol", { name: "asset: orders" })).toBeInTheDocument();
    expect(screen.getByRole("graphics-symbol", { name: "saved_query: monthly revenue" })).toBeInTheDocument();
    expect(screen.getByRole("note", { name: "Graph truncated" })).toHaveTextContent("Some dependencies may not be visible");
  });

  it("keeps connections when columns are hidden and groups past queries", () => {
    const graph = {
      truncated: false,
      nodes: [
        { id: "a", type: "asset", name: "orders" }, { id: "d", type: "dataset", name: "orders file" }, { id: "v", type: "dataset_version", name: "Version 1" }, { id: "c", type: "column", name: "region" },
        { id: "s", type: "pipeline_step", name: "Totals" }, ...["1", "2", "3"].map((n) => ({ id: "q" + n, type: "observed_query", name: "Observed query" })),
      ],
      edges: [["a", "v", "RECORDED"], ["v", "d", "RECORDED"], ["a", "c", "RECORDED"], ["c", "s", "PARSED"], ["a", "q1", "PARSED"], ["a", "q2", "PARSED"], ["c", "q3", "PARSED"]].map(([source, target, confidence]) => ({ source, target, confidence })),
    };
    const view = graphView(graph);
    expect(view.nodes.map((node) => node.title)).toEqual(["orders", "orders file", "Totals", "3 past queries"]);
    // The dataset is where the asset came from, so it is drawn before it.
    expect(view.edges.map((edge) => [edge.from, edge.to, edge.look])).toEqual(expect.arrayContaining([["d", "a", "solid"], ["a", "s", "dashed"], ["a", "past-queries", "dashed"]]));
    expect(view.edges).toHaveLength(3);
    expect(graphView(graph, { detail: true }).nodes).toHaveLength(6);
  });
});
