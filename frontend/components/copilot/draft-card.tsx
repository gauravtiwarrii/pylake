"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ArrowUpRight, Check, Plus, X } from "lucide-react";
import { api } from "@/lib/api";
import { formatNumber, plural } from "@/lib/format";
import { transformLabels, type TransformType } from "@/components/lakehouse/transform";
import { layerName } from "@/components/lakehouse/types";
import { stepIcons } from "@/components/pipelines/pipeline-graph";
import { stepTypes, type StepInput } from "@/components/pipelines/graph-model";
import { CodeBlock } from "@/components/ui/code";
import { useConfirm } from "@/components/ui/confirm";
import { Badge, Notice, Spinner } from "@/components/ui/feedback";
import { LayerGlyph } from "@/components/ui/page-header";
import { toast } from "@/components/ui/toast";
import { Markdown } from "./markdown";
import type { Draft, DraftKind } from "./types";
import s from "./copilot.module.css";

export const draftTitles: Record<DraftKind, string> = {
  sql: "SQL draft", explain: "Query explanation", fix: "Error diagnosis", profile: "Dataset analysis", transformation: "Transformation draft", pipeline: "Pipeline draft",
};
const working: Record<DraftKind, string> = {
  sql: "Writing a query and checking it is read-only", explain: "Reading the query", fix: "Looking for the cause", profile: "Measuring up to 10,000 rows",
  transformation: "Choosing a transformation and checking its columns", pipeline: "Arranging steps and checking the order",
};

const readable = (value: unknown): string => Array.isArray(value) ? value.map(readable).join(", ")
  : value && typeof value === "object" ? Object.entries(value).map(([key, item]) => `${key} → ${readable(item)}`).join(", ")
  : typeof value === "boolean" ? (value ? "Yes" : "No") : String(value ?? "Empty");

type Profile = {
  row_count?: number | null; column_count?: number | null; sample_rows?: number; duplicate_rows_sampled?: number;
  statistics?: Record<string, { data_type?: string; null_percentage?: number; distinct_count?: number }>; numeric_outliers_sampled?: Record<string, number>;
};

function ProfileFacts({ profile }: { profile: Profile }) {
  const columns = Object.entries(profile.statistics ?? {});
  const empty = columns.filter(([, item]) => (item.null_percentage ?? 0) > 0).sort((a, b) => (b[1].null_percentage ?? 0) - (a[1].null_percentage ?? 0));
  const outliers = Object.entries(profile.numeric_outliers_sampled ?? {}).filter(([, count]) => count > 0);
  return <dl className="dl">
    <div><dt>Size</dt><dd>{plural(profile.row_count ?? 0, "row")}, {plural(profile.column_count ?? 0, "column")}</dd></div>
    <div><dt>Rows measured</dt><dd>{formatNumber(profile.sample_rows ?? 0)}</dd></div>
    <div><dt>Repeated rows</dt><dd>{formatNumber(profile.duplicate_rows_sampled ?? 0)}</dd></div>
    <div><dt>Columns with empty values</dt><dd>{empty.length ? empty.slice(0, 4).map(([name, item]) => `${name} (${formatNumber(item.null_percentage ?? 0)}%)`).join(", ") + (empty.length > 4 ? ` and ${empty.length - 4} more` : "") : "None"}</dd></div>
    <div><dt>Unusually high or low numbers</dt><dd>{outliers.length ? outliers.slice(0, 4).map(([name, count]) => `${name} (${count})`).join(", ") : "None"}</dd></div>
  </dl>;
}

