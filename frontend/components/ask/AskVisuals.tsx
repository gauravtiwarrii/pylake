"use client";

import Link from "next/link";
import { BookOpen, Columns3, Database, History, Table2, Workflow, type LucideIcon } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatNumber } from "@/lib/format";
import type { AskCitation, AskAnswer } from "./types";
import s from "./ask.module.css";

const barLimit = 20;
const number = (value: unknown) => typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
const show = (value: unknown) => typeof value === "number" ? formatNumber(value) : String(value ?? "Empty");
const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });

function LineTip({ active, payload, label, measure }: { active?: boolean; payload?: readonly { value?: unknown }[]; label?: unknown; measure: string }) {
  if (!active || !payload?.length) return null;
  return <div className={s.tip}><span>{String(label)}</span><strong>{show(payload[0].value)}</strong><small>{measure}</small></div>;
}

export function AskChart({ answer }: { answer: AskAnswer }) {
  const rows = (answer.rows ?? []).slice(0, 200);
  const suggestion = answer.chart_suggestion;
  if (!suggestion || rows.length === 0) return null;
  const { x, y } = suggestion;
  if (suggestion.type === "table") return <span data-testid="ask-chart-table" hidden />;
  if (suggestion.type === "kpi") {
    const value = rows[0]?.[y];
    return <div data-testid="ask-chart-kpi" className={s.kpi}><strong>{show(value)}</strong><span>{(y || "Result").replaceAll("_", " ")}</span></div>;
  }
  if (suggestion.type === "line") return <figure data-testid="ask-chart-line" className={s.chart} role="img" aria-label={`Line chart of ${y} by ${x}. The same values are in the table below.`}>
    <figcaption>{y.replaceAll("_", " ")} by {x.replaceAll("_", " ")}</figcaption>
    <div><ResponsiveContainer width="100%" height="100%">
      <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
        <XAxis dataKey={x} stroke="var(--border-strong)" tick={{ fill: "var(--muted)", fontSize: 12 }} tickLine={false} minTickGap={28} />
        <YAxis stroke="none" tick={{ fill: "var(--muted)", fontSize: 12 }} tickLine={false} width={48} tickFormatter={(value: number) => compact.format(value)} />
        <Tooltip cursor={{ stroke: "var(--border-control)", strokeWidth: 1 }} isAnimationActive={false} content={(tip) => <LineTip active={tip.active} payload={tip.payload} label={tip.label} measure={y} />} />
        <Line type="linear" dataKey={y} stroke="var(--chart-1)" strokeWidth={2} dot={rows.length <= 16 ? { r: 3, fill: "var(--chart-1)", strokeWidth: 0 } : false} activeDot={{ r: 5, stroke: "var(--surface)", strokeWidth: 2 }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer></div>
  </figure>;
  const bars = rows.map((row) => ({ name: show(row[x]), value: number(row[y]) }));
  // Bars must start at zero and grow one way; anything else reads better as the table below.
  if (bars.some((bar) => !Number.isFinite(bar.value) || bar.value < 0)) return null;
  const top = Math.max(...bars.map((bar) => bar.value), 0);
  return <figure data-testid="ask-chart-bar" className={s.chart}>
    <figcaption>{y.replaceAll("_", " ")} by {x.replaceAll("_", " ")}</figcaption>
    <ol className={s.bars}>{bars.slice(0, barLimit).map((bar, index) => <li key={index}><span title={bar.name}>{bar.name}</span><i style={{ inlineSize: `${top ? Math.max((bar.value / top) * 100, 0.6) : 0.6}%` }} aria-hidden /><strong>{formatNumber(bar.value)}</strong></li>)}</ol>
    {bars.length > barLimit && <p className="muted">First {barLimit} of {bars.length}. The table has the rest.</p>}
  </figure>;
}

const sourceIcons: Record<string, LucideIcon> = { table: Table2, dataset: Database, pipeline: Workflow, column: Columns3, snapshot: History };

export function CitationChips({ citations, workspaceId }: { citations: AskCitation[]; workspaceId: string }) {
  if (!citations.length) return null;
  const base = `/workspaces/${workspaceId}`;
  const hrefFor = (item: AskCitation) => {
    const id = encodeURIComponent(item.id);
    if (item.type === "pipeline") return `${base}/pipelines?pipeline=${id}`;
    if (item.type === "dataset") return `${base}/data?dataset_id=${id}`;
    if (item.type === "snapshot") return `${base}/catalog?asset=${id}`;
    return `${base}/catalog?search=${encodeURIComponent(item.name)}`;
  };
  return <ul aria-label="Sources" className={s.sources}>{citations.map((item, index) => {
    const Icon = sourceIcons[item.type] ?? BookOpen;
    return <li key={`${item.type}-${item.id}-${item.column ?? index}`}>
      <Link href={hrefFor(item)} aria-label={`${item.type}: ${item.name}${item.column ? ` · ${item.column}` : ""}`}><Icon size={13} aria-hidden />{item.name}{item.column ? <span>{item.column}</span> : null}</Link></li>;
  })}</ul>;
}

export function ClarificationOptions({ tables, columns, onChoose }: {
  tables: NonNullable<AskAnswer["candidate_tables"]>;
  columns: NonNullable<AskAnswer["candidate_columns"]>;
  onChoose: (refinement: { kind: "table" | "column"; name: string; table?: string }) => void;
}) {
  if (!tables.length && !columns.length) return null;
  return <section aria-label="Clarification options" className={s.options}>
    {tables.length > 0 && <div><h3>Tables you can ask about</h3><div className="toolbar">{tables.map((table) => <button key={table.id} type="button" className="btn btn-sm" onClick={() => onChoose({ kind: "table", name: table.name })}>{table.name}</button>)}</div></div>}
    {columns.length > 0 && <div><h3>Columns you can mention</h3><div className="toolbar">{columns.map((column, index) => <button key={`${column.asset_id ?? column.table}-${column.name}-${index}`} type="button" className="btn btn-sm" onClick={() => onChoose({ kind: "column", name: column.name, table: column.table })}>{column.name}{column.table ? ` · ${column.table}` : ""}</button>)}</div></div>}
  </section>;
}
