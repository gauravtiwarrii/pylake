"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowUp, GitCompareArrows, RotateCcw, SquareTerminal } from "lucide-react";
import { api } from "@/lib/api";
import { formatBytes, formatDateTime, plural, timeAgo } from "@/lib/format";
import { LineageGraph, type Lineage } from "@/components/workspace/lineage";
import { TrustPassport } from "@/components/trust/TrustPassport";
import { useConfirm } from "@/components/ui/confirm";
import { DataGrid, DensityToggle, useDensity } from "@/components/ui/data-grid";
import { Badge, EmptyState, ErrorState, Notice, SkeletonRows, StatusBadge } from "@/components/ui/feedback";
import { LayerGlyph } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import type { TransformType } from "./transform";
import { TransformForm } from "./transform-form";
import { layerName, type LakeColumn, type LakeTable, type Quality, type Version, type WritableLayer } from "./types";
import { VersionAscent } from "./version-ascent";

export type LakeTab = "overview" | "columns" | "preview" | "versions" | "quality" | "lineage" | "transform";
type Preview = { columns: LakeColumn[]; rows: Record<string, unknown>[]; row_count: number; returned_rows: number };
type Asset = { id: string; asset_type: string; lakehouse_table_id: string | null };

const layerTone = (layer: string) => layer.toLowerCase() as "bronze" | "silver" | "gold";
const LayerBadge = ({ layer }: { layer: Version["layer"] }) => <Badge tone={layerTone(layer)}><LayerGlyph layer={layer} />{layerName[layer]}</Badge>;
const events: Record<string, string> = { TRANSFORM: "Transformed", PROMOTE: "Promoted", QUERY: "Read by a query", PIPELINE_SOURCE: "Read by a pipeline", PIPELINE_OUTPUT: "Written by a pipeline" };

