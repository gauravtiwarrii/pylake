"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Download, Sparkles, SquareTerminal, Trash2, X } from "lucide-react";
import { api, downloadFile } from "@/lib/api";
import { formatBytes, formatDateTime, plural } from "@/lib/format";
import { AutopilotLink } from "@/components/autopilot/AutopilotLink";
import { TrustPassport } from "@/components/trust/TrustPassport";
import { DataGrid, DensityToggle, useDensity } from "@/components/ui/data-grid";
import { EmptyState, ErrorState, Notice, SkeletonRows, StatusBadge } from "@/components/ui/feedback";
import { Tabs } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { ColumnTable } from "./column-table";
import type { Dataset, DatasetPreview, DatasetSchema, Profile } from "./types";

export type DetailTab = "preview" | "columns" | "quality" | "details";

export function DatasetDetail({ workspaceId, dataset, canManage, tab, onTab, onDelete, onClose }: {
  workspaceId: string; dataset: Dataset; canManage: boolean; tab: DetailTab; onTab: (tab: DetailTab) => void; onDelete: () => void; onClose: () => void;
}) {
  const [preview, setPreview] = useState<DatasetPreview | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [schema, setSchema] = useState<DatasetSchema | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileState, setProfileState] = useState<"idle" | "loading" | "done" | "missing">("idle");
  const [attempt, retry] = useState(0);
  const [density, setDensity] = useDensity();
  const base = `/api/v1/workspaces/${workspaceId}`;
  const path = `${base}/datasets/${dataset.id}`;
  const ready = dataset.ingestion_status === "COMPLETED";

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void api<DatasetSchema>(`${path}/schema`, { signal }).then((result) => { if (!signal.aborted && result.data) setSchema(result.data); });
    if (ready) void api<DatasetPreview>(`${path}/preview?limit=100`, { signal }).then((result) => {
      if (signal.aborted) return;
      setPreview(result.data ?? null);
      setPreviewError(result.error ?? "");
    });
    return () => controller.abort();
  }, [path, ready, attempt]);

  useEffect(() => {
    if (tab !== "columns" || !ready) return;
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      setProfileState("loading");
      const assets = await api<{ items: { id: string; dataset_id?: string | null }[] }>(`${base}/catalog?page_size=1&asset_type=DATASET&dataset_id=${dataset.id}`, { signal });
      const asset = assets.data?.items.find((item) => item.dataset_id === dataset.id);
      const result = asset ? await api<Profile>(`${base}/catalog/${asset.id}/profile`, { signal }) : undefined;
      if (signal.aborted) return;
      setProfile(result?.data ?? null);
      setProfileState(result?.data ? "done" : "missing");
    })();
    return () => controller.abort();
  }, [tab, ready, base, dataset.id]);

  const download = () => void downloadFile(`${path}/download`, dataset.original_filename).catch(() => toast("The original file could not be downloaded.", "danger"));

  return <>
    <div className="detail-head">
      <div><h2 className="detail-title">{dataset.original_filename}{ready ? null : <StatusBadge status={dataset.ingestion_status} />}</h2>
        <div className="facts"><span>{dataset.row_count === null || dataset.row_count === undefined ? "Rows unknown" : plural(dataset.row_count, "row")}</span><span>{dataset.column_count ? plural(dataset.column_count, "column") : "Columns unknown"}</span><span>{formatBytes(dataset.file_size_bytes)}</span><span>{dataset.file_format.toUpperCase()}</span></div></div>
      <div className="page-actions">
        <button type="button" className="btn" onClick={download}><Download size={14} aria-hidden />Download original</button>
        {canManage && <button type="button" className="btn btn-icon btn-danger" aria-label="Delete dataset" title="Delete dataset" onClick={onDelete}><Trash2 size={15} aria-hidden /></button>}
        <button type="button" className="btn btn-icon btn-ghost" aria-label="Close dataset" title="Back to all datasets" onClick={onClose}><X size={16} aria-hidden /></button>
      </div>
    </div>
    {dataset.ingestion_error && <Notice tone="danger"><strong>This file could not be read.</strong> {dataset.ingestion_error}. Fix the file and upload it again.</Notice>}
    <div className="card">
      <Tabs id="dataset" label="Dataset sections" value={tab} onChange={onTab} tabs={[
        { value: "preview", label: "Preview" }, { value: "columns", label: "Columns", count: schema?.columns?.length || undefined }, { value: "quality", label: "Quality" }, { value: "details", label: "Details" },
      ]} />
      <div role="tabpanel" id="dataset-panel" aria-labelledby={`dataset-${tab}`}>
        {tab === "preview" && (!ready ? <EmptyState headingLevel={3} title="No preview yet">{dataset.ingestion_status === "FAILED" ? "The file was stored but could not be parsed." : "The preview appears when ingestion finishes."}</EmptyState>
          : previewError ? <ErrorState message={previewError} onRetry={() => { setPreviewError(""); retry((value) => value + 1); }} />
          : !preview ? <SkeletonRows rows={8} label="Loading preview" />
          : !preview.columns?.length ? <EmptyState headingLevel={3} title="Nothing to preview">This dataset has no readable columns.</EmptyState>
          : <><div className="toolbar" style={{ justifyContent: "space-between", padding: "8px 14px" }}><span className="section-note">First {plural(preview.returned_rows, "row")} of {preview.row_count.toLocaleString()}</span><DensityToggle density={density} onChange={setDensity} /></div>
            <DataGrid label={`Preview of ${dataset.original_filename}`} density={density} maxHeight="calc(100dvh - 330px)" columns={preview.columns} rows={preview.rows.map((row) => preview.columns.map((column) => row[column.name]))} /></>)}
        {tab === "columns" && (schema?.columns?.length ? <>
          {profileState === "loading" && <p className="card-pad muted" role="status">Measuring columns…</p>}
          {profileState === "missing" && <p className="card-pad muted">Statistics are not available for this dataset yet. The schema is below.</p>}
          {profile?.sample_rows !== undefined && <p className="card-pad section-note">Measured on {plural(profile.sample_rows, "row")}.</p>}
          <ColumnTable columns={schema.columns} profile={profile} /></> : <EmptyState headingLevel={3} title="No schema">The schema is recorded when a file is read successfully.</EmptyState>)}
        {tab === "quality" && <div className="card-pad"><TrustPassport workspaceId={workspaceId} datasetId={dataset.id} canEdit={canManage} /></div>}
        {tab === "details" && <dl className="dl card-pad">
          {[["Name", dataset.name], ["Format", dataset.file_format.toUpperCase()], ["Media type", dataset.mime_type], ["File size", formatBytes(dataset.file_size_bytes)], ["Uploaded", formatDateTime(dataset.created_at)], ["Updated", formatDateTime(dataset.updated_at)], ["Dataset ID", dataset.id]].map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value ?? "–"}</dd></div>)}
        </dl>}
      </div>
    </div>
    <div className="toolbar">
      <Link className="btn btn-ai" href={`/workspaces/${workspaceId}/ai?dataset_id=${dataset.id}`}><Sparkles size={14} aria-hidden />Ask Copilot about this dataset</Link>
      <AutopilotLink workspaceId={workspaceId} label="Plan cleaning" objective="Inspect the selected dataset and propose cleaning rules. Ask me before choosing a missing-value strategy." context={{ dataset_id: dataset.id }} />
      <Link className="btn" href={`/workspaces/${workspaceId}/sql`}><SquareTerminal size={14} aria-hidden />Open SQL Workspace</Link>
    </div>
  </>;
}
