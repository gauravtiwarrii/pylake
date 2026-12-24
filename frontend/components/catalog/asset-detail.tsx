"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, GitCompareArrows, Pencil } from "lucide-react";
import { api } from "@/lib/api";
import { formatDateTime, plural, timeAgo } from "@/lib/format";
import { ColumnTable } from "@/components/data/column-table";
import type { Profile } from "@/components/data/types";
import { StudioDialog } from "@/components/studio-dialog";
import { TrustBadge } from "@/components/trust/TrustBadge";
import { Badge, EmptyState, ErrorState, Notice, SkeletonRows } from "@/components/ui/feedback";
import { LayerGlyph } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { LineageGraph, type Lineage } from "@/components/workspace/lineage";

export type Asset = {
  id: string; asset_type: "DATASET" | "TABLE"; name: string; description: string | null; owner_id: string | null; tags_json: string[]; format: string | null;
  layer: string | null; dataset_id?: string | null; lakehouse_table_id?: string | null; created_at: string; updated_at: string;
};
type Column = { name: string; data_type: string | null; description: string | null; business_name: string | null; glossary_term: string | null };
type Schema = { columns: Column[]; history: { id: string; version_id: string | null; schema: { columns?: { name: string; type?: string }[] }; created_at: string }[] };
export type AssetTab = "columns" | "lineage" | "history";

/** What changed between one recorded schema and the one before it. */
function schemaChange(entry: Schema["history"][number], before?: Schema["history"][number]) {
  const now = new Map((entry.schema.columns ?? []).map((column) => [column.name, column.type]));
  if (!before) return `First recorded with ${plural(now.size, "column")}`;
  const then = new Map((before.schema.columns ?? []).map((column) => [column.name, column.type]));
  const added = [...now.keys()].filter((name) => !then.has(name)), removed = [...then.keys()].filter((name) => !now.has(name));
  const changed = [...now].filter(([name, type]) => then.has(name) && then.get(name) !== type).map(([name]) => name);
  return [added.length && `Added ${added.join(", ")}`, removed.length && `Removed ${removed.join(", ")}`, changed.length && `Changed the type of ${changed.join(", ")}`].filter(Boolean).join(". ") || "No column changes";
}

export function AssetDetail({ workspaceId, asset, score, canEdit, tab, onTab, onSaved }: {
  workspaceId: string; asset: Asset; score: number | null | undefined; canEdit: boolean; tab: AssetTab; onTab: (tab: AssetTab) => void; onSaved: (asset: Asset) => void;
}) {
  const [schema, setSchema] = useState<Schema | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [lineage, setLineage] = useState<Lineage | null>(null);
  const [errors, setErrors] = useState<{ schema?: string; profile?: string; lineage?: string }>({});
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState<"asset" | Column | null>(null);
  const path = `/api/v1/workspaces/${workspaceId}/catalog/${asset.id}`;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const fail = (key: "schema" | "profile" | "lineage", error?: string) => setErrors((old) => ({ ...old, [key]: error }));
    void api<Schema>(`${path}/schema`, { signal }).then((result) => { if (signal.aborted) return; setSchema(result.data ?? null); fail("schema", result.error); });
    void api<Profile>(`${path}/profile`, { signal }).then((result) => { if (signal.aborted) return; setProfile(result.data ?? null); fail("profile", result.error); });
    void api<Lineage>(`${path}/lineage?direction=both`, { signal }).then((result) => { if (signal.aborted) return; setLineage(result.data ?? null); fail("lineage", result.error); });
    return () => controller.abort();
  }, [path, attempt]);

  const base = `/workspaces/${workspaceId}`;
  const source = asset.lakehouse_table_id ? { href: `${base}/lakehouse?table=${asset.lakehouse_table_id}`, label: "Open in Lakehouse" } : asset.dataset_id ? { href: `${base}/data?dataset_id=${asset.dataset_id}`, label: "Open in Data Explorer" } : null;
  const retry = () => { setErrors({}); setAttempt((value) => value + 1); };
  return <>
    <div className="detail-head">
      <div><h2 className="detail-title">{asset.name}{asset.layer && <Badge tone={asset.layer.toLowerCase() as "bronze"}><LayerGlyph layer={asset.layer} />{asset.layer[0]}{asset.layer.slice(1).toLowerCase()}</Badge>}<TrustBadge score={score} /></h2>
        <p className="page-desc" style={{ marginTop: 4 }}>{asset.description || "No description yet."}</p>
        <div className="facts"><span>{asset.asset_type === "TABLE" ? "Lakehouse table" : "Source file"}</span><span>{profile?.row_count == null ? "Rows unknown" : plural(profile.row_count, "row")}</span>{asset.format && <span>{asset.format.toUpperCase()}</span>}<span title={formatDateTime(asset.updated_at)}>Updated {timeAgo(asset.updated_at)}</span></div>
        {asset.tags_json.length > 0 && <div className="toolbar" style={{ gap: 6, marginTop: 10 }}>{asset.tags_json.map((tag) => <Badge key={tag}>{tag}</Badge>)}</div>}</div>
      <div className="page-actions">
        {canEdit && <button type="button" className="btn" onClick={() => setEditing("asset")}><Pencil size={14} aria-hidden />Edit details</button>}
        <Link className="btn" href={`${base}/impact?asset_id=${asset.id}`} aria-label={`Simulate change to ${asset.name}`}><GitCompareArrows size={14} aria-hidden />Simulate change</Link>
        {source && <Link className="btn" href={source.href}>{source.label}<ArrowUpRight size={14} aria-hidden /></Link>}
      </div>
    </div>
    <div className="card">
      <Tabs id="asset" label="Asset details" value={tab} onChange={onTab} tabs={[{ value: "columns", label: "Columns", count: schema?.columns.length || undefined }, { value: "lineage", label: "Lineage" }, { value: "history", label: "Schema history", count: schema?.history.length || undefined }]} />
      <div role="tabpanel" id="asset-panel" aria-labelledby={`asset-${tab}`}>
        {tab === "columns" && (errors.schema ? <ErrorState message={errors.schema} onRetry={retry} /> : !schema ? <SkeletonRows rows={6} label="Loading columns" /> : <>
          {errors.profile && <div className="card-pad"><Notice tone="warning">Column statistics could not be measured for this version. The recorded columns are below.</Notice></div>}
          {schema.columns.length ? <ColumnTable profile={profile} onEdit={canEdit ? (name) => setEditing(schema.columns.find((column) => column.name === name) ?? null) : undefined}
            columns={schema.columns.map((column) => ({ name: column.name, type: column.data_type ?? undefined, note: [column.business_name, column.description].filter(Boolean).join(": ") || column.glossary_term }))} />
            : <EmptyState headingLevel={3} title="No columns recorded">Columns are recorded when a file or table version is read successfully.</EmptyState>}</>)}
        {tab === "lineage" && (errors.lineage ? <ErrorState message={errors.lineage} onRetry={retry} /> : !lineage ? <SkeletonRows rows={4} label="Loading lineage" /> : <><LineageGraph lineage={lineage} current={asset.id} href={(node) => `${base}/catalog?asset=${node.id}`} />
          {lineage.truncated && <p className="card-pad section-note">Only part of this lineage is shown.</p>}</>)}
        {tab === "history" && (errors.schema ? <ErrorState message={errors.schema} onRetry={retry} /> : !schema ? <SkeletonRows rows={4} label="Loading history" /> : schema.history.length ? <ol className="list">{schema.history.map((entry, index) => <li key={entry.id} className="row"><span style={{ flex: 1, minWidth: 0 }}>{schemaChange(entry, schema.history[index + 1])}<small className="muted" style={{ display: "block" }}>{formatDateTime(entry.created_at)}</small></span></li>)}</ol>
          : <EmptyState headingLevel={3} title="No schema history">Each change to the columns is recorded here.</EmptyState>)}
      </div>
    </div>
    {editing && <EditDialog key={typeof editing === "string" ? "asset" : editing.name} path={path} asset={asset} column={editing === "asset" ? null : editing} close={() => setEditing(null)} saved={(next) => {
      setEditing(null);
      toast("Catalog details saved");
      if ("id" in next) onSaved(next);
      else setSchema((old) => old && { ...old, columns: old.columns.map((column) => column.name === next.name ? { ...column, ...next } : column) });
    }} />}
  </>;
}

