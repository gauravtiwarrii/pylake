"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAIPageContext } from "@/components/ai-page-context";
import { OverallTrustScore } from "./OverallTrustScore";
import { TrustMethod, TrustMetricCard } from "./TrustMetricCard";
import { TrustRuleEditor } from "./TrustRuleEditor";
import { RotateCw, Sparkles } from "lucide-react";
import { EmptyState, Notice, SkeletonRows, Spinner } from "@/components/ui/feedback";
import { Sparkline } from "@/components/ui/sparkline";
import { formatDateTime, plural } from "@/lib/format";
import type { TrustRule, TrustSnapshot } from "./types";

type Asset = { id: string; dataset_id?: string | null; lakehouse_table_id?: string | null; name: string };
const triggers: Record<string, string> = {
  MANUAL: "Measured on request.", INGESTION: "Measured when the file arrived.", LAKEHOUSE_VERSION: "Measured when a new version was saved.",
  DATA_QUALITY: "Measured by a pipeline.", AUTOPILOT: "Measured by an Autopilot plan.",
};
type HistoryResponse = { items: TrustSnapshot[] };
type Explain = { ai_estimate: true; summary: string; recommendations: string[] };
export function TrustPassport({ workspaceId, assetId: initialAssetId, datasetId, tableId, canEdit = false, onComputed }: { workspaceId: string; assetId?: string; datasetId?: string; tableId?: string; canEdit?: boolean; onComputed?: () => void }) {
  const [assetId, setAssetId] = useState(initialAssetId ?? ""); const [snapshot, setSnapshot] = useState<TrustSnapshot | null>(null); const [history, setHistory] = useState<TrustSnapshot[]>([]); const [rules, setRules] = useState<TrustRule[]>([]); const [freshness, setFreshness] = useState<number | null>(null); const [aiEnabled, setAiEnabled] = useState(false); const [explanation, setExplanation] = useState<Explain | null>(null); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  useAIPageContext({ page_type: datasetId ? "dataset" : "quality", dataset_id: datasetId, table_id: tableId, catalog_asset_id: assetId || undefined });
  const load = useCallback(async (id = assetId) => {
    if (!id) return;
    setLoading(true); setError("");
    const [latest, past, ruleRows, ai] = await Promise.all([
      api<TrustSnapshot & { snapshot?: null }>(`/api/v1/workspaces/${workspaceId}/trust/${id}`),
      api<HistoryResponse>(`/api/v1/workspaces/${workspaceId}/trust/${id}/history?limit=30`),
      api<TrustRule[]>(`/api/v1/workspaces/${workspaceId}/catalog/${id}/quality-rules`),
      api<{ configured?: boolean }>(`/api/v1/workspaces/${workspaceId}/ai/status`),
    ]);
    if (latest.error) setError(latest.error); else setSnapshot(latest.data?.snapshot === null ? null : latest.data ?? null);
    if (past.data) setHistory(past.data.items); if (ruleRows.data) setRules(ruleRows.data); setAiEnabled(Boolean(ai.data?.configured)); setLoading(false);
  }, [assetId, workspaceId]);
  useEffect(() => {
    let active = true;
    if (initialAssetId) return;
    if (!datasetId && !tableId) return;
    const query = new URLSearchParams(datasetId ? { dataset_id: datasetId, asset_type: "DATASET" } : { lakehouse_table_id: tableId!, asset_type: "TABLE" });
    api<{ items: Asset[] }>(`/api/v1/workspaces/${workspaceId}/catalog?page_size=1&${query}`).then(result => {
      if (!active) return;
      const match = result.data?.items.find(a => datasetId ? a.dataset_id === datasetId : a.lakehouse_table_id === tableId);
      if (match) setAssetId(match.id); else { setError(result.error || "This asset has not been registered in the catalog yet."); setLoading(false); }
    });
    return () => { active = false; };
  }, [initialAssetId, datasetId, tableId, workspaceId]);
  useEffect(() => { if (assetId) { void Promise.resolve().then(() => load(assetId)); } }, [assetId, load]);
  async function mutate(path: string, method: string, body?: unknown) {
    setBusy(true); const result = await api(path, { method, body: body === undefined ? undefined : JSON.stringify(body) }); setBusy(false);
    if (result.error) { setError(result.error); return false; } await load(); return true;
  }
  async function recompute() { setBusy(true); const result = await api<TrustSnapshot>(`/api/v1/workspaces/${workspaceId}/trust/${assetId}/compute`, { method: "POST" }); setBusy(false); if (result.error) setError(result.error); else { setSnapshot(result.data ?? null); await load(); onComputed?.(); } }
  async function explain() { setBusy(true); const result = await api<Explain>(`/api/v1/workspaces/${workspaceId}/trust/${assetId}/explain`, { method: "POST", body: "{}" }); setBusy(false); if (result.error) setError(result.error); else setExplanation(result.data ?? null); }
  const points = history.filter(item => item.overall_score != null).slice().reverse();
  const target = snapshot?.metrics.freshness?.value;
  const savedTarget = typeof target === "object" && target !== null && "target_hours" in target ? Number((target as { target_hours: number }).target_hours) : freshness;
  const metrics = Object.entries(snapshot?.metrics ?? {}).filter(([key]) => key !== "_metadata");
  return <section className="detail" aria-label="Trust Passport">
    {error && <Notice tone="danger">{error}</Notice>}
    {loading ? <div className="card"><SkeletonRows label="Loading Trust Passport" /></div> : !snapshot ? <div className="card"><EmptyState headingLevel={3} title="Not measured yet"
      action={canEdit && <button type="button" className="btn btn-primary" disabled={busy || !assetId} onClick={() => void recompute()}>{busy && <Spinner />}Compute first score</button>}>
      A trust score samples this asset and checks completeness, uniqueness, validity and freshness.</EmptyState></div> : <>
      <div className="card card-pad" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 20 }}>
        <OverallTrustScore score={snapshot.overall_score} />
        <div style={{ flex: "1 1 240px", minWidth: 0 }}><h2 className="section-title">Trust Passport</h2>
          <p className="muted" style={{ marginTop: 4 }}>Computed {formatDateTime(snapshot.computed_at)} from {plural(snapshot.sample_rows, "row")}{snapshot.total_rows != null && snapshot.sampled ? ` sampled out of ${snapshot.total_rows.toLocaleString()}` : ""}.</p>
          <p className="muted" style={{ marginTop: 2 }}>{snapshot.last_successful_validation ? `Last passed validation ${formatDateTime(snapshot.last_successful_validation)}` : "No validation has passed yet"}. {triggers[snapshot.trigger] ?? ""}</p></div>
        <div className="toolbar"><button type="button" className="btn btn-ai" disabled={!aiEnabled || busy} title={!aiEnabled ? "AI is not configured for this workspace" : undefined} onClick={() => void explain()}><Sparkles size={14} aria-hidden />Explain with AI</button>
          {canEdit && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void recompute()}>{busy ? <Spinner /> : <RotateCw size={14} aria-hidden />}{busy ? "Working…" : "Recompute"}</button>}</div>
      </div>
      {explanation && <Notice tone="ai"><strong>AI estimate</strong><p style={{ marginTop: 4 }}>{explanation.summary}</p>{explanation.recommendations.length > 0 && <ul style={{ marginTop: 6, listStyle: "disc", paddingLeft: 18 }}>{explanation.recommendations.map((item, index) => <li key={index}>{item}</li>)}</ul>}</Notice>}
      <section className="card" aria-labelledby="trust-dimensions"><div className="card-head"><h3 id="trust-dimensions">What was measured</h3><span className="toolbar section-note">{points.length > 1 ? <><Sparkline values={points.map(point => point.overall_score ?? 0)} label={`Score across ${points.length} snapshots, latest ${points[points.length - 1].overall_score?.toFixed(0)}`} />{points.length} snapshots</> : "One snapshot so far"}</span></div>
        <div className="list">{metrics.map(([name, metric]) => <TrustMetricCard key={name} name={name} metric={metric} />)}</div><TrustMethod metrics={metrics} /></section>
      <TrustRuleEditor rules={rules} results={snapshot.rule_results} canEdit={canEdit} freshness={savedTarget} onSave={(rule, id) => mutate(`/api/v1/workspaces/${workspaceId}/catalog/${assetId}/quality-rules${id ? `/${id}` : ""}`, id ? "PATCH" : "POST", rule).then(() => undefined)} onToggle={rule => mutate(`/api/v1/workspaces/${workspaceId}/catalog/${assetId}/quality-rules/${rule.id}`, "PATCH", { enabled: !rule.enabled }).then(() => undefined)} onDelete={rule => mutate(`/api/v1/workspaces/${workspaceId}/catalog/${assetId}/quality-rules/${rule.id}`, "DELETE").then(() => undefined)} onFreshness={hours => mutate(`/api/v1/workspaces/${workspaceId}/catalog/${assetId}/freshness`, "PATCH", { freshness_target_hours: hours }).then(() => setFreshness(hours))} />
      {snapshot.limitations.length > 0 && <section className="card" aria-labelledby="trust-limits"><div className="card-head"><h3 id="trust-limits">Limitations</h3></div><ul className="card-pad muted" style={{ display: "grid", gap: 4, fontSize: "0.8125rem" }}>{snapshot.limitations.map((item, index) => <li key={index}>{item}</li>)}</ul></section>}
    </>}
  </section>;
}