export function TableDetail({ workspaceId, table, canWrite, tab, onTab, onChanged }: {
  workspaceId: string; table: LakeTable; canWrite: boolean; tab: LakeTab; onTab: (tab: LakeTab) => void; onChanged: () => Promise<void>;
}) {
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [error, setError] = useState("");
  const [activeId, setActiveId] = useState("");
  const [quality, setQuality] = useState<Quality | null>(null);
  const [qualityError, setQualityError] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [lineage, setLineage] = useState<Lineage | null>(null);
  const [lineageMessage, setLineageMessage] = useState("");
  const [assetId, setAssetId] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [revision, setRevision] = useState(0);
  const [density, setDensity] = useDensity();
  const { confirm, dialog } = useConfirm();
  const base = `/api/v1/workspaces/${workspaceId}`;
  const path = `${base}/lakehouse/tables/${table.id}`;
  const active = versions?.find((version) => version.id === activeId) ?? null;
  const columns = active?.schema_json?.columns ?? [];
  const partitions = active?.schema_json?.partition_columns ?? [];
  const sourceDataset = versions && ([...versions].reverse().find((version) => version.layer === "BRONZE") ?? versions[0])?.dataset_id;

  const load = useCallback(async (signal: AbortSignal) => {
    const [found, assets] = await Promise.all([
      api<Version[]>(`${path}/versions`, { signal }),
      api<{ items: Asset[] }>(`${base}/catalog?page=1&page_size=100&search=${encodeURIComponent(table.name)}`, { signal }),
    ]);
    if (signal.aborted) return;
    setError(found.error ?? "");
    const next = [...(found.data ?? [])].sort((a, b) => b.version_number - a.version_number);
    setVersions(next);
    setActiveId((next.find((version) => version.status === "COMPLETED") ?? next[0])?.id ?? "");
    const asset = assets.data?.items.find((item) => item.asset_type === "TABLE" && item.lakehouse_table_id === table.id);
    if (!asset) { setLineageMessage(assets.error ?? "This table is not in the catalog yet, so it has no lineage."); return; }
    setAssetId(asset.id);
    const graph = await api<Lineage>(`${base}/catalog/${asset.id}/lineage?direction=both`, { signal });
    if (signal.aborted) return;
    setLineage(graph.data ?? null);
    setLineageMessage(graph.error ?? "");
  }, [base, path, table.id, table.name]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void load(controller.signal), 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [load, revision]);
  useEffect(() => {
    if (!active || active.status !== "COMPLETED") return;
    const controller = new AbortController();
    void api<Quality>(`${path}/quality?version_id=${encodeURIComponent(active.id)}`, { signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      setQuality(result.data ?? null);
      setQualityError(result.error ?? "");
    });
    return () => controller.abort();
  }, [active, path]);
  useEffect(() => {
    if (tab !== "preview" || !sourceDataset) return;
    const controller = new AbortController();
    void api<Preview>(`${base}/datasets/${sourceDataset}/preview?limit=100`, { signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      setPreview(result.data ?? null);
      setPreviewError(result.error ?? "");
    });
    return () => controller.abort();
  }, [tab, sourceDataset, base]);

  const inspect = (version: Version) => { setQuality(null); setQualityError(""); setActiveId(version.id); };

  async function write(endpoint: "promote" | "transform", body: object, done: (version?: number) => string) {
    setBusy(true);
    setActionError("");
    const result = await api<Version>(`${path}/${endpoint}`, { method: "POST", body: JSON.stringify(body) });
    setBusy(false);
    if (result.error) { setActionError(result.error); if (endpoint === "promote") toast(result.error, "danger"); return; }
    toast(done(result.data?.version_number));
    setQuality(null);
    await onChanged();
    setRevision((value) => value + 1);
    onTab("versions");
  }
  async function promote(source: Version, target: WritableLayer) {
    const ok = await confirm({ title: `Promote ${table.name} to ${layerName[target]}?`, confirmLabel: `Promote to ${layerName[target]}`,
      body: `Version ${source.version_number} is copied into ${layerName[target]} as a new version. The original version stays as it is.` });
    if (ok) await write("promote", { target_layer: target, source_version_id: source.id }, (number) => `${table.name} promoted to ${layerName[target]} as version ${number}`);
  }
  async function restore(source: Version, target: WritableLayer) {
    const ok = await confirm({ title: `Restore version ${source.version_number}?`, confirmLabel: "Restore version",
      body: `Its data is copied into ${layerName[target]} as the newest version of ${table.name}. No version is overwritten or removed.` });
    if (ok) await write("promote", { target_layer: target, source_version_id: source.id }, (number) => `Version ${source.version_number} restored as version ${number}`);
  }

  const next: WritableLayer | null = table.current_layer === "BRONZE" ? "SILVER" : table.current_layer === "SILVER" ? "GOLD" : null;
  // The SQL engine reads Parquet versions only, so a table still in its uploaded format cannot be queried.
  const queryable = versions?.some((version) => version.status === "COMPLETED" && version.file_format === "parquet");
  const nulls = quality ? Object.values(quality.null_counts).filter((count) => count > 0).length : 0;

  return <>
    <div className="detail-head">
      <div><h2 className="detail-title">{table.name}<LayerBadge layer={table.current_layer} /></h2>
        <p className="page-desc" style={{ marginTop: 4 }}>{table.description || `Updated ${timeAgo(table.updated_at)}`}</p></div>
      <div className="page-actions">
        {queryable && <Link className="btn" href={`/workspaces/${workspaceId}/sql?table=${encodeURIComponent(table.name)}`}><SquareTerminal size={14} aria-hidden />Query</Link>}
        {assetId && <Link className="btn" href={`/workspaces/${workspaceId}/impact?asset_id=${assetId}`} aria-label={`Simulate change to ${table.name}`}><GitCompareArrows size={14} aria-hidden />Simulate change</Link>}
        {canWrite && next && active?.status === "COMPLETED" && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void promote(active, next)}><ArrowUp size={14} aria-hidden />Promote to {layerName[next]}</button>}
      </div>
    </div>
    <div className="card">
      <Tabs id="lakehouse" label="Table details" value={tab} onChange={onTab} tabs={[
        { value: "overview", label: "Overview" }, { value: "columns", label: "Columns", count: columns.length || undefined }, { value: "preview", label: "Preview" },
        { value: "versions", label: "Versions", count: versions?.length || undefined }, { value: "quality", label: "Quality" }, { value: "lineage", label: "Lineage" },
        ...(canWrite ? [{ value: "transform" as const, label: "Transform" }] : []),
      ]} />
      <div role="tabpanel" id="lakehouse-panel" aria-labelledby={`lakehouse-${tab}`}>
        {error ? <ErrorState message={error} onRetry={() => { setVersions(null); setRevision((value) => value + 1); }} />
          : !versions ? <SkeletonRows rows={6} label="Loading table" />
          : !active ? <EmptyState headingLevel={3} title="No versions yet">Versions appear when data is written to this table.</EmptyState> : <>
          {tab === "overview" && <>
            <VersionAscent versions={versions} active={active.id} onSelect={inspect} />
            <div className="split-2">
              <section className="card-pad"><h3 className="section-title">Version {active.version_number}</h3><dl className="dl">
                {[["Layer", layerName[active.layer]], ["Rows", active.row_count?.toLocaleString() ?? "–"], ["Columns", active.column_count?.toLocaleString() ?? "–"], ["Size", `${formatBytes(active.file_size_bytes)} ${active.file_format.toUpperCase()}`], ["Created", formatDateTime(active.created_at)], ["Partition columns", partitions.length ? partitions.join(", ") : "None"]].map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}
              </dl>{partitions.length > 0 && <p className="field-hint" style={{ marginTop: 8 }}>Recorded as metadata. Files are not split by partition and queries do not skip partitions.</p>}</section>
              <section className="card-pad"><h3 className="section-title">Measured contents</h3>
                {active.status !== "COMPLETED" ? <p className="muted">This version did not complete, so nothing was measured.</p> : qualityError ? <p className="muted">{qualityError}</p> : !quality ? <p className="muted" role="status">Measuring…</p>
                  : <dl className="dl">{[["Duplicate rows", quality.duplicate_rows.toLocaleString()], ["Columns with empty values", nulls.toLocaleString()], ["Fully empty columns", quality.empty_columns.length.toLocaleString()]].map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}</dl>}
              </section>
            </div>
          </>}
          {tab === "columns" && (columns.length ? <div className="table-wrap"><table className="table"><thead><tr><th scope="col" className="num">#</th><th scope="col">Column</th><th scope="col">Type</th><th scope="col">Empty values</th></tr></thead>
            <tbody>{columns.map((column, index) => <tr key={`${column.name}-${index}`}><td className="num">{index + 1}</td><td className="strong"><code className="mono">{column.name}</code></td><td><code className="mono muted">{column.type}</code></td>
              <td>{quality ? (quality.null_counts[column.name] ?? 0) === 0 ? "None" : `${quality.null_counts[column.name].toLocaleString()} of ${quality.row_count.toLocaleString()}` : column.nullable === undefined ? "–" : column.nullable ? "Allowed" : "Not allowed"}</td></tr>)}</tbody></table></div>
            : <EmptyState headingLevel={3} title="No column information">This version was stored without a schema.</EmptyState>)}
          {tab === "preview" && (previewError ? <ErrorState message={previewError} /> : !sourceDataset ? <EmptyState headingLevel={3} title="No source file">This table was not built from an uploaded file.</EmptyState> : !preview ? <SkeletonRows rows={8} label="Loading preview" /> : <>
            <div className="toolbar" style={{ justifyContent: "space-between", padding: "8px 14px" }}><span className="section-note">{plural(preview.returned_rows, "row")} from the original Bronze file.{queryable && <> <Link className="link" href={`/workspaces/${workspaceId}/sql?table=${encodeURIComponent(table.name)}`}>Query the current version</Link></>}</span><DensityToggle density={density} onChange={setDensity} /></div>
            <DataGrid label={`Source preview of ${table.name}`} density={density} maxHeight="calc(100dvh - 330px)" columns={preview.columns} rows={preview.rows.map((row) => preview.columns.map((column) => row[column.name]))} /></>)}
          {tab === "versions" && <><VersionAscent versions={versions} active={active.id} onSelect={inspect} />
            <ol className="list">{versions.map((version, index) => {
              const target: WritableLayer = table.current_layer === "GOLD" ? "GOLD" : "SILVER";
              const canRestore = canWrite && index > 0 && version.status === "COMPLETED" && table.current_layer !== "BRONZE" && (table.current_layer === "GOLD" || version.layer !== "GOLD");
              return <li key={version.id} className="row" data-selected={version.id === active.id || undefined}>
                <span style={{ flex: 1, minWidth: 0 }}><button type="button" className="toolbar" style={{ gap: 8 }} onClick={() => inspect(version)} aria-pressed={version.id === active.id}><strong>Version {version.version_number}</strong><LayerBadge layer={version.layer} />{index === 0 && <Badge tone="info">Newest</Badge>}{version.status !== "COMPLETED" && <StatusBadge status={version.status} />}</button>
                  <small className="muted" style={{ display: "block", marginTop: 3 }}>{timeAgo(version.created_at)} · {version.row_count === null ? "rows unknown" : plural(version.row_count, "row")} · {formatBytes(version.file_size_bytes)}</small></span>
                {canRestore && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void restore(version, target)}><RotateCcw size={13} aria-hidden />Restore</button>}</li>;
            })}</ol></>}
          {tab === "quality" && <div className="card-pad" style={{ display: "grid", gap: 16 }}>
            {quality && <div className="facts"><span>{plural(quality.duplicate_rows, "duplicate row")}</span><span>{plural(nulls, "column")} with empty values</span><span>{quality.empty_columns.length ? `Fully empty: ${quality.empty_columns.join(", ")}` : "No fully empty columns"}</span></div>}
            {qualityError && <Notice tone="warning">{qualityError}</Notice>}
            {assetId ? <TrustPassport workspaceId={workspaceId} assetId={assetId} tableId={table.id} canEdit={canWrite} /> : <p className="muted">{lineageMessage}</p>}</div>}
          {tab === "lineage" && (lineage ? <><LineageGraph lineage={lineage} current={assetId} href={(node) => `/workspaces/${workspaceId}/catalog?asset=${node.id}`} />
            {lineage.truncated && <p className="card-pad section-note">Only part of this lineage is shown.</p>}
            <ol className="list">{[...lineage.edges].sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? "")).slice(0, 30).map((edge) => { const meta = edge.metadata ?? {}; return <li key={edge.id} className="row"><span style={{ flex: 1, minWidth: 0 }}><strong style={{ fontWeight: 500 }}>{meta.transformation_type ? String(meta.transformation_type).replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase()) : events[edge.relation_type] ?? edge.relation_type.toLowerCase().replaceAll("_", " ")}</strong>
              <small className="muted" style={{ display: "block" }}>{edge.created_at ? timeAgo(edge.created_at) : "Time not recorded"}{meta.source_version !== undefined && meta.target_version !== undefined ? ` · version ${String(meta.source_version)} to ${String(meta.target_version)}` : ""}</small></span><StatusBadge status={edge.execution_status} /></li>; })}</ol></>
            : lineageMessage ? <EmptyState headingLevel={3} title="No lineage">{lineageMessage}</EmptyState> : <SkeletonRows rows={4} label="Loading lineage" />)}
          {tab === "transform" && canWrite && <TransformForm key={active.id} versions={versions} activeId={active.id} defaultLayer={table.current_layer === "GOLD" ? "GOLD" : "SILVER"} busy={busy} error={actionError}
            onSubmit={(body: { transformation_type: TransformType; target_layer: WritableLayer }) => void write("transform", body, (number) => `Version ${number} created in ${layerName[body.target_layer]}`)} />}
        </>}
      </div>
    </div>
    {dialog}
  </>;
}
