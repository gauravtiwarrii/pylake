"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRight, CircleAlert, CircleCheck, Columns3, Database, SquareTerminal, Table2, TriangleAlert, Workflow, type LucideIcon } from "lucide-react";
import { Notice } from "@/components/ui/feedback";
import { plural } from "@/lib/format";
import { ConfidenceBadge, type Confidence } from "./ConfidenceBadge";
import { DependencyGraph, type ImpactGraph } from "./DependencyGraph";
import { impactHref, isPastQuery, typeLabels } from "./links";
import { RepairDiff, type Repair } from "./RepairDiff";
import { SeverityBadge, type Severity } from "./SeverityBadge";
import s from "./impact.module.css";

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

const icons: Record<string, LucideIcon> = { saved_query: SquareTerminal, query_history: SquareTerminal, observed_query: SquareTerminal, pipeline: Workflow, pipeline_step: Workflow, column: Columns3, dataset: Database, dataset_version: Table2, asset: Table2 };

/** Says how a link was found in words; unknown detectors are shown as the API names them. */
export function reasonFor(evidence?: ImpactEvidence) {
  if (!evidence) return "";
  const found = evidence.detected_by;
  if (/SQLGlot.*column/i.test(found)) return "Its SQL uses this table and column";
  if (/SQLGlot/i.test(found)) return "Its SQL reads this table";
  if (/step configuration table reference/i.test(found)) return "Its settings name this table";
  const field = /^configuration field (.+) references (.+)$/i.exec(found);
  if (field) return `Its “${field[1]}” setting uses ${field[2]}`;
  if (/catalog schema record/i.test(found)) return "Recorded in the catalog schema";
  return found;
}
const nameOf = (item: ImpactItem) => item.name === "Observed query" ? "Query run in SQL Workspace" : item.name === "ask" ? "Question in Ask Lakehouse" : item.name ?? item.step_name ?? item.compatibility ?? "Unnamed item";
/** The API reports one entry per piece of evidence. People need one entry per thing. */
function unique(items: ImpactItem[]) {
  const seen = new Map<string, ImpactItem>();
  items.forEach((item, index) => { const key = item.id ?? item.name ?? String(index); if (!seen.has(key)) seen.set(key, item); });
  return [...seen.values()];
}

function Row({ item, workspaceId }: { item: ImpactItem; workspaceId?: string }) {
  const Icon = icons[item.type ?? ""] ?? TriangleAlert, href = impactHref(workspaceId, item), name = nameOf(item), reason = reasonFor(item.evidence);
  return <li className={s.item}><Icon size={16} strokeWidth={1.7} aria-hidden />
    <div>{href ? <Link href={href}>{name}<ArrowUpRight size={13} aria-hidden /></Link> : <strong>{name}</strong>}
      <p>{[item.type && typeLabels[item.type], item.compatibility !== name && item.compatibility, reason].filter(Boolean).join(". ")}</p></div>
    <span className="toolbar">{item.severity && <SeverityBadge severity={item.severity} />}{item.confidence && <ConfidenceBadge confidence={item.confidence} />}</span></li>;
}

function Items({ items, workspaceId, label }: { items: ImpactItem[]; workspaceId?: string; label: string }) {
  const all = unique(items), past = all.filter((item) => isPastQuery(item.type)), rest = past.length > 2 ? all.filter((item) => !isPastQuery(item.type)) : all;
  return <>{rest.length > 0 && <ul aria-label={label}>{rest.map((item, index) => <Row key={item.id ?? index} item={item} workspaceId={workspaceId} />)}</ul>}
    {past.length > 2 && <details className={s.more}><summary>{plural(past.length, "past query", "past queries")} {past.every((item) => item.severity === "BREAKING") ? "would fail if run again" : past.length === 1 ? "uses it" : "use it"}</summary><ul aria-label="Past queries">{past.map((item) => <Row key={item.id} item={item} workspaceId={workspaceId} />)}</ul></details>}</>;
}

