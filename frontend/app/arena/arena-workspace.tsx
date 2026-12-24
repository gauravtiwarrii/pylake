"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Database, FileText, LifeBuoy, ListChecks, Play, Send } from "lucide-react";
import { api } from "@/lib/api";
import { ArenaDraft, type DraftState } from "@/lib/arena-draft";
import { ThemeButton } from "@/components/account-menu";
import { HubAccount } from "@/components/hub/hub-shell";
import { useConfirm } from "@/components/ui/confirm";
import { ErrorState, Notice, Spinner } from "@/components/ui/feedback";
import { Splitter, usePaneSize } from "@/components/ui/split";
import { Tabs } from "@/components/ui/tabs";
import ArenaEditor from "./arena-editor";
import { EvaluationPanel } from "./evaluation";
import { MissionBrief, MissionData } from "./mission-brief";
import { MissionHelp } from "./mission-help";
import { AttemptBadge, Depth } from "./mission-parts";
import { Submissions } from "./submissions";
import { isConfigMission, missionTables, type ArenaAttempt, type AttemptReport, type Dashboard, type Evaluation, type Execution, type Mission, type MissionList } from "./types";
import s from "./workspace.module.css";

const starters: Record<string, string> = {
  "customer-retention-sql": "-- Write your retention query against orders.\n",
  "payment-duplicate-audit": "-- Write your duplicate audit query against payments.\n",
};
const starterOf = (mission: Mission) => mission.starter_code ?? starters[mission.slug] ?? "";
const running = ["QUEUED", "STARTING", "RUNNING", "EVALUATING"];
const saveLabels: Record<DraftState, string> = { Saved: "Saved", Unsaved: "Not saved yet", Saving: "Saving", Failed: "Not saved" };
type Pane = "brief" | "data" | "help" | "submissions";

