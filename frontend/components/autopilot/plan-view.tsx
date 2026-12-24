"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Ban, Check, CircleAlert, CircleCheck, Eye, FileSearch, MoreHorizontal, Play, ShieldCheck, Sparkles, X } from "lucide-react";
import { api } from "@/lib/api";
import { formatDateTime, formatDuration, plural } from "@/lib/format";
import { providerName } from "@/components/copilot/types";
import { useConfirm } from "@/components/ui/confirm";
import { Notice, Spinner, StatusBadge } from "@/components/ui/feedback";
import { Menu, type MenuEntry } from "@/components/ui/menu";
import { ApproveButton } from "./ApprovalControls";
import { planProgress, planStages, planTitle } from "./plan-text";
import { PlanStepCard } from "./PlanStepCard";
import type { AutopilotPlan } from "./types";
import { RevisionEditor, RevisionHistory, WorkflowInspector } from "./WorkflowInspector";
import s from "./autopilot.module.css";

type Preflight = { revision: number; limitation: string; findings: { step: number; status: string; detail: string }[] };
type Report = {
  status: string; error_message: string | null; created: Record<string, string[]>;
  steps: { step_order: number; title: string; status: string; duration_ms: number | null; error_message: string | null }[];
  not_done: { step_order: number; reason: string }[];
};
const made: Record<string, [string, (id: string) => string | null]> = {
  pipeline_ids: ["Pipeline", (id) => `pipelines?pipeline=${id}`], dataset_ids: ["Dataset", (id) => `data?dataset_id=${id}`],
  schedule_ids: ["Schedule", () => null], version_ids: ["Table version", () => null], run_ids: ["Pipeline run", () => null],
};
const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

