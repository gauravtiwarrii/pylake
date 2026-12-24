"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, ChevronLeft, ChevronRight, Hammer, Plus, Search, ShieldCheck } from "lucide-react";
import { useAIPageContext } from "@/components/ai-page-context";
import { useAuth } from "@/components/auth-provider";
import { ManualBuilder, type ManualStep } from "@/components/autopilot/manual-builder";
import { planTitle } from "@/components/autopilot/plan-text";
import { PlanView } from "@/components/autopilot/plan-view";
import { ProposedActionCard } from "@/components/autopilot/ProposedActionCard";
import type { AutopilotPlan, Recommendation } from "@/components/autopilot/types";
import s from "@/components/autopilot/autopilot.module.css";
import { Notice, SkeletonRows, Spinner, StatusBadge, statusLook } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { useRole } from "@/components/workspace/use-role";
import { api } from "@/lib/api";
import { timeAgo } from "@/lib/format";

type Dataset = { id: string; name: string; ingestion_status: string };
type PlanningSession = { id: string; title: string; turn: number; plan_id: string | null; messages: { role: string; content: string }[] };
type AIStatus = { configured: boolean; provider: string; model: string };
type PlanListItem = Pick<AutopilotPlan, "id" | "goal" | "status" | "created_at">;
const pageSize = 20;
const statuses = ["DRAFT", "PREVIEWED", "APPROVED", "RUNNING", "SUCCEEDED", "FAILED", "CANCELLED", "REJECTED"];
const ideas = ["Profile this dataset and recommend quality checks.", "Build a Silver and Gold workflow.", "Investigate a failed pipeline."];

