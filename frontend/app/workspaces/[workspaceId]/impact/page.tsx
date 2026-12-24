"use client";

import Link from "next/link";
import { use, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ChevronRight, FileText, FlaskConical, GitFork } from "lucide-react";
import { api } from "@/lib/api";
import { useAIPageContext } from "@/components/ai-page-context";
import { DependencyGraph, type ImpactGraph } from "@/components/impact/DependencyGraph";
import { ImpactResults, type SimulationResult } from "@/components/impact/ImpactResults";
import s from "@/components/impact/impact.module.css";
import { EmptyState, Notice, Spinner } from "@/components/ui/feedback";
import { LayerGlyph, PageHeader } from "@/components/ui/page-header";

type Asset = { id: string; name: string; asset_type: string; layer?: string | null };
type AssetSchema = { columns: { name: string; data_type: string | null }[] };
type ChangeType = "rename_column" | "drop_column" | "change_type" | "rename_table" | "drop_table" | "change_transformation" | "remove_pipeline_step";
type Loaded = { id: string; columns: AssetSchema["columns"]; graph: ImpactGraph | null };

const changes: [ChangeType, string][] = [
  ["rename_column", "Rename a column"], ["drop_column", "Drop a column"], ["change_type", "Change a column's type"], ["rename_table", "Rename the table"],
  ["drop_table", "Drop the table"], ["change_transformation", "Change a pipeline step"], ["remove_pipeline_step", "Remove a pipeline step"],
];

