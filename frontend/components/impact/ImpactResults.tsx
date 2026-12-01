"use client";

import type { ReactNode } from "react";
import { ConfidenceBadge, type Confidence } from "./ConfidenceBadge";
import { DependencyGraph, type ImpactGraph } from "./DependencyGraph";
import { RepairDiff, type Repair } from "./RepairDiff";
import { SeverityBadge, type Severity } from "./SeverityBadge";

export type ImpactEvidence = { record_type: string; id: string; detected_by: string };
export type ImpactItem = {
  id?: string;
  type?: string;
  name?: string;
  severity?: Severity;
  confidence?: Confidence;
  evidence?: ImpactEvidence;
  compatibility?: string;
  step_id?: string;
  step_name?: string;
  pipeline_id?: string;
  depth?: number;
};
export type SimulationResult = {
  asset_id: string;
  asset_name: string;
  change: Record<string, unknown>;
  summary: { breaking: number; warning: number; info: number; downstream_nodes: number; truncated: boolean };
  direct_impacts: ImpactItem[];
  downstream: ImpactItem[];
  affected_pipelines: ImpactItem[];
  affected_steps: ImpactItem[];
  affected_saved_queries: ImpactItem[];
  recent_queries_using: { count: number; latest_id: string | null; items: ImpactItem[] };
  inferred_name_matches: ImpactItem[];
  compatibility_findings: ImpactItem[];
  suggested_repairs: Repair[];
  uncovered: string[];
  graph: ImpactGraph;
};

function EvidenceChip({ evidence }: { evidence: ImpactEvidence }) {
  return <span className="inline-block rounded border border-[var(--border)] px-1.5 py-0.5 text-[10px] text-[var(--muted)]">{evidence.record_type} - {evidence.detected_by}</span>;
}

function ImpactRow({ item }: { item: ImpactItem }) {
  return (
    <li className="flex flex-wrap items-start gap-2 border-b border-[var(--border)] py-2.5 last:border-0">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{item.name ?? item.step_name ?? item.id ?? "Unnamed impact"}</p>
        {item.type && <p className="mt-0.5 text-[11px] text-[var(--muted)]">{item.type}{item.compatibility ? ` - ${item.compatibility}` : ""}</p>}
        {item.evidence && <div className="mt-1"><EvidenceChip evidence={item.evidence} /></div>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 pt-0.5">
        {item.severity && <SeverityBadge severity={item.severity} />}
        {item.confidence && <ConfidenceBadge confidence={item.confidence} />}
      </div>
    </li>
  );
}

function Section({ title, children, count }: { title: string; children: ReactNode; count?: number }) {
  const id = `impact-section-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-soft)]">
      <h3 id={id} className="mb-3 flex items-center gap-2 text-sm font-semibold">
        {title}
        {count !== undefined && <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-xs font-normal text-[var(--muted)]">{count}</span>}
      </h3>
      {children}
    </section>
  );
}

export function ImpactResults({ result }: { result: SimulationResult }) {
  const sections: { title: string; items: ImpactItem[] }[] = [
    { title: "Direct impacts", items: result.direct_impacts },
    { title: "Compatibility findings", items: result.compatibility_findings },
    { title: "Affected saved queries", items: result.affected_saved_queries },
    { title: "Affected pipelines", items: result.affected_pipelines },
    { title: "Affected pipeline steps", items: result.affected_steps },
  ];

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-4">
        {([
          ["Breaking", result.summary.breaking, "BREAKING"],
          ["Warnings", result.summary.warning, "WARNING"],
          ["Info", result.summary.info, "INFO"],
          ["Downstream nodes", result.summary.downstream_nodes, null],
        ] as const).map(([label, count, severity]) => (
          <div key={label} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <p className="text-xs text-[var(--muted)]">{label}</p>
            <div className="mt-2 flex items-baseline gap-2"><span className="text-2xl font-semibold">{count}</span>{severity && <SeverityBadge severity={severity} />}</div>
          </div>
        ))}
      </div>

      {sections.filter(({ items }) => items.length > 0).map(({ title, items }) => (
        <Section key={title} title={title} count={items.length}>
          <ul aria-label={`${title} list`}>{items.map((item, index) => <ImpactRow key={`${item.id ?? item.name ?? title}-${index}`} item={item} />)}</ul>
        </Section>
      ))}

      {result.recent_queries_using.count > 0 && (
        <Section title="Recent query usage" count={result.recent_queries_using.count}>
          <p className="text-sm">Recent successful queries reference this asset.</p>
          {result.recent_queries_using.items.length > 0 && <ul aria-label="Recent query usage list" className="mt-2">{result.recent_queries_using.items.map((item, index) => <ImpactRow key={item.id ?? index} item={item} />)}</ul>}
        </Section>
      )}

      {result.downstream.length > 0 && (
        <Section title="Downstream dependencies" count={result.downstream.length}>
          {Array.from(new Set(result.downstream.map((item) => item.depth ?? 1))).sort((a, b) => a - b).map((depth) => (
            <div key={depth} className="mb-3 last:mb-0">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Depth {depth}</p>
              <ul aria-label={`Depth ${depth} downstream nodes`}>{result.downstream.filter((item) => (item.depth ?? 1) === depth).map((item, index) => <ImpactRow key={item.id ?? index} item={item} />)}</ul>
            </div>
          ))}
        </Section>
      )}

      {result.suggested_repairs.length > 0 && (
        <Section title="Draft repairs" count={result.suggested_repairs.length}>
          <p className="mb-3 text-xs text-[var(--muted)]">These SQL rewrites are drafts only and are never applied to stored queries.</p>
          <div className="space-y-3">{result.suggested_repairs.map((repair, index) => <RepairDiff key={repair.record_id || index} repair={repair} />)}</div>
        </Section>
      )}

      {result.inferred_name_matches.length > 0 && (
        <Section title="Name-only matches (not confirmed)" count={result.inferred_name_matches.length}>
          <p className="mb-3 rounded-lg border border-[color-mix(in_srgb,var(--warning,#f59e0b)_35%,var(--border))] bg-[color-mix(in_srgb,var(--warning,#f59e0b)_6%,transparent)] p-3 text-xs text-[var(--muted)]">These are name-only matches, not confirmed dependencies. They are listed separately from confirmed impacts.</p>
          <ul aria-label="Name-only matches list">{result.inferred_name_matches.map((item, index) => <ImpactRow key={item.id ?? index} item={item} />)}</ul>
        </Section>
      )}

      {result.uncovered.length > 0 && (
        <Section title="Coverage limitations">
          <ul aria-label="Coverage limitations list" className="space-y-1.5">{result.uncovered.map((item, index) => <li key={index} className="text-xs leading-5 text-[var(--muted)]">- {item}</li>)}</ul>
        </Section>
      )}

      {result.graph.nodes.length > 0 && <Section title="Simulation dependency graph"><DependencyGraph graph={result.graph} /></Section>}
    </div>
  );
}
