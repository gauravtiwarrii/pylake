"use client";

import Link from "next/link";
import { ArrowUpRight, BookOpen, CircleHelp, Sparkles, SquareTerminal, type LucideIcon } from "lucide-react";
import { Badge, Notice, type Tone } from "@/components/ui/feedback";
import { CodeBlock } from "@/components/ui/code";
import { formatNumber, plural } from "@/lib/format";
import type { AskAnswer } from "./types";
import { AskChart, CitationChips, ClarificationOptions } from "./AskVisuals";
import s from "./ask.module.css";

export const answerKinds: Record<string, { label: string; icon: LucideIcon; tone: Tone }> = {
  metadata: { label: "From workspace records", icon: BookOpen, tone: "neutral" },
  data: { label: "From a query", icon: SquareTerminal, tone: "info" },
  clarification: { label: "Needs one more detail", icon: CircleHelp, tone: "warning" },
  unsupported: { label: "Outside what Ask can answer", icon: CircleHelp, tone: "neutral" },
};
const confidence = { high: "High confidence", medium: "Medium confidence", low: "Low confidence" };

function display(value: unknown) {
  if (value === null || value === undefined) return <span className="muted">Empty</span>;
  if (typeof value === "number") return formatNumber(value);
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

export function AskAnswerCard({ answer, workspaceId, onRefine }: {
  answer: AskAnswer;
  workspaceId: string;
  onRefine: (refinement: { kind: "table" | "column"; name: string; table?: string }) => void;
}) {
  const rows = (answer.rows ?? answer.table_rows ?? []).slice(0, 200);
  const columns = answer.columns?.length ? answer.columns.map((item) => item.name) : Object.keys(rows[0] ?? {});
  const numeric = new Set(columns.filter((column) => rows.length && rows.every((row) => row[column] === null || typeof row[column] === "number")));
  const kind = answerKinds[answer.answer_type] ?? answerKinds.metadata;
  const single = answer.chart_suggestion?.type === "kpi";

  return <article aria-label="Ask answer" className={s.answer}>
    <header><h2>{answer.question}</h2>
      <div className="toolbar"><Badge tone={kind.tone} icon={kind.icon}>{kind.label}</Badge>{answer.answer_type !== "unsupported" && <span className="muted">{confidence[answer.confidence]}</span>}{answer.ai_used && <Badge tone="ai" icon={Sparkles}>AI wrote the query</Badge>}</div></header>
    <p className={s.summary}>{answer.summary}</p>
    {answer.ai_explanation && <Notice tone="ai"><p><strong>AI estimate:</strong> {answer.ai_explanation}</p></Notice>}
    <AskChart answer={answer} />
    {rows.length > 0 && !single && <div className="card"><div className="table-wrap" style={{ maxHeight: 380 }} tabIndex={0} role="group" aria-label="Result rows">
      <table className="table">
        <caption className="sr-status">Query or metadata results</caption>
        <thead><tr>{columns.map((column) => <th key={column} scope="col" className={numeric.has(column) ? "num" : undefined}>{column}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}>{columns.map((column) => <td key={column} className={numeric.has(column) ? "num" : undefined}>{display(row[column])}</td>)}</tr>)}</tbody>
      </table></div>
      <p className={s.count}>{plural(rows.length, "row")}{answer.truncated ? ", limited to the first 200" : ""}</p>
    </div>}
    <ClarificationOptions tables={answer.candidate_tables ?? []} columns={answer.candidate_columns ?? []} onChoose={onRefine} />
    {answer.citations.length > 0 && <section aria-label="Answer citations" className={s.meta}><h3>Sources</h3><CitationChips citations={answer.citations} workspaceId={workspaceId} /></section>}
    {answer.sql && <details className={s.query}><summary>Query used</summary>
      <CodeBlock code={answer.sql} title="Read-only SQL" actions={<Link className="btn btn-ghost btn-sm" href={`/workspaces/${workspaceId}/sql?sql=${encodeURIComponent(answer.sql)}`}><ArrowUpRight size={12} aria-hidden />Open in SQL Workspace</Link>} /></details>}
    {answer.limitations.length > 0 && <section className={s.meta}><h3>Limits of this answer</h3><ul>{answer.limitations.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}</ul></section>}
  </article>;
}