function EditDialog({ path, asset, column, close, saved }: { path: string; asset: Asset; column: Column | null; close: () => void; saved: (next: Asset | Column) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(form: FormData) {
    const text = (key: string) => String(form.get(key) ?? "").trim() || null;
    setBusy(true);
    const result = column
      ? await api<Column>(`${path}/columns/${encodeURIComponent(column.name)}`, { method: "PATCH", body: JSON.stringify({ description: text("description"), business_name: text("business_name"), glossary_term: text("glossary_term") }) })
      : await api<Asset>(path, { method: "PATCH", body: JSON.stringify({ description: text("description"), tags: String(form.get("tags") ?? "").split(",").map((tag) => tag.trim()).filter(Boolean) }) });
    setBusy(false);
    if (result.data) saved(result.data); else setError(result.error ?? "The change was not saved.");
  }
  return <StudioDialog titleId="catalog-edit" onClose={close} busy={busy} width={480}><form onSubmit={(event) => { event.preventDefault(); void save(new FormData(event.currentTarget)); }}>
    <div className="dialog-head"><h2 id="catalog-edit">{column ? <>Describe <code>{column.name}</code></> : `Edit ${asset.name}`}</h2></div>
    <div className="dialog-body">
      {column && <><label className="field"><span>Business name</span><input className="input" name="business_name" defaultValue={column.business_name ?? ""} maxLength={200} placeholder="Order total" /></label></>}
      <label className="field"><span>Description</span><textarea className="input" name="description" rows={4} defaultValue={(column ?? asset).description ?? ""} maxLength={1000} placeholder={column ? "What the value means and how it is measured" : "What this data is and who should use it"} /></label>
      {column ? <label className="field"><span>Glossary term</span><input className="input" name="glossary_term" defaultValue={column.glossary_term ?? ""} maxLength={200} /></label>
        : <label className="field"><span>Tags</span><input className="input" name="tags" defaultValue={asset.tags_json.join(", ")} /><span className="field-hint">Separate tags with commas.</span></label>}
      {error && <Notice tone="danger">{error}</Notice>}
    </div>
    <div className="dialog-foot"><button type="button" className="btn" disabled={busy} onClick={close}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button></div>
  </form></StudioDialog>;
}
