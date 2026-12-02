import { useEffect, useState } from "react";
import Link from "next/link";
import { PipelineGraph } from "@/components/pipelines/pipeline-graph";
import { stepTypes, type Step, type StepInput } from "@/components/pipelines/graph-model";
import { api } from "@/lib/api";
import type { AutopilotPlan, PlanStep } from "./types";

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
    void api<{ steps: Step[] }>(`${base}/${pipeline}`, { signal: controller.signal }).then(({data}) => {
      if (data && !controller.signal.aborted) setNames(Object.fromEntries(data.steps.map(s => [s.id, s.step_key])));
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
  const current = nodes.find(n => n.step_key === selected);
  return <section aria-label="Pipeline workflow" className="space-y-3">
    {nodes.length > 0 && <>
      <PipelineGraph steps={nodes} selected={selected} onSelect={setSelected} storageKey={`workflow-${step.id}`}
        statuses={Object.fromEntries((telemetry?.steps ?? []).map(s => [names[s.pipeline_step_id], s.status]))} />
      <details><summary>Nodes and dependencies</summary><ul className="space-y-1 text-sm">{nodes.map(n =>
        <li key={n.id}><button onClick={() => setSelected(n.id)}>{n.name}</button> · {n.dependencies_json.join(", ") || "Source"}</li>
      )}</ul></details>
      {current && <div><strong>{current.name}</strong><pre className="overflow-auto text-xs">{JSON.stringify(current.configuration_json, null, 2)}</pre></div>}
    </>}
    {error && <p role="alert">{error}</p>}
    {telemetry && <div><h3 aria-live="polite">Worker run · {telemetry.run.status}</h3>
      <ul className="space-y-1 text-sm">{telemetry.steps.map(s => <li key={s.id}>
        {names[s.pipeline_step_id] ?? "Pipeline node"} · {s.status}
        {s.duration_ms != null && ` · ${s.duration_ms} ms`}{s.rows_processed != null && ` · ${s.rows_processed} ${s.rows_processed === 1 ? "row" : "rows"}`}
        {s.error_message && <p>{s.error_message}</p>}
        {s.output_metadata_json.dataset_id && <Link className="ml-2 underline" href={`/workspaces/${workspaceId}/data?dataset_id=${s.output_metadata_json.dataset_id}`}>View dataset</Link>}
      </li>)}</ul></div>}
    {pipeline && <Link className="text-sm text-[var(--accent)]" href={`/workspaces/${workspaceId}/pipelines?pipeline=${pipeline}`}>Open pipeline monitoring</Link>}
  </section>;
}

export function RevisionEditor({ plan, saved }: { plan: AutopilotPlan; saved: (plan: AutopilotPlan) => void }) {
  const [goal, setGoal] = useState(plan.goal);
  const [assumptions, setAssumptions] = useState((plan.assumptions ?? []).join("\n"));
  const [steps, setSteps] = useState(() => JSON.stringify(plan.steps.map(s => ({
    action_key: s.action_key, title: s.title, rationale: s.rationale, evidence: s.evidence_json, arguments: s.arguments_json,
  })), null, 2));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    let parsed;
    try { parsed = JSON.parse(steps); } catch { setError("Enter valid JSON for the operations."); return; }
    setBusy(true);
    const result = await api<AutopilotPlan>(`/api/v1/workspaces/${plan.workspace_id}/ai/autopilot/plans/${plan.id}`, {
      method: "PATCH", body: JSON.stringify({ goal, steps: parsed, assumptions: assumptions.split("\n").map(a => a.trim()).filter(Boolean), revision: plan.revision ?? 1 }),
    });
    setBusy(false);
    setError(result.error ?? "");
    if (result.data) saved(result.data);
  }
  return <details><summary>Edit revision {plan.revision ?? 1}</summary><div className="mt-2 space-y-2">
    <label className="block">Objective<input className="block w-full" value={goal} maxLength={4000} onChange={e => setGoal(e.target.value)} /></label>
    <label className="block">Assumptions, one per line<textarea className="block w-full" value={assumptions} onChange={e => setAssumptions(e.target.value)} /></label>
    <label className="block">Operations<textarea className="block w-full font-mono text-xs" rows={8} value={steps} onChange={e => setSteps(e.target.value)} /></label>
    <button type="button" disabled={busy} onClick={() => void save()}>Save draft and require fresh approval</button>
    {error && <p role="alert">{error}</p>}
  </div></details>;
}


export function RevisionHistory({ plan }: { plan: AutopilotPlan }) {
  const [history, setHistory] = useState<AutopilotPlan[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true);
    const result = await api<AutopilotPlan[]>(`/api/v1/workspaces/${plan.workspace_id}/ai/autopilot/plans/${plan.id}/revisions?offset=${history.length}`);
    if (result.data) setHistory(prev => [...prev, ...result.data!]);
    setError(result.error ?? "");
    setBusy(false);
  }
  return <details onToggle={e => { if (e.currentTarget.open && !history.length && !busy) void load(); }}>
    <summary>Revision history</summary>
    {error && <p role="alert">{error}</p>}
    {history.map(revision => <details key={revision.revision} className="ml-3 mt-2">
      <summary>Revision {revision.revision} · {revision.status}</summary>
      <p className="text-sm">{revision.goal}</p>
      {revision.approved_at && <p className="text-xs">Approved {new Date(revision.approved_at).toLocaleString()}</p>}
      <pre className="overflow-x-auto text-xs">{JSON.stringify(revision.steps.map(s => ({ action: s.action_key, arguments: s.arguments_json })), null, 2)}</pre>
    </details>)}
    {history.length < (plan.revision ?? 1) && <button disabled={busy} onClick={() => void load()}>Load revisions</button>}
  </details>;
}