function Section({ title, children, count, note }: { title: string; children: ReactNode; count?: number; note?: string }) {
  const id = `impact-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return <section aria-labelledby={id} className={s.section}>
    <h3 id={id}>{title}{count !== undefined && <span className="muted">{count}</span>}</h3>
    {note && <p className="muted">{note}</p>}
    {children}
  </section>;
}

export function describeChange(change: Record<string, unknown>, asset: string, step?: string) {
  const { type, column, new_name: name, new_type: kind } = change;
  switch (type) {
    case "rename_column": return `Renaming ${column} to ${name}`;
    case "drop_column": return `Dropping ${column}`;
    case "change_type": return `Changing ${column} to ${kind}`;
    case "rename_table": return `Renaming ${asset} to ${name}`;
    case "drop_table": return `Dropping ${asset}`;
    case "remove_pipeline_step": return `Removing ${step ?? "this step"}`;
    default: return `Changing ${step ?? "this step"}`;
  }
}

export function ImpactResults({ result, workspaceId, stepName }: { result: SimulationResult; workspaceId?: string; stepName?: string }) {
  const { breaking, warning, info, downstream_nodes: reached } = result.summary;
  const direct = unique(result.direct_impacts), listed = new Set(direct.map((item) => item.id));
  const pipelines = new Map<string, ImpactItem[]>();
  for (const item of result.affected_pipelines) if (item.id) pipelines.set(item.id, [...(pipelines.get(item.id) ?? []), item]);
  const steps = unique(result.affected_steps).filter((item) => !item.pipeline_id || !pipelines.has(item.pipeline_id));
  const saved = result.affected_saved_queries.filter((item) => !listed.has(item.id));
  const recent = result.recent_queries_using.items.filter((item) => !listed.has(item.id));
  const findings = result.compatibility_findings.filter((item) => !result.direct_impacts.some((other) => other.compatibility && other.compatibility === item.compatibility));
  const downstream = unique(result.downstream);
  const names = new Map([...direct, ...result.affected_saved_queries, ...result.recent_queries_using.items, ...result.affected_steps].flatMap((item) => [[item.id, nameOf(item)], [item.step_id, nameOf(item)]] as const));
  const past = new Set(result.recent_queries_using.items.map((item) => item.id));
  const repairs = result.suggested_repairs.filter((repair) => !past.has(repair.record_id)), oldRepairs = result.suggested_repairs.filter((repair) => past.has(repair.record_id));
  const tone = breaking ? "danger" : warning ? "warning" : "success";
  const Verdict = breaking ? CircleAlert : warning ? TriangleAlert : CircleCheck;
  const change = describeChange(result.change, result.asset_name, stepName);

  return <div className={s.results}>
    <div className={s.verdict} data-tone={tone}><Verdict size={22} strokeWidth={1.7} aria-hidden /><div>
      <h2>{change} {breaking ? `breaks ${plural(breaking, "recorded use", "recorded uses")}` : warning ? `needs ${plural(warning, "follow-up")}` : "has no recorded effect"}</h2>
      <p>{[plural(breaking, "breaking finding"), plural(warning, "warning"), info ? plural(info, "note") : "", `${plural(reached, "connection")} checked downstream`].filter(Boolean).join(", ")}. Nothing has been changed.</p></div></div>
    {result.summary.truncated && <Notice tone="warning">The dependency search stopped at its limit, so some effects may be missing.</Notice>}

    {direct.length > 0 && <Section title="Direct impacts" count={direct.length}><Items items={direct} workspaceId={workspaceId} label="Direct impacts list" /></Section>}
    {findings.length > 0 && <Section title="Compatibility findings" count={findings.length}><Items items={findings} workspaceId={workspaceId} label="Compatibility findings list" /></Section>}
    {saved.length > 0 && <Section title="Affected saved queries" count={saved.length}><Items items={saved} workspaceId={workspaceId} label="Affected saved queries list" /></Section>}
    {pipelines.size > 0 && <Section title="Affected pipelines" count={pipelines.size}><ul aria-label="Affected pipelines list">{[...pipelines].map(([id, items]) => {
      const worst = items.find((item) => item.severity === "BREAKING") ?? items.find((item) => item.severity === "WARNING") ?? items[0];
      const named = [...new Set([...items.map((item) => item.step_name), ...result.affected_steps.filter((item) => item.pipeline_id === id).map((item) => item.name)].filter(Boolean))];
      return <Row key={id} workspaceId={workspaceId} item={{ ...worst, id, type: "pipeline", evidence: undefined, compatibility: named.length ? `${named.length === 1 ? "Step" : "Steps"} ${named.join(", ")}` : undefined }} />;
    })}</ul></Section>}
    {steps.length > 0 && <Section title="Affected pipeline steps" count={steps.length}><Items items={steps} workspaceId={workspaceId} label="Affected pipeline steps list" /></Section>}
    {recent.length > 0 && <Section title="Recent query usage" count={result.recent_queries_using.count}><Items items={recent} workspaceId={workspaceId} label="Recent query usage list" /></Section>}

    {result.suggested_repairs.length > 0 && <Section title="Draft repairs" count={result.suggested_repairs.length} note="Rewritten SQL to review and copy. PyLake never edits stored queries for you.">
      <div className={s.repairs}>{repairs.map((repair, index) => <RepairDiff key={repair.record_id || index} repair={repair} name={names.get(repair.record_id)} workspaceId={workspaceId} />)}</div>
      {oldRepairs.length > 0 && <details className={s.more}><summary>{plural(oldRepairs.length, "rewrite")} for past queries</summary><div className={s.repairs}>{oldRepairs.map((repair) => <RepairDiff key={repair.record_id} repair={repair} name={names.get(repair.record_id)} workspaceId={workspaceId} />)}</div></details>}
    </Section>}

    {downstream.length > 0 && <Section title="Downstream dependencies" count={downstream.length}>
      <details className={s.more}><summary>List everything the search reached</summary>{[...new Set(downstream.map((item) => item.depth ?? 1))].sort((a, b) => a - b).map((depth) => <div key={depth}>
        <h4>{depth === 1 ? "Directly connected" : `${depth} steps away`}</h4><Items items={downstream.filter((item) => (item.depth ?? 1) === depth)} workspaceId={workspaceId} label={`Depth ${depth} downstream items`} /></div>)}</details></Section>}

    {result.inferred_name_matches.length > 0 && <Section title="Name-only matches (not confirmed)" count={result.inferred_name_matches.length} note="These share a name with the asset, but nothing recorded links them. Check them yourself.">
      <Items items={result.inferred_name_matches} workspaceId={workspaceId} label="Name-only matches list" /></Section>}
    {result.uncovered.length > 0 && <Section title="Coverage limitations" note="What this simulation could not see."><ul aria-label="Coverage limitations list" className={s.limits}>{result.uncovered.map((item, index) => <li key={index}>{item}</li>)}</ul></Section>}
    {result.graph.nodes.length > 0 && <Section title="Simulation dependency graph"><DependencyGraph graph={result.graph} workspaceId={workspaceId} /></Section>}
  </div>;
}
