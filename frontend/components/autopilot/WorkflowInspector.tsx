import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PipelineGraph } from "@/components/pipelines/pipeline-graph";
import { stepTypes, type Step, type StepInput } from "@/components/pipelines/graph-model";
import { Notice, Spinner, StatusBadge } from "@/components/ui/feedback";
import { api } from "@/lib/api";
import { formatDateTime, formatDuration, plural } from "@/lib/format";
import { Settings } from "./PlanStepCard";
import type { AutopilotPlan, PlanStep } from "./types";
import s from "./autopilot.module.css";

function nodesFor(step: PlanStep): Step[] {
  if (!Array.isArray(step.arguments_json.steps)) return [];
  return step.arguments_json.steps.flatMap((node: StepInput) =>
    node && Object.hasOwn(stepTypes, node.step_type) && typeof node.step_key === "string" ? [{
      ...node, id: node.step_key, configuration_json: node.configuration ?? {},
      dependencies_json: node.dependencies ?? [],
    }] : []);
}

type Telemetry = {
  run: { status: string; duration_ms: number | null };
  steps: { id: string; pipeline_step_id: string; status: string; duration_ms: number | null; rows_processed: number | null;
    error_message: string | null; output_metadata_json: { dataset_id?: string; version_id?: string } }[];
};