export default function ImpactPage({ params, searchParams }: { params: Promise<{ workspaceId: string }>; searchParams: Promise<{ asset_id?: string | string[] }> }) {
  const { workspaceId } = use(params);
  const linked = use(searchParams).asset_id;
  const wanted = (Array.isArray(linked) ? linked[0] : linked) ?? "";
  const base = `/api/v1/workspaces/${workspaceId}`;
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [assetId, setAssetId] = useState(wanted);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [change, setChange] = useState<ChangeType>("rename_column");
  const [column, setColumn] = useState("");
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState("");
  const [stepId, setStepId] = useState("");
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [error, setError] = useState("");
  const results = useRef<HTMLDivElement>(null);
  useAIPageContext({ page_type: "impact", catalog_asset_id: assetId || undefined, active_view: "simulator" });

  const asset = assets?.find((item) => item.id === assetId) ?? null;
  // Tables first, from Bronze up: the earlier a table sits, the more a change can reach.
  const depth = (item: Asset) => item.asset_type !== "TABLE" ? 3 : Math.max(0, ["BRONZE", "SILVER", "GOLD"].indexOf(item.layer ?? ""));
  const start = [...assets ?? []].sort((a, b) => depth(a) - depth(b) || a.name.localeCompare(b.name)).slice(0, 12);
  const current = loaded?.id === assetId ? loaded : null;
  const reading = !!asset && !current;
  const steps = useMemo(() => current?.graph?.nodes.filter((node) => node.type === "pipeline_step") ?? [], [current]);
  const needsColumn = ["rename_column", "drop_column", "change_type"].includes(change);
  const needsName = change === "rename_column" || change === "rename_table";
  const needsStep = change === "change_transformation" || change === "remove_pipeline_step";
  const chosenColumn = current?.columns.some((item) => item.name === column) ? column : current?.columns[0]?.name ?? "";

  useEffect(() => {
    let active = true;
    void api<{ items: Asset[] }>(`${base}/catalog?page=1&page_size=100`).then((response) => {
      if (!active) return;
      const items = response.data?.items ?? [];
      setAssets(items);
      if (response.error) setError(response.error);
      else if (wanted && !items.some((item) => item.id === wanted)) { setError("That catalog asset is not in this workspace."); setAssetId(""); }
    });
    return () => { active = false; };
  }, [base, wanted]);
  const knownId = asset?.id;
  useEffect(() => {
    if (!knownId) return;
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.all([api<AssetSchema>(`${base}/catalog/${knownId}/schema`, { signal }), api<ImpactGraph>(`${base}/impact/graph?asset_id=${knownId}`, { signal })]).then(([schema, graph]) => {
      if (signal.aborted) return;
      setError(schema.error ?? graph.error ?? "");
      setLoaded({ id: knownId, columns: schema.data?.columns ?? [], graph: graph.data ?? null });
    });
    return () => controller.abort();
  }, [base, knownId]);

  const ready = !!asset && !!current && (!needsColumn || !!chosenColumn) && (!needsName || !!newName.trim()) && (change !== "change_type" || !!newType.trim()) && (!needsStep || steps.some((step) => step.id === stepId));
  async function simulate(event: FormEvent) {
    event.preventDefault();
    if (!ready || simulating) return;
    setSimulating(true);
    setError("");
    setResult(null);
    const response = await api<SimulationResult>(`${base}/impact/simulate`, { method: "POST", body: JSON.stringify({ asset_id: assetId, depth: 5, change: {
      type: change, ...(needsColumn ? { column: chosenColumn } : {}), ...(needsName ? { new_name: newName.trim() } : {}), ...(change === "change_type" ? { new_type: newType.trim() } : {}), ...(needsStep ? { step_id: stepId } : {}),
    } }) });
    setSimulating(false);
    if (!response.data) { setError(response.error ?? "The simulation returned no result. Please try again."); return; }
    setResult(response.data);
    requestAnimationFrame(() => results.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  }
  const pick = <T,>(set: (value: T) => void) => (value: T) => { set(value); setResult(null); setError(""); };

  return <main className="page">
    <PageHeader title="Impact Simulator" description="See what a change would break before you make it. Simulations read recorded lineage and SQL, and never change your data." />
    {assets?.length === 0 && !error ? <EmptyState icon={GitFork} title="Nothing to simulate yet" action={<Link className="btn btn-primary" href={`/workspaces/${workspaceId}/data?upload=1`}>Upload a dataset</Link>}>Datasets and tables appear here once they are in the catalog.</EmptyState> : <>
      <form className={s.form} onSubmit={(event) => void simulate(event)}>
        <label className="field"><span>In</span><select className="input" aria-label="Catalog asset" value={asset ? assetId : ""} disabled={!assets} onChange={(event) => pick(setAssetId)(event.target.value)}>
          <option value="">{assets ? "Choose an asset" : "Loading assets"}</option>
          {(["TABLE", "DATASET"] as const).map((type) => { const items = assets?.filter((item) => item.asset_type === type) ?? []; return items.length > 0 && <optgroup key={type} label={type === "TABLE" ? "Lakehouse tables" : "Datasets"}>{items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</optgroup>; })}
          {assets?.filter((item) => !["TABLE", "DATASET"].includes(item.asset_type)).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label className="field"><span>Proposed change</span><select className="input" value={change} onChange={(event) => pick(setChange)(event.target.value as ChangeType)}>{changes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        {needsColumn && <label className="field"><span>Column</span><select className="input" value={chosenColumn} disabled={!current?.columns.length} onChange={(event) => pick(setColumn)(event.target.value)}>
          {!current?.columns.length && <option value="">{reading ? "Loading columns" : asset ? "No columns recorded" : "Choose an asset first"}</option>}
          {current?.columns.map((item) => <option key={item.name} value={item.name}>{item.name}{item.data_type ? ` (${item.data_type})` : ""}</option>)}</select></label>}
        {needsName && <label className="field"><span>{change === "rename_table" ? "New table name" : "New column name"}</span><input className="input" value={newName} maxLength={200} spellCheck={false} onChange={(event) => pick(setNewName)(event.target.value)} /></label>}
        {change === "change_type" && <label className="field"><span>New data type</span><input className="input" value={newType} maxLength={100} placeholder="BIGINT" spellCheck={false} onChange={(event) => pick(setNewType)(event.target.value)} /></label>}
        {needsStep && <label className="field"><span>Pipeline step</span><select className="input" value={stepId} disabled={!steps.length} onChange={(event) => pick(setStepId)(event.target.value)}>
          <option value="">{reading ? "Loading steps" : steps.length ? "Choose a step" : "No steps use this asset"}</option>{steps.map((step) => <option key={step.id} value={step.id}>{step.name}</option>)}</select></label>}
        <button type="submit" className="btn btn-primary" disabled={!ready || simulating}>{simulating ? <Spinner /> : <FlaskConical size={15} aria-hidden />}Simulate</button>
      </form>

      <div style={{ display: "grid", gap: 32, marginTop: 24, gridTemplateColumns: "minmax(0, 1fr)" }}>
        {error && <Notice tone="danger">{error}</Notice>}
        <div ref={results} style={{ scrollMarginTop: 72, display: result ? undefined : "none" }}>{result && <section aria-label="Simulation results"><ImpactResults result={result} workspaceId={workspaceId} stepName={steps.find((step) => step.id === result.change.step_id)?.name} /></section>}</div>
        {!asset && assets && assets.length > 0 && <section aria-labelledby="impact-start" className={s.section}>
          <h2 id="impact-start">Start with a table or file</h2><p className="muted">See what depends on it before you plan a change.</p>
          <ul className={s.start}>{start.map((item) => <li key={item.id}><button type="button" onClick={() => pick(setAssetId)(item.id)}>{item.asset_type === "TABLE" ? <LayerGlyph layer={item.layer} /> : <FileText size={15} aria-hidden />}<span><strong>{item.name}</strong><small>{item.asset_type === "TABLE" ? `${item.layer ? `${item.layer[0]}${item.layer.slice(1).toLowerCase()} t` : "T"}able` : "Source file"}</small></span><ChevronRight size={15} aria-hidden /></button></li>)}</ul>
          {assets.length > start.length && <p className="muted">{assets.length - start.length} more in the list above.</p>}</section>}
        {asset && !result && <section aria-label={`What depends on ${asset.name}`} className={s.section}>
          <h2 style={{ alignItems: "center" }}><LayerGlyph layer={asset.layer} />What depends on {asset.name}</h2>
          {reading ? <span className="skeleton" role="status" aria-label="Loading connections" style={{ height: 260 }} /> : current?.graph && <>
            <DependencyGraph graph={current.graph} workspaceId={workspaceId} />
            {!!current.graph.uncovered?.length && <details className={s.more}><summary>What this graph could not read</summary><ul className={s.limits}>{current.graph.uncovered.map((item) => <li key={item}>{item}</li>)}</ul></details>}</>}
        </section>}
      </div>
    </>}
  </main>;
}
