"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, CircleCheck, Trash2, X } from "lucide-react";
import { api } from "@/lib/api";
import { Notice } from "@/components/ui/feedback";
import type { SqlAnalysis, SqlTable } from "@/components/sql/types";
import { stepIcons } from "./pipeline-graph";
import { stepTypes, wouldCycle, type Step } from "./graph-model";
import styles from "./studio.module.css";

export type StepSources = { datasets: { id: string; original_filename: string }[]; tables: { id: string; name: string; current_layer: string }[]; queryable: SqlTable[] };
const about: Record<Step["step_type"], string> = {
  SOURCE_DATASET: "Confirms the file is still available and passes it to the next steps.",
  SQL_QUERY: "Runs a read-only query. The run fails if the query fails.",
  DATA_QUALITY: "Measures a table and can stop the run when it exceeds your limits.",
  TRANSFORM: "Changes a table and writes the result as a new version.",
  MATERIALIZE: "Writes a result into Silver or Gold.",
};

export function StepEditor({ workspaceId, step, steps, sources, readOnly, onChange, onDelete, onClose }: {
  workspaceId: string; step: Step; steps: Step[]; sources: StepSources; readOnly: boolean; onChange: (step: Step) => void; onDelete: () => void; onClose: () => void;
}) {
  const config = step.configuration_json;
  const text = (key: string) => typeof config[key] === "string" || typeof config[key] === "number" ? String(config[key]) : "";
  const [raw, setRaw] = useState<string | null>(null);
  const [rawError, setRawError] = useState("");
  const [check, setCheck] = useState<{ ok: boolean; message: string } | null>(null);
  const Icon = stepIcons[step.step_type];
  function set(change: Record<string, unknown>) {
    const next = { ...config, ...change };
    for (const key of Object.keys(next)) if (next[key] === undefined || next[key] === "") delete next[key];
    setCheck(null);
    onChange({ ...step, configuration_json: next });
  }
  const number = (key: string) => (event: React.ChangeEvent<HTMLInputElement>) => set({ [key]: event.target.value === "" ? undefined : Number(event.target.value) });
  const toOutput = "sql" in config;
  const usesInput = step.step_type === "MATERIALIZE" && toOutput;
  const columns = sources.queryable.find((table) => table.display_name === text("table_name") || table.name === text("table_name"))?.columns.map((column) => column.name) ?? [];
  const chosen = Array.isArray(config.columns) ? config.columns.map(String) : [];
  const tablesFor = step.step_type === "DATA_QUALITY" ? sources.queryable.map((table) => ({ id: table.name, name: table.display_name })) : sources.tables;

  const layer = <label className="field"><span>Write to</span><select className="input" value={text("target_layer") || "GOLD"} onChange={(event) => set({ target_layer: event.target.value })}><option value="SILVER">Silver</option><option value="GOLD">Gold</option></select></label>;
  const table = <label className="field"><span>Table</span><select className="input" value={text("table_name")} onChange={(event) => set({ table_name: event.target.value, columns: undefined })}><option value="">Choose a table</option>
    {tablesFor.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}{text("table_name") && !tablesFor.some((item) => item.name === text("table_name")) && <option value={text("table_name")}>{text("table_name")} (not found)</option>}</select>
    {step.step_type === "DATA_QUALITY" && <span className="field-hint">Only tables with a Silver, Gold or Parquet version can be checked.</span>}</label>;

  async function checkSql() {
    const result = await api<SqlAnalysis>(`/api/v1/workspaces/${workspaceId}/sql/analyze`, { method: "POST", body: JSON.stringify({ sql: text("sql") }) });
    setCheck(result.data?.valid ? { ok: true, message: "This query is valid." } : { ok: false, message: result.data?.error ?? result.error ?? "The query could not be checked." });
  }

  return <section aria-label={`${step.name} settings`}>
    <div className={styles.panelhead}><span className="toolbar" style={{ gap: 8 }}><Icon size={15} aria-hidden />{stepTypes[step.step_type]}</span><button type="button" className="btn btn-icon btn-sm btn-ghost" aria-label="Close step settings" onClick={onClose}><X size={15} aria-hidden /></button></div>
    <fieldset disabled={readOnly} className={styles.form} style={{ border: 0, margin: 0, minWidth: 0 }}>
      <p className="muted" style={{ fontSize: "0.8125rem" }}>{about[step.step_type]}</p>
      <label className="field"><span>Name</span><input className="input" value={step.name} maxLength={200} onChange={(event) => onChange({ ...step, name: event.target.value })} /></label>
      {raw !== null ? <label className="field"><span>Configuration (JSON)</span><textarea className={`input ${styles.code}`} rows={10} spellCheck={false} value={raw} onChange={(event) => {
          setRaw(event.target.value);
          try { const parsed: unknown = JSON.parse(event.target.value); if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(); setRawError(""); onChange({ ...step, configuration_json: parsed as Record<string, unknown> }); }
          catch { setRawError("Enter a valid JSON object. The last valid version is kept."); }
        }} />{rawError && <span className="field-hint" role="alert" style={{ color: "var(--danger)" }}>{rawError}</span>}</label>
      : <>
        {step.step_type === "SOURCE_DATASET" && <label className="field"><span>Dataset</span><select className="input" value={text("dataset_id")} onChange={(event) => set({ dataset_id: event.target.value })}><option value="">Choose a dataset</option>{sources.datasets.map((item) => <option key={item.id} value={item.id}>{item.original_filename}</option>)}{text("dataset_id") && !sources.datasets.some((item) => item.id === text("dataset_id")) && <option value={text("dataset_id")}>Dataset {text("dataset_id").slice(0, 8)}</option>}</select></label>}
        {step.step_type === "MATERIALIZE" && <div className="seg" role="group" aria-label="What to write"><button type="button" aria-pressed={!toOutput} onClick={() => { if (toOutput) onChange({ ...step, configuration_json: { target_layer: text("target_layer") || "GOLD" } }); }}>An existing table</button>
          <button type="button" aria-pressed={toOutput} onClick={() => { if (!toOutput) onChange({ ...step, configuration_json: { sql: "SELECT *\nFROM input_rows", target_layer: text("target_layer") || "SILVER", output_name: "", input_step: step.dependencies_json[0] ?? "" } }); }}>A new table from SQL</button></div>}
        {(step.step_type === "DATA_QUALITY" || step.step_type === "TRANSFORM" || (step.step_type === "MATERIALIZE" && !toOutput)) && table}
        {step.step_type === "TRANSFORM" && <>
          <label className="field"><span>Operation</span><select className="input" value={text("operation")} onChange={(event) => set({ operation: event.target.value, value: undefined, descending: undefined })}><option value="">Choose an operation</option><option value="deduplicate">Remove duplicate rows</option><option value="select">Keep only some columns</option><option value="drop">Remove columns</option><option value="sort">Sort rows</option><option value="fill_null">Fill empty values</option></select></label>
          {text("operation") && (columns.length ? <fieldset className="choices"><legend>Columns{text("operation") === "deduplicate" ? " to compare (optional)" : ""}</legend>{columns.map((name) => <label key={name} className="choice"><input type="checkbox" checked={chosen.includes(name)} onChange={(event) => { const next = event.target.checked ? [...chosen, name] : chosen.filter((item) => item !== name); set({ columns: next.length ? next : undefined }); }} /><code>{name}</code></label>)}</fieldset>
            : <label className="field"><span>Columns</span><input className="input" defaultValue={chosen.join(", ")} onChange={(event) => { const next = event.target.value.split(",").map((name) => name.trim()).filter(Boolean); set({ columns: next.length ? next : undefined }); }} /><span className="field-hint">Separate column names with commas.</span></label>)}
          {text("operation") === "fill_null" && <label className="field"><span>Replace empty values with</span><input className="input" value={text("value")} onChange={(event) => { const value = event.target.value; set({ value: value.trim() && Number.isFinite(Number(value)) ? Number(value) : value }); }} /></label>}
          {text("operation") === "sort" && <label className="check"><input type="checkbox" checked={config.descending === true} onChange={(event) => set({ descending: event.target.checked || undefined })} />Largest or latest first</label>}
        </>}
        {step.step_type === "DATA_QUALITY" && <div className="form-grid"><label className="field"><span>Most empty values allowed</span><input className="input" type="number" min={0} value={text("max_null_rows")} onChange={number("max_null_rows")} placeholder="No limit" /></label><label className="field"><span>Most duplicate rows allowed</span><input className="input" type="number" min={0} value={text("max_duplicate_rows")} onChange={number("max_duplicate_rows")} placeholder="No limit" /></label></div>}
        {(step.step_type === "SQL_QUERY" || usesInput) && <div className="field"><label htmlFor={`sql-${step.step_key}`} className="field-label">Query</label><textarea id={`sql-${step.step_key}`} className={`input ${styles.code}`} spellCheck={false} value={text("sql")} onChange={(event) => { setCheck(null); onChange({ ...step, configuration_json: { ...config, sql: event.target.value } }); }} />
          {usesInput ? <span className="field-hint">Read the input step as <code>input_rows</code>.</span> : <span className="toolbar" style={{ marginTop: 2 }}><button type="button" className="btn btn-sm" disabled={!text("sql").trim()} onClick={() => void checkSql()}>Check query</button><Link className="link" style={{ fontSize: "0.75rem", display: "inline-flex", alignItems: "center", gap: 3 }} href={`/workspaces/${workspaceId}/sql?sql=${encodeURIComponent(text("sql"))}`}>Open in SQL Workspace<ArrowUpRight size={12} aria-hidden /></Link></span>}</div>}
        {check && (check.ok ? <p className="toolbar" role="status" style={{ gap: 6, color: "var(--success)", fontSize: "0.8125rem" }}><CircleCheck size={14} aria-hidden />{check.message}</p> : <Notice tone="danger" live>{check.message}</Notice>)}
        {usesInput && <><label className="field"><span>Input step</span><select className="input" value={text("input_step")} onChange={(event) => { const key = event.target.value; onChange({ ...step, configuration_json: { ...config, input_step: key }, dependencies_json: key && !step.dependencies_json.includes(key) ? [...step.dependencies_json, key] : step.dependencies_json }); }}><option value="">Choose a step</option>{steps.filter((item) => item.step_key !== step.step_key && !wouldCycle(steps, item.step_key, step.step_key)).map((item) => <option key={item.step_key} value={item.step_key}>{item.name}</option>)}</select></label>
          <label className="field"><span>New table name</span><input className="input" value={text("output_name")} maxLength={100} onChange={(event) => onChange({ ...step, configuration_json: { ...config, output_name: event.target.value } })} placeholder="clean_orders" /><span className="field-hint">Start with a letter, then letters, numbers and underscores.</span></label></>}
        {(step.step_type === "TRANSFORM" || step.step_type === "MATERIALIZE") && layer}
      </>}
      {steps.length > 1 && <fieldset className="choices"><legend>Runs after</legend>{steps.filter((item) => item.step_key !== step.step_key).map((item) => {
        const joined = step.dependencies_json.includes(item.step_key), blocked = !joined && wouldCycle(steps, item.step_key, step.step_key);
        return <label key={item.step_key} className="choice" title={blocked ? "This would create a loop" : undefined} style={blocked ? { opacity: 0.55 } : undefined}><input type="checkbox" disabled={blocked} checked={joined} onChange={(event) => onChange({ ...step, dependencies_json: event.target.checked ? [...step.dependencies_json, item.step_key] : step.dependencies_json.filter((key) => key !== item.step_key) })} />{item.name}</label>;
      })}</fieldset>}
      <div className="toolbar" style={{ justifyContent: "space-between" }}>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setRaw(raw === null ? JSON.stringify(config, null, 2) : null); setRawError(""); }}>{raw === null ? "Edit as JSON" : "Use the form"}</button>
        <button type="button" className="btn btn-sm btn-danger" onClick={onDelete}><Trash2 size={13} aria-hidden />Remove step</button>
      </div>
    </fieldset>
  </section>;
}