export function WorkflowInspector({ step, workspaceId, onFinished }: {
  step: PlanStep; workspaceId: string; onFinished: () => void;
}) {
  const nodes = nodesFor(step);
  const [selected, setSelected] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<Telemetry | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const pipeline = String(step.result_json?.pipeline_id ?? "");
  const run = String(step.result_json?.run_id ?? "");
  useEffect(() => {
    if (!run) return;
    const controller = new AbortController();
    let timer: number | undefined;
    const base = `/api/v1/workspaces/${workspaceId}/pipelines`;
    void api<{ steps: Step[] }>(`${base}/${pipeline}`, { signal: controller.signal }).then(({ data }) => {
      if (data && !controller.signal.aborted) setNames(Object.fromEntries(data.steps.map((item) => [item.id, item.step_key])));
    });
    async function refresh() {
      const result = await api<Telemetry>(`${base}/runs/${run}/logs`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setError(result.error ?? "");
      if (result.data) {
        setTelemetry(result.data);
        if (!["RUNNING", "QUEUED"].includes(result.data.run.status)) {
          if (step.status === "RUNNING") onFinished();
          return;
        }
      }
      timer = window.setTimeout(refresh, 2000);
    }
    void refresh();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [workspaceId, pipeline, run, step.status, onFinished]);
  const current = nodes.find((node) => node.step_key === selected);
  const titleOf = (key?: string) => nodes.find((node) => node.step_key === key)?.name ?? key ?? "Pipeline step";

  return <section aria-label="Pipeline workflow" className={s.workflow}>
    <header><h3>{String(step.arguments_json.name ?? "Pipeline")}</h3>{telemetry && <span aria-live="polite"><StatusBadge status={telemetry.run.status} /></span>}
      {pipeline && <Link className="btn btn-sm btn-ghost" href={`/workspaces/${workspaceId}/pipelines?pipeline=${pipeline}`}>Open pipeline<ArrowUpRight size={13} aria-hidden /></Link>}</header>
    {nodes.length > 0 && <>
      <div className={s.canvas}><PipelineGraph steps={nodes} selected={selected} onSelect={setSelected} storageKey={`workflow-${step.id}`}
        statuses={Object.fromEntries((telemetry?.steps ?? []).map((item) => [names[item.pipeline_step_id], item.status]))} /></div>
      {current ? <div className={s.node}><strong>{current.name}</strong><span className="muted">{stepTypes[current.step_type]}{current.dependencies_json.length ? `, after ${current.dependencies_json.map(titleOf).join(" and ")}` : ""}</span><Settings values={current.configuration_json} /></div>
        : <p className="muted">Select a step to read its exact settings.</p>}
    </>}
    {error && <Notice tone="danger">{error}</Notice>}
    {telemetry && <ul className={s.runs} aria-label="Measured steps">{telemetry.steps.map((item) => <li key={item.id}>
      <strong>{titleOf(names[item.pipeline_step_id])}</strong><StatusBadge status={item.status} />
      <span className="muted">{[item.duration_ms != null && formatDuration(item.duration_ms), item.rows_processed != null && plural(item.rows_processed, "row")].filter(Boolean).join(", ")}</span>
      {item.output_metadata_json.dataset_id && <Link href={`/workspaces/${workspaceId}/data?dataset_id=${item.output_metadata_json.dataset_id}`}>View dataset</Link>}
      {item.error_message && <p role="alert">{item.error_message}</p>}
    </li>)}</ul>}
  </section>;
}

export function RevisionEditor({ plan, saved }: { plan: AutopilotPlan; saved: (plan: AutopilotPlan) => void }) {
  const [goal, setGoal] = useState(plan.goal);
  const [assumptions, setAssumptions] = useState((plan.assumptions ?? []).join("\n"));
  const [steps, setSteps] = useState(() => JSON.stringify(plan.steps.map((item) => ({
    action_key: item.action_key, title: item.title, rationale: item.rationale, evidence: item.evidence_json, arguments: item.arguments_json,
  })), null, 2));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    let parsed;
    try { parsed = JSON.parse(steps); } catch { setError("The actions are not valid JSON. Check for a missing comma or bracket."); return; }
    setBusy(true);
    const result = await api<AutopilotPlan>(`/api/v1/workspaces/${plan.workspace_id}/ai/autopilot/plans/${plan.id}`, {
      method: "PATCH", body: JSON.stringify({ goal, steps: parsed, assumptions: assumptions.split("\n").map((item) => item.trim()).filter(Boolean), revision: plan.revision ?? 1 }),
    });
    setBusy(false);
    setError(result.error ?? "");
    if (result.data) saved(result.data);
  }
  return <details className={s.fold}><summary>Edit this plan</summary><div>
    <label className="field"><span>Objective</span><input className="input" value={goal} maxLength={4000} onChange={(event) => setGoal(event.target.value)} /></label>
    <label className="field"><span>Assumptions, one per line</span><textarea className="input" value={assumptions} onChange={(event) => setAssumptions(event.target.value)} /></label>
    <label className="field"><span>Actions as JSON</span><textarea className="input mono" rows={12} spellCheck={false} value={steps} onChange={(event) => setSteps(event.target.value)} /></label>
    {error && <Notice tone="danger">{error}</Notice>}
    <div className="toolbar"><button type="button" className="btn" disabled={busy} onClick={() => void save()}>{busy && <Spinner size={13} />}Save draft and require fresh approval</button></div>
  </div></details>;
}

export function RevisionHistory({ plan }: { plan: AutopilotPlan }) {
  const [history, setHistory] = useState<AutopilotPlan[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true);
    const result = await api<AutopilotPlan[]>(`/api/v1/workspaces/${plan.workspace_id}/ai/autopilot/plans/${plan.id}/revisions?offset=${history.length}`);
    if (result.data) setHistory((previous) => [...previous, ...result.data!]);
    setError(result.error ?? "");
    setBusy(false);
  }
  return <details className={s.fold} onToggle={(event) => { if (event.currentTarget.open && !history.length && !busy) void load(); }}>
    <summary>Earlier revisions</summary><div>
      {error && <Notice tone="danger">{error}</Notice>}
      {history.map((revision) => <details key={revision.revision} className={s.revision}>
        <summary>Revision {revision.revision}<StatusBadge status={revision.status} /></summary>
        <p>{revision.goal}</p>
        {revision.approved_at && <p className="muted">Approved {formatDateTime(revision.approved_at)}</p>}
        <pre tabIndex={0} aria-label={`Actions in revision ${revision.revision}`}>{JSON.stringify(revision.steps.map((item) => ({ action: item.action_key, arguments: item.arguments_json })), null, 2)}</pre>
      </details>)}
      {history.length < (plan.revision ?? 1) && <div className="toolbar"><button type="button" className="btn btn-sm" disabled={busy} onClick={() => void load()}>{busy ? <Spinner size={12} /> : null}Load more revisions</button></div>}
    </div></details>;
}
