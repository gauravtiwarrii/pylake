"use client";

import { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { api } from "@/lib/api";
import { Notice, Spinner } from "@/components/ui/feedback";
import { actionLabels, actionTemplate, withResource } from "./plan-text";
import s from "./autopilot.module.css";

export type ManualStep = { action_key: string; title: string; arguments: Record<string, unknown> };
type Named = { id: string; name: string };
type Resources = Record<"dataset_id" | "table_id" | "pipeline_id" | "asset_id", Named[]>;
const resourceLabels: Record<keyof Resources, string> = { dataset_id: "Dataset", table_id: "Lakehouse table", pipeline_id: "Pipeline", asset_id: "Catalog asset" };
const pretty = (value: unknown) => JSON.stringify(value, null, 2);

/** Builds a plan without AI. The server checks every step against the workspace when the plan is created. */
export function ManualBuilder({ workspaceId, canCreate, busy, onCreate }: { workspaceId: string; canCreate: boolean; busy: boolean; onCreate: (steps: ManualStep[]) => void }) {
  const [resources, setResources] = useState<Resources | null>(null);
  const [action, setAction] = useState("profile_dataset");
  const [resource, setResource] = useState("");
  const [json, setJson] = useState(() => pretty(actionTemplate("profile_dataset").values));
  const [steps, setSteps] = useState<ManualStep[]>([]);
  const [error, setError] = useState("");
  const field = actionTemplate(action).resource;
  useEffect(() => {
    let active = true;
    const base = `/api/v1/workspaces/${workspaceId}`;
    void Promise.all([api<{ items: (Named & { ingestion_status: string })[] }>(`${base}/datasets?page=1&page_size=100`), api<Named[]>(`${base}/lakehouse/tables`), api<Named[]>(`${base}/pipelines`), api<{ items: Named[] }>(`${base}/catalog?page=1&page_size=100`)]).then(([datasets, tables, pipelines, assets]) => {
      if (active) setResources({ dataset_id: (datasets.data?.items ?? []).filter((item) => item.ingestion_status === "COMPLETED"), table_id: tables.data ?? [], pipeline_id: pipelines.data ?? [], asset_id: assets.data?.items ?? [] });
    });
    return () => { active = false; };
  }, [workspaceId]);

  function parse(): Record<string, unknown> | null {
    try {
      const value: unknown = JSON.parse(json);
      if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
    } catch { /* The message below covers both cases. */ }
    setError("The settings must be one JSON object, such as { \"limit\": 100 }.");
    return null;
  }
  function choose(next: string) { setAction(next); setResource(""); setJson(pretty(actionTemplate(next).values)); setError(""); }
  function add() {
    const values = parse();
    if (!values) return;
    if (field && !resource && pretty(values).includes("_id\": \"\"")) { setError(`Choose a ${resourceLabels[field].toLowerCase()} for this step.`); return; }
    setSteps([...steps, { action_key: action, title: actionLabels[action], arguments: values }]);
    choose(action);
  }

  return <section className={s.manual} aria-label="Manual plan">
    <div className="form-grid">
      <label className="field"><span>Action</span><select className="input" value={action} onChange={(event) => choose(event.target.value)}>{Object.entries(actionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      {field && <label className="field"><span>{resourceLabels[field]}</span><select className="input" value={resource} disabled={!resources} onChange={(event) => { const id = event.target.value; setResource(id); const values = parse(); if (values) { setJson(pretty(withResource(action, values, id))); setError(""); } }}>
        <option value="">{resources ? resources[field].length ? "Choose one" : "None in this workspace" : "Loading"}</option>{resources?.[field].map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
    </div>
    <label className="field"><span>Settings as JSON</span><textarea className="input mono" rows={7} spellCheck={false} value={json} onChange={(event) => { setJson(event.target.value); setError(""); }} /></label>
    {error && <Notice tone="danger">{error}</Notice>}
    <div className="toolbar"><button type="button" className="btn" onClick={add} disabled={steps.length >= 20}><Plus size={14} aria-hidden />Add step</button><span className="muted">{steps.length} of 20 steps</span></div>
    {steps.length > 0 && <ol className={s.queued}>{steps.map((step, index) => <li key={index}><span className={s.order} aria-hidden>{index + 1}</span><div><strong>{step.title}</strong><code>{JSON.stringify(step.arguments)}</code></div>
      <button type="button" className="btn btn-icon btn-sm btn-ghost" aria-label={`Remove step ${index + 1}`} onClick={() => setSteps(steps.filter((_, at) => at !== index))}><X size={14} aria-hidden /></button></li>)}</ol>}
    <div className="toolbar"><button type="button" className="btn btn-primary" disabled={!steps.length || !canCreate || busy} onClick={() => onCreate(steps)}>{busy && <Spinner size={13} />}Create plan from {steps.length === 1 ? "this step" : "these steps"}</button>
      {steps.length > 0 && !canCreate && <span className="muted">Describe the goal above first.</span>}</div>
  </section>;
}
