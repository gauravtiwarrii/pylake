"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MoreHorizontal, Pencil, Play, Plus, Power, PowerOff, Save, ShieldCheck, Sparkles, Trash2, Undo2, Workflow } from "lucide-react";
import { api } from "@/lib/api";
import { formatDate, formatDuration, plural } from "@/lib/format";
import { useAuth } from "@/components/auth-provider";
import { useAIPageContext } from "@/components/ai-page-context";
import { AutopilotLink } from "@/components/autopilot/AutopilotLink";
import { RepeatedFailuresIndicator } from "@/components/pipelines/FailureDiagnosisPanel";
import { affectedSteps, orderSteps, stepInput, stepProblem, stepTypes, type Step, type StepType } from "@/components/pipelines/graph-model";
import { PipelineGraph, stepIcons } from "@/components/pipelines/pipeline-graph";
import { isLive, RunPanel, type Run, type StepRun } from "@/components/pipelines/run-panel";
import { SchedulePanel } from "@/components/pipelines/schedule-panel";
import { StepEditor, type StepSources } from "@/components/pipelines/step-editor";
import styles from "@/components/pipelines/studio.module.css";
import type { SqlTable } from "@/components/sql/types";
import { StudioDialog } from "@/components/studio-dialog";
import { useConfirm } from "@/components/ui/confirm";
import { EmptyState, ErrorState, Notice, SkeletonRows, Spinner, StatusBadge } from "@/components/ui/feedback";
import { Menu } from "@/components/ui/menu";
import { Splitter, usePaneSize } from "@/components/ui/split";
import { toast } from "@/components/ui/toast";

type Pipeline = { id: string; name: string; description: string | null; status: "DRAFT" | "ACTIVE" | "DISABLED"; created_at: string };
type RepeatedFailures = { repeated: boolean; consecutive_failures: number; classification: string | null };
type Metrics = { total_runs: number; status_distribution: Record<string, number>; average_duration_ms: number };
const first = (value?: string | string[]) => Array.isArray(value) ? value[0] : value;
const same = (a: Step[], b: Step[]) => JSON.stringify(a.map(stepInput)) === JSON.stringify(b.map(stepInput));

