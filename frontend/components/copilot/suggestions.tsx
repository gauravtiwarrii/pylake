"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, ChevronDown, Lightbulb } from "lucide-react";
import { api } from "@/lib/api";
import { RiskBadge } from "@/components/autopilot/RiskBadge";
import type { Recommendation } from "@/components/autopilot/types";
import { Notice } from "@/components/ui/feedback";
import { toast } from "@/components/ui/toast";
import { apiPageType, type Context } from "./types";
import s from "./copilot.module.css";

/** Checks PyLake derives from recorded workspace facts. They do not come from the AI provider. */
export function Suggestions({ workspaceId, context, canEdit }: { workspaceId: string; context: Context; canEdit: boolean }) {
  const base = `/api/v1/workspaces/${workspaceId}/ai/recommendations`;
  const [items, setItems] = useState<Recommendation[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [plan, setPlan] = useState("");
  const { dataset_id, table_id, pipeline_id, catalog_asset_id } = context;
  const page_type = apiPageType(context.page_type);
  const load = useCallback(async (signal: AbortSignal) => {
    const result = await api<Recommendation[]>(base, { method: "POST", signal, body: JSON.stringify({ page_type, dataset_id, table_id, pipeline_id, catalog_asset_id }) });
    if (signal.aborted) return;
    setError(result.error ?? "");
    setItems(Array.isArray(result.data) ? result.data : []);
  }, [base, page_type, dataset_id, table_id, pipeline_id, catalog_asset_id]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void load(controller.signal), 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [load]);

  async function decide(item: Recommendation, decision: "accept" | "dismiss") {
    setBusy(item.id);
    setError("");
    const result = await api<{ plan_id?: string }>(`${base}/${item.id}/${decision}`, { method: "POST" });
    setBusy("");
    if (result.error) { setError(result.error); return; }
    setItems((all) => all.filter((other) => other.id !== item.id));
    if (decision === "accept" && result.data?.plan_id) { setPlan(result.data.plan_id); toast("Draft plan created"); }
  }

  const open = items.filter((item) => item.status === "PROPOSED");
  if (!open.length && !error && !plan) return null;
  return <section aria-label="Suggested checks" className={s.suggestions}>
    <h2>Suggested from your workspace records</h2>
    {error && <Notice tone="warning">Suggestions are unavailable: {error}</Notice>}
    {plan && <Notice tone="success" action={<Link className="btn btn-sm" href={`/workspaces/${workspaceId}/autopilot?plan=${plan}`}>Review plan<ArrowUpRight size={12} aria-hidden /></Link>}>A draft plan is waiting in Autopilot. Nothing has run.</Notice>}
    {open.map((item) => <details key={item.id} className={s.suggestion}>
      <summary><Lightbulb size={15} aria-hidden /><span>{item.title}</span><RiskBadge risk={item.risk_level} /><ChevronDown size={14} aria-hidden /></summary>
      <div>
        <p>{item.description}</p>
        <dl className="dl">{item.evidence.map((entry, index) => <div key={index}><dt>{entry.source.replaceAll("_", " ")}</dt><dd>{entry.detail}</dd></div>)}
          <div><dt>Expected result</dt><dd>{item.expected_impact}</dd></div><div><dt>Confidence</dt><dd>{item.confidence.toLowerCase()}</dd></div></dl>
        <div className="toolbar">
          {canEdit && <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => void decide(item, "accept")}>Draft a plan</button>}
          <button type="button" className="btn btn-sm btn-ghost" disabled={!!busy} onClick={() => void decide(item, "dismiss")}>Dismiss</button>
          <span className="muted">{canEdit ? "A plan still needs your preview and approval." : "Editors can turn this into a plan."}</span>
        </div>
      </div>
    </details>)}
  </section>;
}