export default function EngineeringArenaWorkspace({ slug }: { slug: string }) {
  const { confirm, dialog } = useConfirm();
  const [missions, setMissions] = useState<Mission[] | null>(null);
  const [execution, setExecution] = useState<Execution | null>(null);
  const [next, setNext] = useState<Mission | null>(null);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState<ArenaAttempt | null>(null);
  const [sql, setSql] = useState("");
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<Evaluation | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState("");
  const [report, setReport] = useState<AttemptReport | null>(null);
  const [reportBusy, setReportBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [saveState, setSaveState] = useState<DraftState>("Saved");
  const [saveError, setSaveError] = useState("");
  const [recovery, setRecovery] = useState<string | null>(null);
  const [pane, setPane] = useState<Pane>("brief");
  const saver = useRef<ArenaDraft | null>(null);
  const activeId = useRef<string | null>(null);
  const startKey = useRef<string | null>(null);
  const side = usePaneSize("arena-brief", 460, 320, 820);
  const output = usePaneSize("arena-result", 300, 130, 640);

  const adoptAttempt = useCallback((following: ArenaAttempt | null, fallback = "") => {
    saver.current?.dispose();
    activeId.current = following?.id ?? null;
    setAttempt(following);
    setReport(null);
    setReportBusy(false);
    setJobId(following?.pending_job_id ?? null);
    setJobStatus(following?.pending_job_id ? "PENDING" : "");
    setBusy(Boolean(following?.pending_job_id));
    setSql(following?.sql ?? fallback);
    setVersion((value) => value + 1);
    setSaveError("");
    setSaveState("Saved");
    let backup: string | null = null;
    try { backup = following ? sessionStorage.getItem(`arena-draft:${following.id}`) : null; } catch { /* Storage can be unavailable. */ }
    setRecovery(backup !== following?.sql ? backup : null);
    saver.current = following?.status === "IN_PROGRESS" ? new ArenaDraft(following.sql, following.revision,
      (text, revision) => api<ArenaAttempt>(`/api/v1/arena/attempts/${following.id}`, { method: "PATCH", body: JSON.stringify({ sql: text, revision }) }),
      (state, error) => { setSaveState(state); setSaveError(error); }) : null;
  }, []);
  const editSql = (text: string) => {
    setSql(text);
    saver.current?.edit(text);
    try { if (activeId.current) sessionStorage.setItem(`arena-draft:${activeId.current}`, text); } catch { /* Server autosave still works. */ }
  };
  const replaceSql = (text: string) => { editSql(text); setVersion((value) => value + 1); };

  const refresh = useCallback(async (initialize = false) => {
    const [list, dashboard] = await Promise.all([api<MissionList>("/api/v1/arena/missions"), api<Dashboard>("/api/v1/arena/dashboard")]);
    if (!list.data) { if (initialize) setLoadError(list.error ?? "The mission did not load."); else setNotice(list.error ?? ""); return; }
    setExecution(list.data.execution ?? null);
    setNext(dashboard.data?.recommendation ?? null);
    const mission = list.data.missions.find((item) => item.slug === slug);
    if (initialize && mission) {
      const latest = mission.latest_attempt;
      const restored = latest ? await api<ArenaAttempt>(`/api/v1/arena/attempts/${latest.id}`) : null;
      adoptAttempt(restored?.data ?? latest, starterOf(mission));
      setResult(restored?.data?.feedback ?? latest?.feedback ?? null);
    }
    setMissions(list.data.missions);
  }, [adoptAttempt, slug]);
  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(true), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => { if (saver.current?.dirty) { event.preventDefault(); event.returnValue = ""; } };
    const navigate = (event: MouseEvent) => {
      const link = (event.target as HTMLElement).closest("a");
      if (!link || !saver.current?.dirty || link.getAttribute("href")?.startsWith("#")) return;
      event.preventDefault(); event.stopPropagation();
      void saver.current.flush().then((saved) => { if (saved) window.location.assign(link.href); });
    };
    window.addEventListener("beforeunload", guard);
    document.addEventListener("click", navigate, true);
    return () => { window.removeEventListener("beforeunload", guard); document.removeEventListener("click", navigate, true); saver.current?.dispose(); };
  }, []);

  const mission = attempt?.mission ?? missions?.find((item) => item.slug === slug) ?? null;
  const listed = missions?.find((item) => item.slug === slug);
  const blocked = execution?.enabled === false || (execution?.mission_slugs != null && !execution.mission_slugs.includes(slug));
  const editing = attempt?.status === "IN_PROGRESS";

  async function start() {
    if (!mission) return;
    setBusy(true); setNotice("");
    startKey.current ??= globalThis.crypto.randomUUID();
    const response = await api<ArenaAttempt>("/api/v1/arena/attempts", { method: "POST", body: JSON.stringify({ mission_slug: mission.slug, idempotency_key: startKey.current }) });
    setBusy(false);
    if (response.data) { startKey.current = null; adoptAttempt(response.data); setResult(null); await refresh(); }
    else setNotice(response.error ?? "The mission did not start.");
  }
  async function run(mode: "run" | "tests" | "submit" = "run") {
    if (!mission || !attempt || busy || blocked || !sql.trim()) return;
    setBusy(true); setNotice("");
    if (saver.current && !(await saver.current.flush())) { setBusy(false); return; }
    const response = await api<{ id: string; status: string }>(`/api/v1/arena/attempts/${attempt.id}/jobs`, {
      method: "POST", body: JSON.stringify({ mode, revision: saver.current?.revision ?? attempt.revision, request_key: globalThis.crypto.randomUUID() }),
    });
    if (response.data) {
      setJobId(response.data.id); setJobStatus(response.data.status);
      if (window.matchMedia?.("(max-width: 940px)").matches) document.getElementById("mission-result")?.scrollIntoView({ block: "start" });
    }
    else { setBusy(false); setNotice(response.error ?? "The evaluation was not queued. Reload to recover a request that is still pending."); }
  }

  useEffect(() => {
    if (!jobId || !attempt) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const response = await api<{ status: string; result: Evaluation | null; error_code: string | null }>(`/api/v1/arena/jobs/${jobId}`);
      if (stopped) return;
      if (!response.data) { setNotice(response.error ?? "The evaluation status is unavailable. Trying again."); timer = setTimeout(() => void poll(), 5000); return; }
      setNotice(""); setJobStatus(response.data.status);
      if (running.includes(response.data.status)) { timer = setTimeout(() => void poll(), 1000); return; }
      const restored = await api<ArenaAttempt>(`/api/v1/arena/attempts/${attempt.id}`);
      if (stopped) return;
      if (!restored.data) { setNotice("The evaluation finished. Loading your draft again."); timer = setTimeout(() => void poll(), 5000); return; }
      if (response.data.result) setResult(response.data.result);
      setBusy(false); adoptAttempt(restored.data);
      if (response.data.status === "TIMED_OUT") setNotice("The evaluation ran out of time. You can try again.");
      if (response.data.status === "FAILED") setNotice(`The evaluation failed${response.data.error_code ? ` (${response.data.error_code})` : ""}. You can try again.`);
      if (response.data.status === "CANCELLED") setNotice("Evaluation cancelled.");
      await refresh();
    };
    timer = setTimeout(() => void poll(), 0);
    return () => { stopped = true; clearTimeout(timer); };
  }, [jobId, attempt, adoptAttempt, refresh]);

  async function cancelJob() { const response = await api(`/api/v1/arena/jobs/${jobId}/cancel`, { method: "POST" }); if (response.error) setNotice(response.error); }
  async function surrender() {
    if (!attempt || !await confirm({ title: "Surrender this attempt?", body: "Your draft is kept, but this attempt can no longer be submitted. The full explanation unlocks.", confirmLabel: "Surrender", cancelLabel: "Keep working", danger: true })) return;
    if (saver.current && !(await saver.current.flush())) return;
    const response = await api<ArenaAttempt>(`/api/v1/arena/attempts/${attempt.id}/surrender`, { method: "POST" });
    if (response.data) { adoptAttempt(response.data); await refresh(); } else setNotice(response.error ?? "The attempt was not surrendered.");
  }
  async function resetStarter() {
    if (mission && await confirm({ title: "Reset to the starter?", body: "This replaces your current draft with the starting text.", confirmLabel: "Reset", danger: true })) { replaceSql(starterOf(mission)); setResult(null); }
  }
  async function reloadServer() {
    if (!attempt || !await confirm({ title: "Load the saved draft?", body: "The version on the server replaces what is in the editor. Your current text stays available as a recovery copy in this tab.", confirmLabel: "Load saved draft" })) return;
    const response = await api<ArenaAttempt>(`/api/v1/arena/attempts/${attempt.id}`);
    if (response.data) adoptAttempt(response.data); else setNotice(response.error ?? "The saved draft did not load.");
  }
  async function loadReport() {
    if (!attempt || reportBusy) return;
    const { id } = attempt;
    setReportBusy(true);
    const response = await api<AttemptReport>(`/api/v1/arena/attempts/${id}/report`);
    if (activeId.current !== id) return;
    setReportBusy(false);
    if (response.data) setReport(response.data); else setNotice(response.error ?? "The report did not load.");
  }

  if (loadError) return <main className="app-loading"><ErrorState title="The mission did not load" message={loadError} onRetry={() => { setLoadError(""); void refresh(true); }} /></main>;
  if (!missions) return <main className="app-loading" role="status"><span className="progress" data-indeterminate style={{ width: 120 }}><i /></span>Opening the mission</main>;
  if (!mission) return <main className="app-loading"><div role="alert"><h1>This mission is not available</h1><p>It may have been replaced or withdrawn.</p></div><Link href="/arena" className="btn">Browse missions</Link></main>;

  const config = isConfigMission(mission);
  const locked = busy || !attempt || !sql.trim() || blocked;
  const status = !attempt ? "Starter preview" : editing ? saveLabels[saveState] : attempt.status === "COMPLETED" ? "Submitted solution, read only" : "Surrendered, read only";
  return <main className={s.workspace} style={{ "--side": `${side.size}px`, "--output": `${output.size}px` } as React.CSSProperties}>
    <header className={s.bar}>
      <Link href="/arena" className="btn btn-icon btn-ghost" aria-label="All missions" title="All missions"><ArrowLeft size={17} aria-hidden /></Link>
      <div className={s.title}><h1>{mission.title}</h1><p><span className={s.wide}>{mission.category}</span><Depth rank={mission.difficulty_rank} label={mission.difficulty} /><span className={s.wide}>{mission.estimated_minutes} min</span>{listed?.completed ? <AttemptBadge status="COMPLETED" /> : <span>{mission.xp_reward} XP</span>}</p></div>
      <div className={s.actions}>
        {attempt ? <>
          <button type="button" className="btn" disabled={locked} onClick={() => void run("run")} title="Ctrl+Enter in the editor"><Play size={14} aria-hidden />Run code</button>
          <button type="button" className="btn" disabled={locked} onClick={() => void run("tests")}><ListChecks size={14} aria-hidden />Run tests</button>
          {editing ? <button type="button" className="btn btn-primary" disabled={locked} onClick={() => void run("submit")}><Send size={14} aria-hidden />Submit solution</button>
            : <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void start()}>New attempt</button>}
        </> : <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void start()}>{busy ? <Spinner /> : <Play size={14} aria-hidden />}Start mission</button>}
      </div>
      <div className={s.account}><ThemeButton /><HubAccount /></div>
    </header>

    <div className={s.body}>
      <section className={s.side} aria-label="Mission">
        <Tabs<Pane> id="mission" label="Mission" value={pane} onChange={setPane} tabs={[{ value: "brief", label: "Brief", icon: FileText }, { value: "data", label: "Data", icon: Database, count: missionTables(mission).length }, { value: "help", label: "Help", icon: LifeBuoy }, { value: "submissions", label: "Submissions" }]} />
        <div id="mission-panel" role="tabpanel" aria-labelledby={`mission-${pane}`} tabIndex={0} className={s.sideBody}>
          {pane === "brief" && <MissionBrief mission={mission} />}
          {pane === "data" && <MissionData mission={mission} />}
          {pane === "help" && <MissionHelp key={attempt?.id} attempt={attempt} busy={busy} onAttempt={setAttempt} onError={setNotice} onSurrender={() => void surrender()} />}
          {pane === "submissions" && <Submissions attemptId={attempt?.id} revision={`${attempt?.revision}-${attempt?.status}-${result?.score}`} />}
        </div>
      </section>
      <Splitter pane={side} label="Resize the brief" />
      <section className={s.work} aria-label={config ? "JSON configuration editor" : "SQL solution editor"}>
        <div className={s.messages}>
          {blocked && <Notice tone="warning" live>{execution?.enabled ? "This mission cannot run in this environment yet. Your drafts are still saved." : execution?.reason}</Notice>}
          {saveError && <Notice tone="danger" action={<span className="toolbar"><button type="button" className="btn btn-sm" onClick={() => void saver.current?.flush()}>Retry save</button><button type="button" className="btn btn-sm" onClick={() => void reloadServer()}>Load saved draft</button></span>}>{saveError}</Notice>}
          {recovery !== null && editing && <Notice tone="warning" action={<span className="toolbar"><button type="button" className="btn btn-sm" onClick={() => { replaceSql(recovery); setRecovery(null); }}>Restore it</button><button type="button" className="btn btn-sm btn-ghost" onClick={() => { try { sessionStorage.removeItem(`arena-draft:${attempt.id}`); } catch { /* Storage can be unavailable. */ } setRecovery(null); }}>Keep saved draft</button></span>}>This tab has text that was never saved.</Notice>}
          {notice && <Notice tone="danger">{notice}</Notice>}
        </div>
        <ArenaEditor value={sql} version={version} readOnly={busy || !editing} language={config ? "json" : "sql"} tables={missionTables(mission)} status={status} onChange={editSql} onRun={() => void run()} onReset={editing ? () => void resetStarter() : undefined} />
        <Splitter pane={output} label="Resize the result" orientation="horizontal" reverse />
        <EvaluationPanel result={result} job={jobId ? jobStatus || "PENDING" : null} onCancel={() => void cancelJob()} report={report} reportBusy={reportBusy} onReport={attempt && result?.score != null && !report ? () => void loadReport() : undefined} next={next?.slug === slug ? null : next} />
      </section>
    </div>
    {dialog}
  </main>;
}
