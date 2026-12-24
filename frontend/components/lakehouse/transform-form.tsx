"use client";

import { useState, type ReactNode } from "react";
import { Play } from "lucide-react";
import { Notice, Spinner } from "@/components/ui/feedback";
import { buildTransform, emptyDraft, transformLabels, type TransformDraft, type TransformType } from "./transform";
import { layerName, type Version, type WritableLayer } from "./types";

const field = (label: string, control: ReactNode, hint?: string) => <label className="field"><span>{label}</span>{control}{hint && <span className="field-hint">{hint}</span>}</label>;
const options = (pairs: [string, string][]) => pairs.map(([value, label]) => <option key={value} value={value}>{label}</option>);

export function TransformForm({ versions, activeId, defaultLayer, busy, error, onSubmit }: {
  versions: Version[]; activeId: string; defaultLayer: WritableLayer; busy: boolean; error: string;
  onSubmit: (body: { source_version_id: string; transformation_type: TransformType; configuration: Record<string, unknown>; target_layer: WritableLayer }) => void;
}) {
  const [draft, setDraft] = useState<TransformDraft>(emptyDraft);
  const [sourceId, setSourceId] = useState(activeId);
  const [layer, setLayer] = useState<WritableLayer>(defaultLayer);
  const [problem, setProblem] = useState("");
  const usable = versions.filter((version) => version.status === "COMPLETED");
  const source = usable.find((version) => version.id === sourceId) ?? usable[0];
  const columns = source?.schema_json?.columns ?? [];
  const set = (change: Partial<TransformDraft>) => { setProblem(""); setDraft((old) => ({ ...old, ...change })); };
  const { operation } = draft;
  const many = ["drop", "select", "sort", "deduplicate"].includes(operation);
  const one = ["rename", "cast", "filter", "fill_null", "calculated"].includes(operation);
  const manyLabel = { drop: "Columns to remove", select: "Columns to keep", sort: "Sort by", deduplicate: "Compare these columns only (optional)" }[operation as "drop"];

  return <form className="card-pad" style={{ display: "grid", gap: 20, maxWidth: 760 }} onSubmit={(event) => {
    event.preventDefault();
    const built = buildTransform(draft, columns);
    if (!source || !built.configuration) { setProblem(built.error ?? "Choose a completed version to start from."); return; }
    onSubmit({ source_version_id: source.id, transformation_type: operation, configuration: built.configuration, target_layer: layer });
  }}>
    <p className="muted">Reads one version and writes the result as a new version. Nothing existing is changed.</p>
    <div className="form-grid">
      {field("Start from", <select className="input" value={source?.id ?? ""} onChange={(event) => setSourceId(event.target.value)}>{usable.map((version) => <option key={version.id} value={version.id}>Version {version.version_number} ({layerName[version.layer]})</option>)}</select>)}
      {field("Transformation", <select className="input" value={operation} onChange={(event) => set({ ...emptyDraft, operation: event.target.value as TransformType })}>{options(Object.entries(transformLabels))}</select>, operation === "normalize_names" ? "Trims names, makes them lowercase and replaces spaces and hyphens with underscores." : undefined)}
      {one && field(operation === "calculated" ? "Source column" : "Column", <select className="input" value={draft.column} onChange={(event) => set({ column: event.target.value })}><option value="">Choose a column</option>{columns.map((column) => <option key={column.name} value={column.name}>{column.name} ({column.type})</option>)}</select>)}
      {operation === "cast" && field("New type", <select className="input" value={draft.castType} onChange={(event) => set({ castType: event.target.value })}>{options([["string", "Text"], ["int", "Whole number"], ["float", "Decimal"], ["boolean", "True or false"], ["date", "Date"], ["datetime", "Date and time"]])}</select>)}
      {operation === "filter" && field("Condition", <select className="input" value={draft.filterOperator} onChange={(event) => set({ filterOperator: event.target.value })}>{options([["eq", "equals"], ["neq", "does not equal"], ["gt", "is greater than"], ["gte", "is at least"], ["lt", "is less than"], ["lte", "is at most"], ["contains", "contains"]])}</select>)}
      {operation === "calculated" && <>{field("Calculation", <select className="input" value={draft.calculatedOperator} onChange={(event) => set({ calculatedOperator: event.target.value })}>{options([["add", "Add"], ["subtract", "Subtract"], ["multiply", "Multiply by"], ["divide", "Divide by"]])}</select>)}
        {field("Number", <input className="input" type="number" step="any" value={draft.operand} onChange={(event) => set({ operand: event.target.value })} />)}</>}
      {(operation === "filter" || operation === "fill_null") && field(operation === "filter" ? "Value" : "Replace empty values with", <input className="input" value={draft.value} onChange={(event) => set({ value: event.target.value })} />)}
      {(operation === "rename" || operation === "calculated") && field("New column name", <input className="input" value={draft.newName} onChange={(event) => set({ newName: event.target.value })} />)}
      {field("Write to", <select className="input" value={layer} onChange={(event) => setLayer(event.target.value as WritableLayer)}><option value="SILVER">Silver</option><option value="GOLD">Gold</option></select>)}
    </div>
    {many && <fieldset className="choices"><legend>{manyLabel}</legend>{columns.map((column) => <label key={column.name} className="choice"><input type="checkbox" checked={draft.columns.includes(column.name)}
      onChange={(event) => set({ columns: event.target.checked ? [...draft.columns, column.name] : draft.columns.filter((name) => name !== column.name) })} /><code>{column.name}</code></label>)}</fieldset>}
    {operation === "sort" && <label className="check"><input type="checkbox" checked={draft.descending} onChange={(event) => set({ descending: event.target.checked })} />Largest or latest first</label>}
    {(problem || error) && <Notice tone="danger">{problem || error}</Notice>}
    <div><button type="submit" className="btn btn-primary" disabled={busy || !source}>{busy ? <Spinner /> : <Play size={14} aria-hidden />}{busy ? "Creating version…" : "Create new version"}</button></div>
  </form>;
}