export default function AutopilotPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = use(params);
  const { user } = useAuth();
  const { canEdit } = useRole(workspaceId);
  const base = `/api/v1/workspaces/${workspaceId}/ai/autopilot`;
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [datasetId, setDatasetId] = useState("");
  const [ai, setAI] = useState<AIStatus | null>(null);
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState("");
  const [plans, setPlans] = useState<PlanListItem[] | null>(null);
  const [plan, setPlan] = useState<AutopilotPlan | null>(null);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [session, setSession] = useState<PlanningSession | null>(null);
  const [sessions, setSessions] = useState<PlanningSession[]>([]);
  const [goal, setGoal] = useState("");
  const [manual, setManual] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const main = useRef<HTMLDivElement>(null);
  const linked = useRef<{ table_id: string | null; pipeline_id: string | null; catalog_asset_id: string | null }>({ table_id: null, pipeline_id: null, catalog_asset_id: null });
  useAIPageContext({ page_type: "autopilot", active_view: plan?.status.toLowerCase() ?? "planner", dataset_id: datasetId || undefined });

  const request = useRef(0);
  const loadPlans = useCallback(async () => {
    const current = ++request.current;
    const response = await api<PlanListItem[]>(`${base}/plans?q=${encodeURIComponent(search)}&offset=${offset}&limit=${pageSize}${filter ? `&status_filter=${filter}` : ""}`);
    if (current !== request.current) return;
    if (response.error) setError(response.error);
    setPlans(response.data ?? []);
  }, [base, search, offset, filter]);
  useEffect(() => {
    if (!user) return;
    const timer = window.setTimeout(() => void loadPlans(), 250);
    return () => window.clearTimeout(timer);
  }, [user, loadPlans]);

  const show = useCallback((next: AutopilotPlan | null) => {
    setPlan(next);
    window.history.replaceState(null, "", next ? `?plan=${next.id}` : window.location.pathname);
  }, []);
  const openPlan = useCallback(async (id: string) => {
    setError("");
    const response = await api<AutopilotPlan>(`${base}/plans/${encodeURIComponent(id)}`);
    if (response.data) { show(response.data); setSession(null); } else setError(response.error ?? "That plan did not load.");
  }, [base, show]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    void Promise.all([api<{ items: Dataset[] }>(`/api/v1/workspaces/${workspaceId}/datasets?page=1&page_size=100`), api<AIStatus>(`/api/v1/workspaces/${workspaceId}/ai/status`), api<PlanningSession[]>(`${base}/sessions`)]).then(([files, status, past]) => {
      if (!active) return;
      const query = new URLSearchParams(window.location.search);
      linked.current = { table_id: query.get("table_id"), pipeline_id: query.get("pipeline_id"), catalog_asset_id: query.get("catalog_asset_id") };
      setError(files.error ?? status.error ?? "");
      setDatasets(files.data?.items ?? []);
      setDatasetId(files.data?.items.find((item) => item.id === query.get("dataset_id"))?.id ?? "");
      setAI(status.data ?? null);
      setManual(status.data?.configured === false);
      setSessions(past.data ?? []);
      const kept = `pylake:autopilot:${workspaceId}`, objective = query.get("goal") ?? sessionStorage.getItem(kept);
      sessionStorage.removeItem(kept);
      if (objective) setGoal(objective.slice(0, 4000));
      const wanted = query.get("plan");
      if (wanted) void openPlan(wanted).then(() => active && setLoading(false)); else setLoading(false);
    });
    return () => { active = false; };
  }, [user, workspaceId, base, openPlan]);

  useEffect(() => {
    if (!user || !datasetId) return;
    let active = true;
    void api<Recommendation[]>(`/api/v1/workspaces/${workspaceId}/ai/recommendations?page_type=dataset&dataset_id=${datasetId}`).then((response) => { if (active) setRecommendations(response.data ?? []); });
    return () => { active = false; setRecommendations([]); };
  }, [user, datasetId, workspaceId]);

  function startOver() { show(null); setSession(null); setGoal(""); setError(""); requestAnimationFrame(() => input.current?.focus()); }
  async function generate() {
    if (!goal.trim() || busy || !ai?.configured) return;
    setError("");
    setBusy("create");
    let thread = session;
    if (!thread || thread.plan_id) {
      const created = await api<PlanningSession>(`${base}/sessions`, { method: "POST" });
      if (!created.data) { setError(created.error ?? "Planning did not start. Please try again."); setBusy(""); return; }
      thread = created.data;
    }
    const result = await api<PlanningSession>(`${base}/sessions/${thread.id}/messages`, { method: "POST", body: JSON.stringify({ message: goal.trim(), turn: thread.turn, dataset_id: datasetId || null, ...linked.current }) });
    if (result.data) {
      const updated = result.data;
      setGoal("");
      setSessions((items) => [updated, ...items.filter((item) => item.id !== updated.id)]);
      if (updated.plan_id) { await openPlan(updated.plan_id); await loadPlans(); }
      setSession(updated);
    } else { setSession(thread); setError(result.error ?? "No plan came back. Try describing the goal more specifically."); }
    setBusy("");
  }
  async function build(steps: ManualStep[]) {
    setError("");
    setBusy("manual");
    const response = await api<AutopilotPlan>(`${base}/plans`, { method: "POST", body: JSON.stringify({ goal: goal.trim(), steps }) });
    setBusy("");
    if (response.data) { show(response.data); setGoal(""); await loadPlans(); } else setError(response.error ?? "The plan was not created.");
  }
  async function openSession(id: string) {
    const result = await api<PlanningSession>(`${base}/sessions/${id}`);
    if (!result.data) { setError(result.error ?? "That conversation did not load."); return; }
    setGoal("");
    if (result.data.plan_id) await openPlan(result.data.plan_id); else show(null);
    setSession(result.data);
  }
  async function decide(item: Recommendation, decision: "accept" | "dismiss") {
    setBusy(item.id);
    setError("");
    const response = await api<{ plan_id?: string }>(`/api/v1/workspaces/${workspaceId}/ai/recommendations/${item.id}/${decision}`, { method: "POST" });
    setBusy("");
    if (response.error) { setError(response.error); return; }
    setRecommendations((items) => items.filter((other) => other.id !== item.id));
    if (decision === "accept" && response.data?.plan_id) { await openPlan(response.data.plan_id); await loadPlans(); }
  }

  const unfinished = sessions.filter((item) => !item.plan_id);
  const asking = !!session && !session.plan_id;

  return <main className="page">
    <PageHeader title="Autopilot" description="Describe a data task and get a plan of allowed actions. You preview it, approve that exact version, and only then does it run."
      actions={plan && <button type="button" className="btn" onClick={startOver}><Plus size={15} aria-hidden />New plan</button>} />
    <div className="browse">
      <aside className="card browse-list" aria-label="Plans">
        <div className="browse-filter">
          <div className="search"><Search size={14} aria-hidden /><input className="input" aria-label="Search plan history" placeholder="Search plans" value={search} onChange={(event) => { setSearch(event.target.value); setOffset(0); }} /></div>
          <select className="input input-sm" aria-label="Filter plans by status" value={filter} onChange={(event) => { setFilter(event.target.value); setOffset(0); }}><option value="">All statuses</option>{statuses.map((status) => <option key={status} value={status}>{statusLook(status).label}</option>)}</select>
        </div>
        <div className="browse-items">
          {!plans ? <SkeletonRows rows={5} label="Loading plans" /> : plans.length ? <div className="list">{plans.map((item) => <button key={item.id} type="button" className="row" aria-current={plan?.id === item.id ? "true" : undefined} onClick={() => void openPlan(item.id).then(() => { if (matchMedia("(max-width: 900px)").matches) main.current?.scrollIntoView({ block: "start" }); })}>
            <span><strong>{planTitle(item.goal)}</strong><small>{timeAgo(item.created_at)}</small></span><StatusBadge status={item.status} /></button>)}</div>
            : <p className="card-pad muted">{search || filter ? "No plans match." : "Plans you create are kept here."}</p>}
          {unfinished.length > 0 && <div className={s.sessions}><h2>Waiting for your reply</h2>{unfinished.map((item) => <button key={item.id} type="button" aria-current={session?.id === item.id || undefined} disabled={!!busy} onClick={() => void openSession(item.id)}>{item.title}</button>)}</div>}
        </div>
        {(offset > 0 || (plans?.length ?? 0) === pageSize) && <nav aria-label="Plan history pages" className="pager"><button type="button" className="btn btn-sm btn-ghost" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}><ChevronLeft size={13} aria-hidden />Newer</button><button type="button" className="btn btn-sm btn-ghost" disabled={(plans?.length ?? 0) < pageSize} onClick={() => setOffset(offset + pageSize)}>Older<ChevronRight size={13} aria-hidden /></button></nav>}
      </aside>

      <div ref={main} className={s.main}>
        {error && <Notice tone="danger">{error}</Notice>}
        {loading ? <SkeletonRows rows={4} label="Loading Autopilot" /> : plan ? <PlanView key={plan.id} plan={plan} workspaceId={workspaceId} canEdit={canEdit} aiReady={!!ai?.configured} onPlan={setPlan} onListChanged={loadPlans} /> : <>
          {asking && session!.messages.length > 0 && <section aria-label="Planning conversation" className={s.talk}>{session!.messages.map((message, index) => <p key={index} data-role={message.role}><strong>{message.role === "user" ? "You" : "Autopilot"}</strong>{message.content.replace(/^Clarification required\. /, "")}</p>)}</section>}
          <form className={s.composer} onSubmit={(event) => { event.preventDefault(); void generate(); }}>
            <textarea ref={input} data-ring="parent" value={goal} maxLength={4000} rows={3} aria-label="Plan goal" placeholder={asking ? "Reply with the missing detail" : "What should Autopilot prepare?"} onChange={(event) => setGoal(event.target.value)}
              onKeyDown={(event) => { if ((event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); void generate(); } }} />
            <div><label>Dataset<select className="input input-sm" value={datasetId} onChange={(event) => setDatasetId(event.target.value)}><option value="">Not specified</option>{datasets.map((item) => <option key={item.id} value={item.id} disabled={item.ingestion_status !== "COMPLETED"}>{item.name}{item.ingestion_status !== "COMPLETED" ? " (not ready)" : ""}</option>)}</select></label>
              {ai?.configured && <span className="toolbar">{asking && <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={startOver}>Start over</button>}<button type="submit" className="btn btn-primary" disabled={!goal.trim() || !!busy}>{busy === "create" ? <Spinner /> : <ArrowUp size={15} aria-hidden />}{asking ? "Send reply" : "Draft a plan"}</button></span>}</div>
          </form>
          {busy === "create" && <p role="status" className={s.working}><Spinner />Choosing allowed actions and checking them against this workspace</p>}
          {!ai?.configured && <Notice tone="info">No AI provider is connected, so plans are built by hand. Describe the goal above, then add the actions below.</Notice>}
          {ai?.configured && !asking && !goal && <ul className={s.ideas} aria-label="Suggested objectives">{ideas.map((idea) => <li key={idea}><button type="button" onClick={() => { setGoal(idea); input.current?.focus(); }}>{idea}</button></li>)}</ul>}
          {recommendations.length > 0 && <section aria-label="Recommendations" className={s.block}><h2>Suggested for {datasets.find((item) => item.id === datasetId)?.name}</h2>{recommendations.map((item) => <ProposedActionCard key={item.id} recommendation={item} busy={busy === item.id} onAccept={() => void decide(item, "accept")} onDismiss={() => void decide(item, "dismiss")} />)}</section>}
          {ai?.configured && <div className="toolbar"><button type="button" className="btn btn-sm btn-ghost" aria-expanded={manual} onClick={() => setManual(!manual)}><Hammer size={14} aria-hidden />{manual ? "Hide manual builder" : "Build a plan by hand"}</button></div>}
          {manual && <ManualBuilder workspaceId={workspaceId} canCreate={!!goal.trim()} busy={busy === "manual"} onCreate={(steps) => void build(steps)} />}
          <p className={s.promise}><ShieldCheck size={15} aria-hidden />Autopilot can only use a fixed list of actions in this workspace. Editing a plan always needs a new preview and approval.</p>
        </>}
      </div>
    </div>
  </main>;
}