export default function PipelinesPage({ params, searchParams }: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ pipeline?: string | string[]; new?: string | string[] }>;
}) {
  const { workspaceId } = use(params);
  const query = use(searchParams);
  const pipelineId = first(query.pipeline);
  const router = useRouter();
  const { user } = useAuth();
  const base = `/api/v1/workspaces/${workspaceId}/pipelines`;
  const here = `/workspaces/${workspaceId}/pipelines`;
  const details = useRef<HTMLElement>(null);
  const [pipelines, setPipelines] = useState<Pipeline[] | null>(null);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [role, setRole] = useState("");
  const [sources, setSources] = useState<StepSources>({ datasets: [], tables: [], queryable: [] });
  const [listError, setListError] = useState("");
  const [loaded, setLoaded] = useState<{ pipeline: Pipeline; steps: Step[] } | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [draft, setDraft] = useState<Step[]>([]);
  const [selectedStep, setSelectedStep] = useState<string | null>(null);
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [repeated, setRepeated] = useState<RepeatedFailures | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [log, setLog] = useState<{ run: string; steps: StepRun[] } | null>(null);
  const [busy, setBusy] = useState<"" | "save" | "run" | "cancel">("");
  const [editing, setEditing] = useState<"create" | "rename" | null>(null);
  const list = usePaneSize("pipeline-list", 250, 190, 380);
  const inspector = usePaneSize("pipeline-inspector", 330, 280, 520);
  const output = usePaneSize("pipeline-runs", 230, 120, 520);
  const { confirm, dialog } = useConfirm();

  const canEdit = ["OWNER", "ADMIN", "EDITOR"].includes(role);
  const canDelete = ["OWNER", "ADMIN"].includes(role);
  const selected = loaded && loaded.pipeline.id === pipelineId ? loaded.pipeline : null;
  const saved = useMemo(() => selected && loaded ? loaded.steps : [], [selected, loaded]);
  const dirty = !!selected && !same(draft, saved);
  const step = draft.find((item) => item.step_key === selectedStep) ?? null;
  const activeRun = runs?.find((run) => run.id === runId) ?? runs?.[0] ?? null;
  const live = isLive(activeRun);
  const stepRuns = log && log.run === activeRun?.id ? log.steps : null;
  const statuses = useMemo(() => Object.fromEntries((stepRuns ?? []).map((item) => [item.pipeline_step_id, item.status])), [stepRuns]);
  const problems = useMemo(() => Object.fromEntries(draft.map((item) => [item.step_key, stepProblem(item)]).filter(([, problem]) => problem)), [draft]);
  useAIPageContext({ page_type: "pipelines", pipeline_id: selected?.id, active_view: activeRun ? "run" : "pipeline" });

  const load = useCallback(async () => {
    const [found, measured] = await Promise.all([api<Pipeline[]>(base), api<Metrics>(`${base}/metrics`)]);
    setListError(found.error ?? "");
    if (found.data) setPipelines(found.data);
    if (measured.data?.status_distribution) setMetrics(measured.data);
  }, [base]);
  useEffect(() => { if (!user) return; const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load, user]);
  useEffect(() => {
    if (!user) return;
    let on = true;
    const root = `/api/v1/workspaces/${workspaceId}`;
    void api<{ user_id: string; role: string }[]>(`${root}/members`).then((result) => { if (on && Array.isArray(result.data)) setRole(result.data.find((member) => member.user_id === user.id)?.role ?? ""); });
    void Promise.all([api<{ items: StepSources["datasets"] }>(`${root}/datasets?page=1&page_size=100&sort=name`), api<StepSources["tables"]>(`${root}/lakehouse/tables`), api<{ items: SqlTable[] }>(`${root}/sql/catalog`)]).then(([datasets, tables, catalog]) => {
      if (on) setSources({ datasets: datasets.data?.items ?? [], tables: Array.isArray(tables.data) ? tables.data : [], queryable: catalog.data?.items ?? [] });
    });
    return () => { on = false; };
  }, [user, workspaceId]);

  useEffect(() => {
    if (!user || !pipelineId) return;
    const controller = new AbortController();
    const { signal } = controller;
    const path = `${base}/${encodeURIComponent(pipelineId)}`;
    void Promise.all([api<{ pipeline: Pipeline; steps: Step[] }>(path, { signal }), api<Run[]>(`${path}/runs`, { signal }), api<RepeatedFailures>(`${path}/repeated-failures`, { signal })]).then(([detail, history, failures]) => {
      if (signal.aborted) return;
      setError(detail.error ?? "");
      setLoaded(detail.data ?? null);
      setDraft(detail.data?.steps ?? []);
      setRuns(history.data ?? []);
      setRepeated(failures.data ?? null);
      setRunId(null);
      setSelectedStep(null);
    });
    return () => controller.abort();
  }, [pipelineId, revision, user, base]);
  const selectedId = selected?.id;
  useEffect(() => { if (selectedId) details.current?.scrollIntoView({ block: "nearest" }); }, [selectedId]);

  // Follow a queued or running run until it finishes; finished runs are read once.
  const watched = activeRun?.id;
  useEffect(() => {
    if (!watched) return;
    const controller = new AbortController();
    let timer: number | undefined;
    const read = async () => {
      const result = await api<{ run: Run; steps: StepRun[] }>(`${base}/runs/${watched}/logs`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      const data = result.data;
      if (data?.run) {
        setLog({ run: watched, steps: data.steps ?? [] });
        setRuns((old) => old && old.map((run) => run.id === watched ? data.run : run));
        if (!isLive(data.run)) return;
      }
      timer = window.setTimeout(() => void read(), 1500);
    };
    void read();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [watched, base]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const discardOk = async () => !dirty || await confirm({ title: "Discard unsaved changes?", body: `Your changes to ${selected?.name} have not been saved.`, confirmLabel: "Discard changes", danger: true });
  async function open(id: string) { if (id !== pipelineId && await discardOk()) router.push(`${here}?pipeline=${encodeURIComponent(id)}`, { scroll: false }); }

  function add(type: StepType) {
    const taken = new Set(draft.map((item) => item.step_key));
    let number = draft.length + 1;
    while (taken.has(`step_${number}`)) number++;
    const key = `step_${number}`;
    // Continue from the selected step, or from the last step when it is the only open end.
    const ends = draft.filter((item) => !draft.some((other) => other.dependencies_json.includes(item.step_key)));
    const after = type === "SOURCE_DATASET" ? null : step ?? (ends.length === 1 ? ends[0] : null);
    setDraft([...draft, { id: key, step_key: key, name: stepTypes[type], step_type: type, execution_order: draft.length + 1, configuration_json: type === "TRANSFORM" || type === "MATERIALIZE" ? { target_layer: type === "TRANSFORM" ? "SILVER" : "GOLD" } : {}, dependencies_json: after ? [after.step_key] : [] }]);
    setSelectedStep(key);
  }
  const updateStep = (next: Step) => setDraft((items) => items.map((item) => item.step_key === next.step_key ? next : item));
  async function removeStep(target: Step) {
    const after = affectedSteps(draft, target.step_key).size - 1;
    if (after && !await confirm({ title: `Remove ${target.name}?`, body: `${plural(after, "later step")} will no longer wait for it. Nothing is final until you save.`, confirmLabel: "Remove step", danger: true })) return;
    setDraft(draft.filter((item) => item.step_key !== target.step_key).map((item) => ({ ...item, dependencies_json: item.dependencies_json.filter((key) => key !== target.step_key) })));
    setSelectedStep(null);
  }
  async function save() {
    if (!selected) return;
    const unnamed = draft.find((item) => !item.name.trim());
    if (unnamed) { setSelectedStep(unnamed.step_key); setError("Every step needs a name."); return; }
    setBusy("save");
    setError("");
    const result = await api<Pipeline>(`${base}/${selected.id}`, { method: "PATCH", body: JSON.stringify({ steps: orderSteps(draft).map(stepInput) }) });
    setBusy("");
    if (result.error) { setError(result.error); return; }
    toast("Pipeline saved");
    setRevision((value) => value + 1);
  }
  async function check() {
    if (!selected) return;
    const incomplete = Object.keys(problems).length;
    const result = await api<{ valid: boolean; execution_order: string[] }>(`${base}/${selected.id}/validate`, { method: "POST" });
    if (result.error) setError(result.error);
    else if (incomplete) { setError(`${plural(incomplete, "step")} still ${incomplete === 1 ? "needs" : "need"} setting up. Look for the amber labels on the canvas.`); setSelectedStep(Object.keys(problems)[0]); }
    else { setError(""); toast(`Ready to run ${plural(draft.length, "step")} in order`); }
  }
  async function run() {
    if (!selected) return;
    setBusy("run");
    setError("");
    const result = await api<Run>(`${base}/${selected.id}/runs`, { method: "POST" });
    setBusy("");
    if (!result.data) { setError(result.error ?? "The run did not start."); return; }
    const started = result.data;
    setRuns((old) => [started, ...(old ?? [])]);
    setRunId(started.id);
  }
  async function cancel(target: Run) {
    setBusy("cancel");
    const result = await api<Run>(`${base}/runs/${target.id}/cancel`, { method: "POST" });
    setBusy("");
    if (result.data) { const next = result.data; setRuns((old) => old && old.map((item) => item.id === next.id ? next : item)); toast("Run cancelled"); }
    else toast(result.error ?? "The run was not cancelled.", "danger");
  }
  async function setStatus(status: Pipeline["status"]) {
    if (!selected) return;
    const result = await api<Pipeline>(`${base}/${selected.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
    if (!result.data) { toast(result.error ?? "The status was not changed.", "danger"); return; }
    toast(status === "ACTIVE" ? `${selected.name} is active` : `${selected.name} is disabled`);
    const next = result.data;
    setLoaded((old) => old && { ...old, pipeline: next });
    await load();
  }
  async function remove() {
    if (!selected) return;
    if (!await confirm({ title: "Delete this pipeline?", body: <><strong>{selected.name}</strong>, its schedules and its run history will be deleted. Tables it has written stay in the lakehouse.</>, confirmLabel: "Delete pipeline", danger: true, typeToConfirm: selected.name })) return;
    const result = await api(`${base}/${selected.id}`, { method: "DELETE" });
    if (result.error) { toast(result.error, "danger"); return; }
    toast(`${selected.name} deleted`);
    setLoaded(null);
    router.replace(here, { scroll: false });
    await load();
  }

  const addMenu = (["SOURCE_DATASET", "SQL_QUERY", "TRANSFORM", "DATA_QUALITY", "MATERIALIZE"] as const).map((type) => ({ label: stepTypes[type], icon: stepIcons[type], onSelect: () => add(type) }));
  const finished = metrics ? (metrics.status_distribution.SUCCEEDED ?? 0) + (metrics.status_distribution.FAILED ?? 0) : 0;
  const createOpen = canEdit && (editing === "create" || !!first(query.new));

  return <main className={`page page-fill ${styles.studio}`}>
    <h1 className="sr-only">Pipelines</h1>
    <div className={styles.body}>
      <nav className={styles.list} style={{ width: list.size }} aria-label="Pipelines">
        <div className={styles.listhead}>Pipelines{canEdit && <button type="button" className="btn btn-sm" onClick={() => setEditing("create")}><Plus size={13} aria-hidden />New</button>}</div>
        <div className={styles.items}>{listError && !pipelines ? <ErrorState message={listError} onRetry={() => void load()} /> : !pipelines ? <SkeletonRows rows={5} label="Loading pipelines" /> : !pipelines.length ? <p className="card-pad muted" style={{ fontSize: "0.8125rem" }}>No pipelines yet.</p>
          : pipelines.map((item) => <button key={item.id} type="button" aria-pressed={item.id === pipelineId} onClick={() => void open(item.id)}><strong>{item.name}</strong><span><StatusBadge status={item.status} /></span></button>)}</div>
        {!!metrics?.total_runs && <div className="pager"><span>{plural(metrics.total_runs, "run")}{finished ? `, ${Math.round(100 * (metrics.status_distribution.SUCCEEDED ?? 0) / finished)}% successful` : ""}</span><span title="Average run time">{formatDuration(metrics.average_duration_ms)}</span></div>}
      </nav>
      <Splitter pane={list} label="Resize pipeline list" />
      <section ref={details} className={styles.work} aria-label="Pipeline">
        {!pipelineId ? <EmptyState icon={Workflow} title={pipelines?.length ? "Select a pipeline" : "Create your first pipeline"} action={canEdit && <button type="button" className="btn btn-primary" onClick={() => setEditing("create")}><Plus size={14} aria-hidden />Create pipeline</button>}>{pipelines?.length ? "Choose one from the list to see its steps and runs." : "Chain datasets, queries, checks and outputs into one job that you can run or schedule."}</EmptyState>
          : !selected ? error ? <ErrorState title="Pipeline unavailable" message={error} /> : <SkeletonRows rows={8} label="Loading pipeline" /> : <>
            <div className={styles.bar}>
              <h2>{selected.name}</h2><StatusBadge status={selected.status} />{repeated && <RepeatedFailuresIndicator {...repeated} />}
              <div className="toolbar" style={{ gap: 6 }}>
                {canEdit && dirty && <><button type="button" className="btn btn-sm btn-ghost" onClick={() => { setDraft(saved); setSelectedStep(null); setError(""); }}><Undo2 size={13} aria-hidden />Discard</button>
                  <button type="button" className="btn btn-sm btn-primary" disabled={busy === "save"} onClick={() => void save()}><Save size={13} aria-hidden />{busy === "save" ? "Saving…" : "Save changes"}</button></>}
                {canEdit && <Menu label="Add step" className="btn btn-sm" trigger={<><Plus size={13} aria-hidden />Add step</>} items={addMenu} />}
                <button type="button" className="btn btn-sm" disabled={!draft.length || dirty} title={dirty ? "Save your changes first" : undefined} onClick={() => void check()}><ShieldCheck size={13} aria-hidden />Validate</button>
                {canEdit && <button type="button" className={`btn btn-sm ${dirty ? "" : "btn-primary"}`} disabled={!draft.length || dirty || busy === "run"} title={dirty ? "Save your changes first" : undefined} onClick={() => void run()}>{busy === "run" ? <Spinner size={13} /> : <Play size={13} fill="currentColor" aria-hidden />}Run</button>}
                {canEdit && <Menu label="Pipeline actions" className="btn btn-icon btn-sm btn-ghost" trigger={<MoreHorizontal size={16} aria-hidden />} items={[
                  { label: "Edit name and description", icon: Pencil, onSelect: () => setEditing("rename") },
                  selected.status === "ACTIVE" ? { label: "Disable", icon: PowerOff, onSelect: () => void setStatus("DISABLED") } : { label: "Activate", icon: Power, onSelect: () => void setStatus("ACTIVE") },
                  ...(canDelete ? [{ kind: "separator" as const }, { label: "Delete pipeline", icon: Trash2, danger: true, onSelect: () => void remove() }] : []),
                ]} />}
              </div>
            </div>
            {error && <div style={{ padding: "10px 12px", borderBottom: "1px solid var(--border)" }}><Notice tone="danger" live>{error}</Notice></div>}
            <div className={styles.center}>
              <div className={styles.stagewrap}><PipelineGraph key={selected.id} fill steps={draft} selected={selectedStep} onSelect={setSelectedStep} statuses={dirty ? {} : statuses} problems={problems} storageKey={`pylake-pipeline:${selected.id}`} onAdd={canEdit ? () => add("SOURCE_DATASET") : undefined}
                onConnect={canEdit ? (from, to) => setDraft((items) => items.map((item) => item.step_key === to ? { ...item, dependencies_json: [...item.dependencies_json, from] } : item)) : undefined}
                onDisconnect={canEdit ? (from, to) => setDraft((items) => items.map((item) => item.step_key === to ? { ...item, dependencies_json: item.dependencies_json.filter((key) => key !== from) } : item)) : undefined} /></div>
              <Splitter pane={inspector} label="Resize settings" reverse />
              <div className={styles.inspector} style={{ width: inspector.size }}>
                {step ? <StepEditor key={step.step_key} workspaceId={workspaceId} step={step} steps={draft} sources={sources} readOnly={!canEdit} onChange={updateStep} onDelete={() => void removeStep(step)} onClose={() => setSelectedStep(null)} /> : <>
                  <section className="card-pad" style={{ display: "grid", gap: 10 }} aria-label="About this pipeline"><h3 className="section-title">About</h3><p className={selected.description ? undefined : "muted"} style={{ fontSize: "0.8125rem" }}>{selected.description || "No description."}</p>
                    <p className="muted" style={{ fontSize: "0.8125rem" }}>{plural(draft.length, "step")}. {selected.created_at ? `Created ${formatDate(selected.created_at)}. ` : ""}{draft.length ? "Select a step to see its settings." : ""}</p></section>
                  <SchedulePanel key={selected.id} workspaceId={workspaceId} pipelineId={selected.id} canEdit={canEdit} />
                  <section className="card-pad" style={{ display: "grid", gap: 8, justifyItems: "start" }} aria-label="AI help"><h3 className="section-title">Get help</h3>
                    <Link href={`/workspaces/${workspaceId}/ai?pipeline_id=${selected.id}`} className="btn btn-sm btn-ai"><Sparkles size={13} aria-hidden />Ask Copilot about this pipeline</Link>
                    <AutopilotLink className="btn btn-sm btn-ai" workspaceId={workspaceId} label="Review with Autopilot" objective="Inspect this pipeline and its run history. Propose a revised workflow for any verified failures." context={{ pipeline_id: selected.id }} /></section></>}
              </div>
            </div>
            <Splitter pane={output} label="Resize runs" orientation="horizontal" reverse />
            <div className={styles.runs} style={{ height: output.size }} aria-live={live ? "polite" : undefined}><RunPanel workspaceId={workspaceId} runs={runs} active={activeRun} stepRuns={stepRuns} steps={saved} canRun={canEdit} cancelling={busy === "cancel"} onSelect={(item) => setRunId(item.id)} onCancel={(item) => void cancel(item)} onStep={setSelectedStep} /></div>
          </>}
      </section>
    </div>
    {(createOpen || editing === "rename") && <PipelineDialog base={base} pipeline={editing === "rename" ? selected : null} close={() => { setEditing(null); if (query.new) router.replace(here, { scroll: false }); }} done={(item) => {
      const renamed = editing === "rename";
      setEditing(null);
      toast(renamed ? "Pipeline updated" : `${item.name} created`);
      if (renamed) setLoaded((old) => old && { ...old, pipeline: item }); else router.push(`${here}?pipeline=${item.id}`, { scroll: false });
      void load();
    }} />}
    {dialog}
  </main>;
}

function PipelineDialog({ base, pipeline, close, done }: { base: string; pipeline: Pipeline | null; close: () => void; done: (pipeline: Pipeline) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(form: FormData) {
    setBusy(true);
    setError("");
    const name = String(form.get("name")).trim(), description = String(form.get("description")).trim();
    const result = pipeline ? await api<Pipeline>(`${base}/${pipeline.id}`, { method: "PATCH", body: JSON.stringify({ name, description }) })
      : await api<Pipeline>(base, { method: "POST", body: JSON.stringify({ name, description: description || null, status: "DRAFT", steps: [] }) });
    setBusy(false);
    if (result.data) done(result.data); else setError(result.error ?? "The pipeline was not saved.");
  }
  return <StudioDialog titleId="pipeline-title" onClose={close} busy={busy} width={460}><form onSubmit={(event) => { event.preventDefault(); void submit(new FormData(event.currentTarget)); }}>
    <div className="dialog-head"><h2 id="pipeline-title">{pipeline ? "Edit pipeline" : "Create pipeline"}</h2></div>
    <div className="dialog-body"><label className="field"><span>Name</span><input className="input" name="name" required autoFocus pattern=".*\S.*" maxLength={200} defaultValue={pipeline?.name ?? ""} placeholder="Daily revenue rollup" /></label>
      <label className="field"><span>Description</span><textarea className="input" name="description" rows={3} maxLength={1000} defaultValue={pipeline?.description ?? ""} placeholder="What it produces and who relies on it" /></label>
      {error && <Notice tone="danger">{error}</Notice>}</div>
    <div className="dialog-foot"><button type="button" className="btn" disabled={busy} onClick={close}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : pipeline ? "Save" : "Create pipeline"}</button></div>
  </form></StudioDialog>;
}