/** One generated draft. Nothing here changes the workspace until its own button is pressed. */
export function DraftCard({ draft, workspaceId, canEdit, onOpenSql, codeActions, onDismiss, onRetry }: {
  draft: Draft; workspaceId: string; canEdit: boolean; onOpenSql: (sql: string) => void; codeActions: (code: string, language: string) => ReactNode; onDismiss: () => void; onRetry: () => void;
}) {
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ label: string; href: string } | null>(null);
  const base = `/api/v1/workspaces/${workspaceId}`, here = `/workspaces/${workspaceId}`;
  const { kind, value } = draft;
  const explanation = typeof value?.explanation === "string" ? value.explanation : "";
  const layer = value?.target_layer === "GOLD" ? "GOLD" : "SILVER";
  const steps = (Array.isArray(value?.steps) ? value.steps : []) as StepInput[];
  const configuration = Object.entries((value?.configuration ?? {}) as Record<string, unknown>);

  async function apply(path: string, body: object, finish: (id: string) => { label: string; href: string }) {
    setBusy(true);
    setError("");
    const result = await api<{ id: string }>(base + path, { method: "POST", body: JSON.stringify(body) });
    setBusy(false);
    if (!result.data) { setError(result.error ?? "The change was not made."); return; }
    const next = finish(result.data.id);
    setDone(next);
    toast(next.label);
  }
  async function transform() {
    if (!draft.tableId || !value) return;
    const ok = await confirm({ title: `Create a new ${layerName[layer]} version?`, body: "PyLake reads the table's latest version, applies this transformation and saves the result as a new version. Existing versions stay as they are.", confirmLabel: "Create version" });
    if (ok) await apply(`/lakehouse/tables/${draft.tableId}/transform`, { transformation_type: value.transformation_type, configuration: value.configuration, target_layer: layer },
      () => ({ label: `New ${layerName[layer]} version created`, href: `${here}/lakehouse?table=${draft.tableId}` }));
  }

  return <section className={s.draft} aria-label={draftTitles[kind]} aria-busy={!value && !draft.error}>
    <header><strong>{draftTitles[kind]}</strong>
      {kind === "sql" && value?.validated === true && <Badge tone="success" icon={Check}>Read-only checked</Badge>}
      {(kind === "transformation" || kind === "pipeline") && value && !done && <Badge>Not applied</Badge>}
      <button type="button" className="btn btn-icon btn-sm btn-ghost" aria-label={`Dismiss ${draftTitles[kind].toLowerCase()}`} onClick={onDismiss}><X size={14} aria-hidden /></button></header>
    {!value && !draft.error && <p role="status" className={s.working}><Spinner />{working[kind]}</p>}
    {draft.error && <Notice tone="danger" action={<button type="button" className="btn btn-sm" onClick={onRetry}>Try again</button>}>{draft.error}</Notice>}
    {value && <>
      {kind === "sql" && typeof value.sql === "string" && <CodeBlock code={value.sql} title="SQL" actions={<button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenSql(String(value.sql))}><ArrowUpRight size={12} aria-hidden />Open in editor</button>} />}
      {kind === "profile" && <ProfileFacts profile={(value.profile ?? {}) as Profile} />}
      {kind === "transformation" && <dl className="dl">
        <div><dt>Operation</dt><dd>{transformLabels[value.transformation_type as TransformType] ?? String(value.transformation_type)}</dd></div>
        {configuration.map(([key, item]) => <div key={key}><dt>{key.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase())}</dt><dd className="mono">{readable(item)}</dd></div>)}
        <div><dt>Writes to</dt><dd className={s.layer}><LayerGlyph layer={layer} />{layerName[layer]}</dd></div>
      </dl>}
      {kind === "pipeline" && <>
        <p className={s.name}><strong>{String(value.name)}</strong>{value.description ? <span>{String(value.description)}</span> : null}</p>
        <ol className={s.steps}>{steps.map((step) => { const Icon = stepIcons[step.step_type]; return <li key={step.step_key}>{Icon && <Icon size={14} aria-hidden />}<span>{step.name}<small>{stepTypes[step.step_type] ?? step.step_type}{step.dependencies?.length ? `, after ${step.dependencies.map((key) => steps.find((item) => item.step_key === key)?.name ?? key).join(" and ")}` : ""}</small></span></li>; })}</ol>
      </>}
      {explanation && <Markdown text={explanation} codeActions={codeActions} />}
      {kind === "profile" && !explanation && <p className="muted">{typeof value.ai_error === "string" ? `The measurements are complete, but the written explanation failed: ${value.ai_error}` : "These are measurements only. A written explanation needs an AI provider."}</p>}
      {error && <Notice tone="danger">{error}</Notice>}
      {done ? <Notice tone="success" action={<Link className="btn btn-sm" href={done.href}>Open<ArrowUpRight size={12} aria-hidden /></Link>}>{done.label}</Notice> : <>
        {kind === "transformation" && (draft.tableId
          ? canEdit ? <div className="toolbar"><button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void transform()}>{busy ? <Spinner size={12} /> : <Plus size={13} aria-hidden />}Create {layerName[layer]} version</button></div> : <p className="muted">Editors and admins can create versions.</p>
          : <p className="muted">Transformations run on lakehouse tables. <Link href={`${here}/lakehouse`}>Register this dataset as a table</Link>, then ask again with the table selected.</p>)}
        {kind === "pipeline" && (canEdit ? <div className="toolbar"><button type="button" className="btn btn-primary btn-sm" disabled={busy || !steps.length} onClick={() => void apply("/pipelines", { name: value.name, description: value.description, status: "DRAFT", steps }, (id) => ({ label: `${String(value.name)} created as a draft`, href: `${here}/pipelines?pipeline=${id}` }))}>{busy ? <Spinner size={12} /> : <Plus size={13} aria-hidden />}Create draft pipeline</button><span className="muted">It will not run until you start it.</span></div> : <p className="muted">Editors and admins can create pipelines.</p>)}
        {kind === "profile" && draft.datasetId && <div className="toolbar"><Link className="btn btn-sm" href={`${here}/data?dataset_id=${draft.datasetId}`}>Open dataset<ArrowUpRight size={12} aria-hidden /></Link></div>}
      </>}
    </>}
    {dialog}
  </section>;
}
