"use client";

import { Suspense, use, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { useAIPageContext } from "@/components/ai-page-context";
import { DependencyGraph, type ImpactGraph } from "@/components/impact/DependencyGraph";
import { ImpactResults, type SimulationResult } from "@/components/impact/ImpactResults";

type Asset = { id: string; name: string; asset_type: string; layer?: string | null };
type CatalogList = { items: Asset[] };
type AssetSchema = { columns: { name: string; data_type: string | null }[] };
type ChangeType = "rename_column" | "drop_column" | "change_type" | "rename_table" | "drop_table" | "change_transformation" | "remove_pipeline_step";

const CHANGE_OPTIONS: { value: ChangeType; label: string }[] = [
  { value: "rename_column", label: "Rename column" },
  { value: "drop_column", label: "Drop column" },
  { value: "change_type", label: "Change column type" },
  { value: "rename_table", label: "Rename table" },
  { value: "drop_table", label: "Drop table" },
  { value: "change_transformation", label: "Change transformation" },
  { value: "remove_pipeline_step", label: "Remove pipeline step" },
];

function ImpactPageContent({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = use(params);
  const searchParams = useSearchParams();
  const queryAssetId = searchParams.get("asset_id") ?? "";
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetId, setAssetId] = useState(queryAssetId);
  const [columns, setColumns] = useState<AssetSchema["columns"]>([]);
  const [graph, setGraph] = useState<ImpactGraph | null>(null);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [changeType, setChangeType] = useState<ChangeType>("rename_column");
  const [column, setColumn] = useState("");
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState("");
  const [stepId, setStepId] = useState("");
  const [assetsLoading, setAssetsLoading] = useState(true);
  const [contextLoading, setContextLoading] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [error, setError] = useState("");
  useAIPageContext({ page_type: "impact", catalog_asset_id: assetId || undefined, active_view: "simulator" });

  const selectedAsset = useMemo(() => assets.find((asset) => asset.id === assetId) ?? null, [assets, assetId]);
  const pipelineSteps = useMemo(() => graph?.nodes.filter((node) => node.type === "pipeline_step") ?? [], [graph]);
  const needsColumn = changeType === "rename_column" || changeType === "drop_column" || changeType === "change_type";
  const needsName = changeType === "rename_column" || changeType === "rename_table";
  const needsType = changeType === "change_type";
  const needsStep = changeType === "change_transformation" || changeType === "remove_pipeline_step";

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        setAssetsLoading(true);
        const response = await api<CatalogList>(`/api/v1/workspaces/${workspaceId}/catalog?page=1&page_size=100`);
        if (!active) return;
        if (response.error) setError(response.error);
        else {
          const items = response.data?.items ?? [];
          setAssets(items);
          if (queryAssetId && items.some((item) => item.id === queryAssetId)) setAssetId(queryAssetId);
          else if (queryAssetId) setError("The requested catalog asset was not found in this workspace.");
        }
        setAssetsLoading(false);
      })();
    }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [workspaceId, queryAssetId]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (!assetId) {
        setColumns([]);
        setGraph(null);
        setResult(null);
        setContextLoading(false);
        return;
      }
      void (async () => {
        setContextLoading(true);
        setError("");
        setResult(null);
        const [schemaResponse, graphResponse] = await Promise.all([
          api<AssetSchema>(`/api/v1/workspaces/${workspaceId}/catalog/${assetId}/schema`),
          api<ImpactGraph>(`/api/v1/workspaces/${workspaceId}/impact/graph?asset_id=${encodeURIComponent(assetId)}`),
        ]);
        if (!active) return;
        if (schemaResponse.error) setError(schemaResponse.error);
        else {
          const nextColumns = schemaResponse.data?.columns ?? [];
          setColumns(nextColumns);
          setColumn((current) => nextColumns.some((item) => item.name === current) ? current : nextColumns[0]?.name ?? "");
        }
        if (graphResponse.error) setError(graphResponse.error);
        else setGraph(graphResponse.data ?? null);
        setContextLoading(false);
      })();
    }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [workspaceId, assetId]);

  async function simulate(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!assetId) {
      setError("Choose a catalog asset before simulating a change.");
      return;
    }
    const change: { type: ChangeType; column?: string; new_name?: string; new_type?: string; step_id?: string } = { type: changeType };
    if (needsColumn) change.column = column;
    if (needsName) change.new_name = newName.trim();
    if (needsType) change.new_type = newType.trim();
    if (needsStep) change.step_id = stepId;
    setSimulating(true);
    setError("");
    setResult(null);
    const response = await api<SimulationResult>(`/api/v1/workspaces/${workspaceId}/impact/simulate`, {
      method: "POST",
      body: JSON.stringify({ asset_id: assetId, change, depth: 5 }),
    });
    if (response.error) setError(response.error);
    else if (response.data) setResult(response.data);
    else setError("The simulator returned no result. Please try again.");
    setSimulating(false);
  }

  const canSimulate = Boolean(selectedAsset) && !contextLoading && (!needsColumn || Boolean(column)) && (!needsName || Boolean(newName.trim())) && (!needsType || Boolean(newType.trim())) && (!needsStep || Boolean(stepId));

  return (
    <main className="min-h-[calc(100vh-64px)] px-4 py-6 md:px-7 lg:px-8">
      <div className="mx-auto max-w-[1400px]">
        <Link href={`/workspaces/${workspaceId}`} className="text-xs text-[var(--muted)] hover:text-[var(--accent)]">Workspace / Overview</Link>
        <p className="mt-3 text-xs font-medium uppercase tracking-[0.16em] text-[var(--accent)]">Change planning</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">Impact Simulator</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--muted)]">Preview recorded and inferred downstream effects before changing an asset. Simulations and SQL repairs are informational drafts; nothing is applied.</p>

        <form onSubmit={(event) => void simulate(event)} className="mt-6 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-soft)]">
          <div className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-medium">Catalog asset
              <select aria-label="Catalog asset" value={assetId} onChange={(event) => { setAssetId(event.target.value); setError(""); }} disabled={assetsLoading} className="h-10 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 text-sm">
                <option value="">{assetsLoading ? "Loading assets..." : "Choose an asset"}</option>
                {assets.map((asset) => <option key={asset.id} value={asset.id}>{asset.name} ({asset.asset_type})</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium">Proposed change
              <select aria-label="Proposed change" value={changeType} onChange={(event) => { setChangeType(event.target.value as ChangeType); setError(""); }} className="h-10 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 text-sm">
                {CHANGE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            {needsColumn && <label className="grid gap-1.5 text-sm font-medium">Column
              <select aria-label="Column" value={column} onChange={(event) => setColumn(event.target.value)} disabled={contextLoading || columns.length === 0} className="h-10 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 text-sm">
                <option value="">{contextLoading ? "Loading schema..." : columns.length ? "Choose a column" : "No columns available"}</option>
                {columns.map((item) => <option key={item.name} value={item.name}>{item.name}{item.data_type ? ` (${item.data_type})` : ""}</option>)}
              </select>
            </label>}
            {needsName && <label className="grid gap-1.5 text-sm font-medium">{changeType === "rename_table" ? "New table name" : "New column name"}
              <input aria-label={changeType === "rename_table" ? "New table name" : "New column name"} value={newName} onChange={(event) => setNewName(event.target.value)} maxLength={200} className="h-10 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 text-sm" />
            </label>}
            {needsType && <label className="grid gap-1.5 text-sm font-medium">New data type
              <input aria-label="New data type" value={newType} onChange={(event) => setNewType(event.target.value)} maxLength={100} placeholder="e.g. BIGINT" className="h-10 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 text-sm" />
            </label>}
            {needsStep && <label className="grid gap-1.5 text-sm font-medium">Pipeline step
              <select aria-label="Pipeline step" value={stepId} onChange={(event) => setStepId(event.target.value)} disabled={contextLoading || pipelineSteps.length === 0} className="h-10 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 text-sm">
                <option value="">{contextLoading ? "Loading pipeline steps..." : pipelineSteps.length ? "Choose a pipeline step" : "No pipeline steps found for this asset"}</option>
                {pipelineSteps.map((step) => <option key={step.id} value={step.id}>{step.name}</option>)}
              </select>
            </label>}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="submit" disabled={!canSimulate || simulating} className="h-10 rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-foreground)] disabled:cursor-not-allowed disabled:opacity-50">{simulating ? "Simulating..." : "Simulate"}</button>
            {contextLoading && <span role="status" className="text-xs text-[var(--muted)]">Loading schema and dependency graph...</span>}
            {assets.length === 0 && !assetsLoading && <span className="text-xs text-[var(--muted)]">No catalog assets are available in this workspace.</span>}
          </div>
        </form>

        {error && <div role="alert" className="mt-5 rounded-lg border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_8%,var(--surface))] px-4 py-3 text-sm text-[var(--danger)]">{error}</div>}
        {!selectedAsset && !assetsLoading && assets.length > 0 && <div className="mt-6 rounded-xl border border-dashed border-[var(--border-strong)] p-8 text-center text-sm text-[var(--muted)]">Choose an asset to inspect its dependency graph and simulate a change.</div>}

        {selectedAsset && (
          <section className="mt-6 space-y-5" aria-label={`Impact details for ${selectedAsset.name}`}>
            <h2 className="text-lg font-semibold">{selectedAsset.name}{selectedAsset.layer ? <span className="ml-2 text-xs font-normal text-[var(--muted)]">{selectedAsset.layer}</span> : null}</h2>
            {graph && <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"><h3 className="mb-3 text-sm font-semibold">Dependency graph</h3><DependencyGraph graph={graph} />{graph.uncovered && graph.uncovered.length > 0 && <p className="mt-3 text-xs text-[var(--muted)]">Some dependency sources are not covered by available lineage evidence.</p>}</section>}
            {!contextLoading && graph && graph.nodes.length === 0 && <p className="rounded-lg border border-dashed border-[var(--border-strong)] p-5 text-sm text-[var(--muted)]">No dependency graph nodes were found for this asset.</p>}
            {result && <section aria-label="Simulation results"><h2 className="mb-3 text-xl font-semibold">Simulation results</h2><ImpactResults result={result} /></section>}
          </section>
        )}
      </div>
    </main>
  );
}

export default function ImpactPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  return <Suspense fallback={<main role="status" className="p-8 text-sm text-[var(--muted)]">Loading Impact Simulator...</main>}><ImpactPageContent params={params} /></Suspense>;
}