export function PlanView({ plan, workspaceId, canEdit, aiReady, onPlan, onListChanged }: {
  plan: AutopilotPlan; workspaceId: string; canEdit: boolean; aiReady: boolean; onPlan: (plan: AutopilotPlan) => void; onListChanged: () => void;
}) {
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [preflight, setPreflight] = useState<Preflight | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const path = `/api/v1/workspaces/${workspaceId}/ai/autopilot/plans/${plan.id}`;
  const { status } = plan;
  const terminal = ["SUCCEEDED", "FAILED", "CANCELLED"].includes(status);
  const open = ["DRAFT", "PREVIEWED", "APPROVED"].includes(status);
  const { done, stopped } = planProgress(status);
  const queues = plan.steps.some((step) => step.arguments_json.queue_run);

  useEffect(() => {
    if (!terminal) return;
    let active = true;
    void api<Report>(`${path}/report`).then((result) => { if (active) { setReport(result.data ?? null); if (result.error) setError(result.error); } });
    return () => { active = false; };
  }, [path, terminal, status]);
  const reload = useCallback(async () => {
    const result = await api<AutopilotPlan>(path);
    if (result.data) onPlan(result.data);
    onListChanged();
  }, [path, onPlan, onListChanged]);

  async function act(name: string, endpoint: string, body?: object) {
    setBusy(name);
    setError("");
    const result = await api<AutopilotPlan>(`${path}/${endpoint}`, { method: "POST", ...(body ? { body: JSON.stringify(body) } : {}) });
    setBusy("");
    if (result.data) { onPlan(result.data); onListChanged(); } else setError(result.error ?? "That did not work. Please try again.");
  }
  async function check() {
    setBusy("check");
    setError("");
    const result = await api<Preflight>(`${path}/dry-run`, { method: "POST" });
    setBusy("");
    if (result.data) setPreflight(result.data); else setError(result.error ?? "The preflight check is unavailable.");
  }
  async function execute() {
    if (status !== "APPROVED") return;
    setBusy("execute");
    setError("");
    let finished = false;
    const request = api<AutopilotPlan>(`${path}/execute`, { method: "POST" }).then((response) => { finished = true; return response; });
    // The request answers only at the end, so progress is read alongside it.
    while (!finished) {
      await wait(900);
      if (!finished) { const latest = await api<AutopilotPlan>(path); if (latest.data && !finished) onPlan(latest.data); }
    }
    const response = await request;
    setBusy("");
    if (response.data) onPlan(response.data); else { setError(response.error ?? "The plan did not run."); await reload(); }
    onListChanged();
  }
  async function reject() {
    if (await confirm({ title: "Reject this plan?", body: "It closes for good and can never run. You can still read it here.", confirmLabel: "Reject plan", danger: true })) await act("reject", "reject");
  }
  async function cancel() {
    if (status === "RUNNING" && !await confirm({ title: "Cancel this run?", body: "Steps that have finished stay in place. Steps that have not started are skipped.", confirmLabel: "Cancel run", cancelLabel: "Keep running", danger: true })) return;
    await act("cancel", "cancel");
  }
  const discuss = () => window.dispatchEvent(new CustomEvent("pylake:copilot", { detail: { prompt: `Explain this proposed workflow and its risks. Objective: ${plan.goal}. Steps: ${plan.steps.map((step) => `${step.title} (${step.action_key})`).join(", ")}` } }));

  const more: MenuEntry[] = [
    ...(aiReady ? [{ label: "Discuss with Copilot", icon: Sparkles, onSelect: discuss }] : []),
    ...(["DRAFT", "PREVIEWED"].includes(status) ? [{ label: "Check settings again", icon: FileSearch, disabled: !!busy, onSelect: () => void check() }] : []),
    ...(status === "PREVIEWED" ? [{ label: "Preview again", icon: Eye, disabled: !!busy, onSelect: () => void act("preview", "preview") }] : []),
    ...(open && canEdit ? [{ kind: "separator" as const }, { label: "Cancel plan", icon: X, disabled: !!busy, onSelect: () => void cancel() }, { label: "Reject plan", icon: Ban, danger: true, disabled: !!busy, onSelect: () => void reject() }] : []),
  ];
  const guidance = { DRAFT: "Preview it to see exactly what each action would do. A preview writes nothing.", PREVIEWED: canEdit ? "Read the preview below. Approving locks this exact version." : "An editor needs to approve this version.",
    APPROVED: canEdit ? "Approved. It runs only when you start it." : "An editor can start this plan.", RUNNING: "Running now. Results appear below as steps finish.", SUCCEEDED: "Every action finished.", FAILED: "It stopped before the end. The report says where.", CANCELLED: "It was cancelled.", REJECTED: "It was rejected and cannot run." }[status];
  const lines = plan.goal.split("\n");

  return <section aria-label="Selected Autopilot plan" className={s.plan}>
    <header className={s.head}><div><h2>{planTitle(plan.goal)}</h2>
      <p>{plan.ai_provider ? `Drafted by ${providerName(plan.ai_provider)}${plan.ai_model ? `, ${plan.ai_model}` : ""}` : "Built by hand"}, {formatDateTime(plan.created_at)}. Revision {plan.revision ?? 1}.</p></div><StatusBadge status={status} /></header>
    {lines.length > 1 && <details className={s.fold}><summary>Full request</summary><div><p style={{ whiteSpace: "pre-line" }}>{lines.map((line) => line.replace(/^user: /i, "You: ").replace(/^assistant: /i, "Autopilot: ")).join("\n")}</p></div></details>}

    <div className={s.gate}>
      <ol className={s.stages} aria-label="Plan progress">{planStages.map((name, index) => <li key={name} data-state={index < done ? "done" : index === done && !stopped ? "next" : undefined} aria-current={index === done && !stopped ? "step" : undefined}>
        <span aria-hidden>{index < done ? <Check size={12} strokeWidth={3} /> : index + 1}</span>{name}</li>)}</ol>
      <div className={s.act}><p>{guidance}</p><div className="toolbar">
        {status === "DRAFT" && <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => void act("preview", "preview")}>{busy === "preview" ? <Spinner /> : <Eye size={15} aria-hidden />}Preview changes</button>}
        {status === "PREVIEWED" && canEdit && <ApproveButton plan={plan} busy={busy === "approve"} onApprove={() => void act("approve", "approve", { plan_hash: plan.plan_hash })} />}
        {status === "APPROVED" && canEdit && <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => void execute()}>{busy === "execute" ? <Spinner /> : <Play size={14} aria-hidden />}{queues ? "Queue approved workflow" : "Run approved plan"}</button>}
        {status === "RUNNING" && canEdit && <button type="button" className="btn btn-danger" disabled={busy === "cancel"} onClick={() => void cancel()}>{busy === "cancel" ? <Spinner /> : <X size={14} aria-hidden />}Cancel run</button>}
        {more.length > 0 && <Menu label="More plan actions" trigger={<MoreHorizontal size={16} aria-hidden />} items={more} />}
      </div></div>
      {plan.plan_hash && <p className={s.hash}><ShieldCheck size={13} aria-hidden /><span>{status === "PREVIEWED" ? "Approval will lock fingerprint" : "Locked fingerprint"} <code title={plan.plan_hash}>{plan.plan_hash.slice(0, 16)}</code></span></p>}
    </div>
    {error && <Notice tone="danger">{error}</Notice>}
    {plan.error_message && <Notice tone="danger">{plan.error_message}</Notice>}
    {preflight && preflight.revision === plan.revision && <section aria-label="Preflight findings" className={s.block}><h3>Settings check</h3>
      <ul className={s.findings}>{preflight.findings.map((item) => <li key={item.step} data-ok={item.status === "PASSED"}>{item.status === "PASSED" ? <CircleCheck size={15} aria-hidden /> : <CircleAlert size={15} aria-hidden />}<span>Action {item.step}: {item.detail}</span></li>)}</ul><p className="muted">{preflight.limitation}</p></section>}

    {report && <section aria-label="Execution report" className={s.block}><h3>Report</h3>
      {report.error_message && report.error_message !== plan.error_message && <Notice tone="danger">{report.error_message}</Notice>}
      <ul className={s.runs}>{report.steps.map((item) => <li key={item.step_order}><strong>{item.title}</strong><StatusBadge status={item.status} /><span className="muted">{item.duration_ms === null ? "" : formatDuration(item.duration_ms)}</span>{item.error_message && <p>{item.error_message}</p>}</li>)}</ul>
      {Object.values(report.created).some((ids) => ids.length > 0) && <><h4>What it created</h4><ul className={s.created}>{Object.entries(report.created).flatMap(([kind, ids]) => [...new Set(ids)].map((id) => { const [label, href] = made[kind] ?? [kind.replaceAll("_", " "), () => null], to = href(id); return <li key={kind + id}>{to ? <Link href={`/workspaces/${workspaceId}/${to}`}>{label}</Link> : <span>{label}</span>} <code title={id}>{id.slice(0, 8)}</code></li>; }))}</ul></>}
      {report.not_done.length > 0 && <p className="muted">Not finished: {report.not_done.map((item) => `action ${item.step_order} (${item.reason.toLowerCase()})`).join(", ")}.</p>}
    </section>}

    {!!plan.assumptions?.length && <section className={s.block}><h3>{open ? "Assumptions to confirm" : "Assumptions"}</h3><ul className={s.assumptions}>{plan.assumptions.map((item, index) => <li key={index}>{item}</li>)}</ul></section>}
    {plan.steps.filter((step) => step.action_key === "create_pipeline").map((step) => <WorkflowInspector key={step.id} workspaceId={workspaceId} step={step} onFinished={reload} />)}
    <section className={s.block}><h3>{plural(plan.steps.length, "action")}</h3>{plan.steps.length ? <div className={s.steps}>{plan.steps.map((step) => <PlanStepCard key={step.id} step={step} />)}</div> : <p className="muted">This plan has no actions.</p>}</section>
    {open && canEdit && <RevisionEditor key={`${plan.id}-${plan.revision}`} plan={plan} saved={(next) => { setPreflight(null); onPlan(next); onListChanged(); }} />}
    {(plan.revision ?? 1) > 1 && <RevisionHistory key={`${plan.id}-${plan.revision}-${status}-history`} plan={plan} />}
    {dialog}
  </section>;
}
