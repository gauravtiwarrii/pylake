"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, BookOpen, Braces, Check, ChevronDown, CircleHelp, Clock3, Code2, Database, FileCheck2, Lightbulb, LoaderCircle, Play, RotateCcw, ShieldCheck, Sparkles, Trophy, Zap } from "lucide-react";
import { api } from "@/lib/api";
import { ArenaDraft, type DraftState } from "@/lib/arena-draft";
import ArenaEditor from "./arena-editor";
import styles from "./arena.module.css";

type ArenaAttempt = { pending_job_id?: string | null; id: string; mission_slug: string; mission_version: number; revision: number; sql: string; status: string; score: number | null; hint_level: number; feedback?: Evaluation; mission?: Mission };
type Evaluation = { mode?: string; runtime_ms?: number; score: number | null; passed: boolean | null; feedback: string; criteria: Record<string, boolean>; columns: string[]; rows: unknown[][] };
type MissionTable = { table: string; columns: { name: string; type: string; description: string }[]; rows: unknown[][] };
type Mission = { slug: string; version: number; title: string; category: string; difficulty: string; difficulty_rank: number; estimated_minutes: number; xp_reward: number; summary: string; business_context: string; problem_statement: string; requirements: string[]; acceptance_criteria: string[]; resource_constraints: string; evaluator_type?: string; table?: string; columns?: MissionTable["columns"]; rows?: unknown[][]; tables?: MissionTable[]; starter_code?: string; completed: boolean; latest_attempt: ArenaAttempt | null; };
type Dashboard = { daily_challenge?: { date: string; timezone: string; bonus_xp: number; mission: Mission } | null; engineer_level: number; rank: string; xp: number; xp_to_next_level: number; completed_missions: number; streak_days: number; active_missions: number; recent_attempts: { mission_slug: string; mission_title: string; status: string; score: number | null; started_at: string }[]; activity: { date: string; attempts: number }[]; skill_ratings: { skill: string; rating: number; completed_missions: number; available_missions: number }[]; achievements: { id: string; title: string; evidence_count: number }[]; recommendation: Mission | null };
type PortfolioEntry = { mission_slug: string; mission_title: string; category: string; mission_version: number; evaluator_version: string; score: number; assisted: boolean; fingerprint: string; verified_at: string };
type MentorReply = { source: "ai" | "course_guide"; explanation: string; question: string; academy: { course_slug: string; lesson_slug: string; course_title: string; lesson_title: string } };
type AttemptReport = { attempt_id: string; status: string; mission: { title: string; version: number }; assessment: { score: number | null; passed: boolean; feedback: string; criteria: Record<string, boolean>; evaluator_version: string; assisted: boolean; fingerprint: string }; xp_earned: number; xp_policy: string; submitted_at: string };
type CatalogPage = { missions: { slug: string }[]; total: number; next_offset: number | null };

const starters: Record<string, string> = {
  "customer-retention-sql": "-- Write your retention query against orders.\n",
  "payment-duplicate-audit": "-- Write your duplicate audit query against payments.\n",
};

function newKey() { return globalThis.crypto.randomUUID(); }

export default function EngineeringArenaWorkspace({ initialSlug }: { initialSlug?: string }) {
  const [focusMode, setFocusMode] = useState(Boolean(initialSlug));
  const [execution, setExecution] = useState<{ enabled: boolean; reason: string; mission_slugs?: string[] | null } | null>(null);
  const [history, setHistory] = useState<{ id: string; revision: number; assisted: boolean; created_at: string; result: Evaluation }[] | null>(null);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [comingSoon, setComingSoon] = useState<{ slug: string; title: string; category: string; difficulty: string }[]>([]);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioEntry[]>([]);
  const [selectedSlug, setSelectedSlug] = useState("");
  const [attempt, setAttempt] = useState<ArenaAttempt | null>(null);
  const [sql, setSql] = useState("");
  const [result, setResult] = useState<Evaluation | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState("");
  const [hint, setHint] = useState<{ level: number; hint: string } | null>(null);
  const [mentor, setMentor] = useState<MentorReply | null>(null);
  const [report, setReport] = useState<AttemptReport | null>(null);
  const [reportBusy, setReportBusy] = useState(false);
  const [mentorBusy, setMentorBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [saveState, setSaveState] = useState<DraftState>("Saved");
  const [saveError, setSaveError] = useState("");
  const saver = useRef<ArenaDraft | null>(null);
  const activeId = useRef<string | null>(null);
  const startKey = useRef<{ slug: string; key: string } | null>(null);
  const [recovery, setRecovery] = useState<string | null>(null);
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogCategory, setCatalogCategory] = useState("");
  const [catalogDifficulty, setCatalogDifficulty] = useState("");
  const [catalogOffset, setCatalogOffset] = useState(0);
  const [catalogRetry, setCatalogRetry] = useState(0);
  const [catalogPage, setCatalogPage] = useState<CatalogPage | null>(null);
  const [catalogError, setCatalogError] = useState("");
  const [catalogLoading, setCatalogLoading] = useState(false);

  const executionBlocked = execution?.enabled === false || (execution?.mission_slugs != null && !execution.mission_slugs.includes(selectedSlug));

  const adoptAttempt = useCallback((next: ArenaAttempt | null, fallback = "") => {
    saver.current?.dispose();
    activeId.current = next?.id ?? null;
    setAttempt(next);
    setReport(null);
    setHistory(null);
    setReportBusy(false);
    setJobId(next?.pending_job_id ?? null);
    setJobStatus(next?.pending_job_id ? "PENDING" : "");
    setBusy(Boolean(next?.pending_job_id));
    setSql(next?.sql ?? fallback);
    setSaveError("");
    setSaveState("Saved");
    let backup: string | null = null;
    try {
      backup = next ? sessionStorage.getItem(`arena-draft:${next.id}`) : null;
      if (next) sessionStorage.setItem("arena-last-attempt", next.id);
    } catch { /* Storage can be unavailable. */ }
    setRecovery(backup !== next?.sql ? backup : null);
    saver.current = next?.status === "IN_PROGRESS" ? new ArenaDraft(next.sql, next.revision,
      (text, revision) => api<ArenaAttempt>(`/api/v1/arena/attempts/${next.id}`, {
        method: "PATCH", body: JSON.stringify({ sql: text, revision }),
      }), (state, error) => { setSaveState(state); setSaveError(error); }) : null;
  }, []);

  const editSql = (text: string) => {
    setSql(text);
    saver.current?.edit(text);
    try { if (activeId.current) sessionStorage.setItem(`arena-draft:${activeId.current}`, text); } catch { /* Server autosave still works. */ }
  };

  const loadReport = async () => {
    if (!attempt || reportBusy) return;
    const id = attempt.id;
    setReportBusy(true);
    const response = await api<AttemptReport>(`/api/v1/arena/attempts/${id}/report`);
    if (activeId.current !== id) return;
    setReportBusy(false);
    if (response.data) setReport(response.data);
    else setNotice(response.error ?? "Could not load the evaluation report.");
  };

  const selected = attempt?.mission ?? missions.find((mission) => mission.slug === selectedSlug) ?? missions[0] ?? null;

  const refresh = useCallback(async (initialize = false) => {
    const [missionResponse, dashboardResponse, portfolioResponse] = await Promise.all([
      api<{ missions: Mission[]; coming_soon: typeof comingSoon; execution?: { enabled: boolean; reason: string; mission_slugs?: string[] | null } }>("/api/v1/arena/missions"),
      api<Dashboard>("/api/v1/arena/dashboard"),
      api<{ entries: PortfolioEntry[] }>("/api/v1/arena/portfolio?limit=5"),
    ]);
    if (missionResponse.data) {
      setMissions(missionResponse.data.missions);
      setExecution(missionResponse.data.execution ?? null);
      setComingSoon(missionResponse.data.coming_soon);
      if (initialize) {
        const first = initialSlug ? missionResponse.data.missions.find(item => item.slug === initialSlug) : missionResponse.data.missions[0];
        if (first) {
          setSelectedSlug(first.slug);
          let lastId = first.latest_attempt?.id;
          try { if (!initialSlug) lastId = sessionStorage.getItem("arena-last-attempt") ?? lastId; } catch { /* Fall back to account history. */ }
          const restored = lastId ? await api<ArenaAttempt>(`/api/v1/arena/attempts/${lastId}`) : null;
          if (restored?.data) setSelectedSlug(restored.data.mission_slug);
          adoptAttempt(restored?.data ?? first.latest_attempt, first.starter_code ?? starters[first.slug] ?? "");
          setResult(restored?.data?.feedback ?? first.latest_attempt?.feedback ?? null);
        }
      }
    }
    if (dashboardResponse.data) setDashboard(dashboardResponse.data);
    if (Array.isArray(portfolioResponse.data?.entries)) setPortfolio(portfolioResponse.data.entries);
    if (missionResponse.error || dashboardResponse.error) setNotice(missionResponse.error ?? dashboardResponse.error ?? "");
    setLoaded(true);
  }, [adoptAttempt, initialSlug]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(true); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    if (!loaded || !missions.length) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const params = new URLSearchParams({ q: catalogQuery, category: catalogCategory,
        difficulty: catalogDifficulty, limit: "10", offset: String(catalogOffset) });
      const response = await api<CatalogPage>(`/api/v1/arena/catalog?${params}`);
      if (cancelled) return;
      setCatalogLoading(false);
      if (response.data && Array.isArray(response.data.missions)) {
        setCatalogPage(response.data); setCatalogError("");
      } else setCatalogError(response.error ?? "Could not load mission search results.");
    }, 200);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [loaded, missions.length, catalogQuery, catalogCategory, catalogDifficulty, catalogOffset, catalogRetry]);

  const selectMission = async (mission: Mission) => {
    if (busy || (saver.current && !(await saver.current.flush()))) return;
    setBusy(true);
    const restored = mission.latest_attempt ? await api<ArenaAttempt>(`/api/v1/arena/attempts/${mission.latest_attempt.id}`) : null;
    if (restored?.error) { setNotice(restored.error); setBusy(false); return; }
    setSelectedSlug(mission.slug);
    adoptAttempt(restored?.data ?? null, mission.starter_code ?? starters[mission.slug] ?? "");
    setResult(restored?.data?.feedback ?? mission.latest_attempt?.feedback ?? null);
    setHint(null);
    setMentor(null);
    setNotice("");
  };

  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (saver.current?.dirty) { event.preventDefault(); event.returnValue = ""; }
    };
    const navigate = (event: MouseEvent) => {
      const link = (event.target as HTMLElement).closest("a");
      if (!link || !saver.current?.dirty || link.getAttribute("href")?.startsWith("#")) return;
      event.preventDefault(); event.stopPropagation();
      void saver.current.flush().then(saved => { if (saved) window.location.assign(link.href); });
    };
    window.addEventListener("beforeunload", guard);
    document.addEventListener("click", navigate, true);
    return () => { window.removeEventListener("beforeunload", guard); document.removeEventListener("click", navigate, true); saver.current?.dispose(); };
  }, []);

  const start = async () => {
    if (!selected) return;
    setBusy(true); setNotice("");
    if (startKey.current?.slug !== selected.slug) startKey.current = { slug: selected.slug, key: newKey() };
    const response = await api<ArenaAttempt>("/api/v1/arena/attempts", { method: "POST", body: JSON.stringify({ mission_slug: selected.slug, idempotency_key: startKey.current.key }) });
    setBusy(false);
    if (response.data) { startKey.current = null; adoptAttempt(response.data); setResult(null); setMentor(null); await refresh(); }
    else setNotice(response.error ?? "Could not start this mission.");
  };

  const run = async (mode: "run" | "tests" | "submit" = "run") => {
    if (!selected || !attempt || busy || executionBlocked) return;
    setBusy(true); setNotice("");
    if (saver.current && !(await saver.current.flush())) { setBusy(false); return; }
    const revision = saver.current?.revision ?? attempt.revision;
    const response = await api<{ id: string; status: string }>(`/api/v1/arena/attempts/${attempt.id}/jobs`, {
      method: "POST", body: JSON.stringify({ mode, revision, request_key: newKey() }),
    });
    if (response.data) {
      setJobId(response.data.id); setJobStatus(response.data.status);
    } else { setBusy(false); setNotice(response.error ?? "Could not queue evaluation. Reload the draft to recover a pending request."); }
  };

  useEffect(() => {
    if (!jobId || !attempt) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const response = await api<{ status: string; result: Evaluation | null; error_code: string | null }>(`/api/v1/arena/jobs/${jobId}`);
      if (stopped) return;
      if (!response.data) {
        setNotice(response.error ?? "Could not check evaluation. Retrying…");
        timer = setTimeout(() => void poll(), 5000); return;
      }
      setNotice(""); setJobStatus(response.data.status);
      if (["QUEUED", "STARTING", "RUNNING", "EVALUATING"].includes(response.data.status)) {
        timer = setTimeout(() => void poll(), 1000); return;
      }
      const restored = await api<ArenaAttempt>(`/api/v1/arena/attempts/${attempt.id}`);
      if (stopped) return;
      if (!restored.data) {
        setNotice("Evaluation finished. Retrying draft refresh…");
        timer = setTimeout(() => void poll(), 5000); return;
      }
      if (response.data.result) setResult(response.data.result);
      setBusy(false); adoptAttempt(restored.data);
      if (["FAILED", "TIMED_OUT"].includes(response.data.status)) setNotice(`Evaluation failed: ${response.data.error_code ?? "unknown error"}. You can retry.`);
      if (response.data.status === "CANCELLED") setNotice("Evaluation cancelled.");
      await refresh();
    };
    timer = setTimeout(() => void poll(), 0);
    return () => { stopped = true; clearTimeout(timer); };
  }, [jobId, attempt, adoptAttempt, refresh]);

  const requestHint = async () => {
    if (!attempt) { setNotice("Start this mission to unlock hints."); return; }
    const level = (attempt.hint_level ?? 0) + 1;
    const response = await api<{ level: number; hint: string }>(`/api/v1/arena/attempts/${attempt.id}/hints`, { method: "POST", body: JSON.stringify({ level }) });
    if (response.data) { setHint(response.data); setAttempt({ ...attempt, hint_level: level }); }
    else setNotice(response.error ?? "Hint unavailable.");
  };

  const requestMentor = async () => {
    if (!attempt) { setNotice("Start this mission to ask the mentor."); return; }
    setMentorBusy(true);
    const response = await api<MentorReply>(`/api/v1/arena/attempts/${attempt.id}/mentor`, { method: "POST", body: JSON.stringify({ mode: "next_step" }) });
    if (response.data) { setMentor(response.data); setNotice(""); }
    else setNotice(response.error ?? "Mentor unavailable.");
    setMentorBusy(false);
  };

  const surrender = async () => {
    if (!attempt || !window.confirm("Surrender this attempt and reveal the final explanation?")) return;
    if (saver.current && !(await saver.current.flush())) return;
    const response = await api<ArenaAttempt>(`/api/v1/arena/attempts/${attempt.id}/surrender`, { method: "POST" });
    if (response.data) { adoptAttempt(response.data); setNotice("Attempt surrendered. The final explanation is now available as hint 5."); await refresh(); }
    else setNotice(response.error ?? "Could not surrender this attempt.");
  };

  const activity = useMemo(() => dashboard?.activity ?? [], [dashboard]);
  const railMissions = catalogPage ? catalogPage.missions.flatMap(item => {
    const mission = missions.find(candidate => candidate.slug === item.slug);
    return mission ? [mission] : [];
  }) : catalogLoading || catalogError ? [] : missions;
  const configMission = ["pipeline-config-v1", "parquet-artifact-v1", "hard-pipeline-v1", "hard-capstone-v1"].includes(selected?.evaluator_type ?? "");

  if (!loaded) return <main className={styles.loading}><LoaderCircle className="animate-spin" size={20} /> Loading Engineering Arena…</main>;
  if (!dashboard || !missions.length) return <main className={styles.loading}><p role="alert">{notice || "No published missions are available."}</p><button onClick={() => void refresh(true)}>Retry</button></main>;
  if (initialSlug && !missions.some(item => item.slug === initialSlug)) return <main className={styles.loading}><p role="alert">This mission is unavailable.</p><Link href="/arena">Back to Arena</Link></main>;

  return <main className={`${styles.arena} ${focusMode ? styles.focusMode : ""}`}>
    <header className={styles.topbar}>
      <Link href="/workspaces" className={styles.brand}><span className={styles.brandmark}><Braces size={18} /></span><span>PyLake <i>/</i> Arena</span></Link>
      <nav aria-label="Arena links"><a href="#missions">Missions</a><Link href="/arena/career">Pathways</Link><Link href="/arena/passport">Passport</Link><Link href="/arena/appeals">Appeals</Link><Link href="/arena/competitions">Competitions</Link><Link href="/arena/authoring">Authoring</Link><Link href="/academy">Academy <ArrowUpRight size={13} /></Link></nav>
      <span className={styles.online}><span /> ENGINEERING PRACTICE</span>
    </header>

    <div className={styles.workspaceToolbar}>
      <Link href="/arena">Mission control</Link>
      {selected && <Link href={`/arena/missions/${selected.slug}`}>Open dedicated workbench</Link>}
      <button aria-pressed={focusMode} onClick={() => setFocusMode(!focusMode)}>{focusMode ? "Show dashboard" : "Focus workbench"}</button>
    </div>
    {executionBlocked && <div className={styles.executionBanner} role="status"><ShieldCheck size={18} /><span>{execution?.enabled ? "This mission is not enabled for controlled staging execution. Drafts remain available." : execution?.reason}</span></div>}
    <section className={styles.overview}>
      <div className={styles.hero}>
        <div><p className={styles.eyebrow}><span className={styles.pulse} /> ENGINEERING MISSION CONTROL</p><h1>Build the instincts.<br /><em>Earn the signal.</em></h1><p className={styles.intro}>Work through realistic data engineering scenarios. Your verified progress follows your account.</p></div>
        <div className={styles.rankCard}><div className={styles.rankIcon}><Trophy size={21} /></div><div><small>YOUR CURRENT RANK</small><strong>{dashboard?.rank ?? "Apprentice"}</strong></div><span>LVL {dashboard?.engineer_level ?? 1}</span><div className={styles.xpTrack}><i style={{ width: `${Math.min(100, ((dashboard?.xp ?? 0) % 500) / 5)}%` }} /></div><small className={styles.xpLabel}>{dashboard?.xp ?? 0} XP <span>{dashboard?.xp_to_next_level ? `${dashboard.xp_to_next_level} XP to next level` : "Progress is recorded on completion"}</span></small></div>
      </div>
      <div className={styles.stats}>
        <div><span><Zap size={15} /> VERIFIED XP</span><strong>{dashboard?.xp ?? 0}</strong><small>earned from completed missions</small></div>
        <div><span><FileCheck2 size={15} /> MISSIONS CLEARED</span><strong>{dashboard?.completed_missions ?? 0}<small className={styles.statTotal}> / {missions.length}</small></strong><small>versioned evaluations passed</small></div>
        <div><span><RotateCcw size={15} /> ACTIVE ATTEMPTS</span><strong>{dashboard?.active_missions ?? 0}</strong><small>saved to your engineering profile</small></div>
        <div><span><Zap size={15} /> COMPLETION STREAK</span><strong>{dashboard?.streak_days ?? 0}<small className={styles.statTotal}> days</small></strong><small>consecutive days with a verified solve</small></div>
      </div>
      <div className={styles.activityCard}><div><strong>Engineering activity</strong><small>Attempts recorded · last 12 weeks</small></div><div className={styles.heatmap} aria-label="Engineering activity over the last 12 weeks">{activity.map((day) => <span key={day.date} title={`${day.date}: ${day.attempts} attempts`} data-level={day.attempts === 0 ? 0 : day.attempts === 1 ? 1 : day.attempts < 4 ? 2 : 3} />)}</div><span className={styles.heatLegend}>Less <i /><i /><i /><i /> More</span></div>
    </section>

    {dashboard.daily_challenge && <section className={styles.dailyCard} aria-label="Daily practice challenge"><div><small>DAILY PRACTICE · {dashboard.daily_challenge.date} UTC</small><h2>{dashboard.daily_challenge.mission.title}</h2><p>One focused problem each day. Standard mission rewards apply once; no repeat-solve bonus.</p></div><Link href={`/arena/missions/${dashboard.daily_challenge.mission.slug}`}>Explore challenge <ArrowUpRight size={16} /></Link></section>}
    <section className={styles.workbench} id="missions">
      <aside className={styles.missionRail}>
         <div className={styles.railTitle}><div><small>MISSION BOARD</small><strong>{catalogPage?.total ?? missions.length} catalog missions</strong></div><span>ARENA</span></div>
        <div className={styles.catalogFilters}><input aria-label="Search missions" placeholder="Search missions" value={catalogQuery} onChange={event => { setCatalogQuery(event.target.value); setCatalogOffset(0); setCatalogPage(null); setCatalogLoading(true); }} /><select aria-label="Filter category" value={catalogCategory} onChange={event => { setCatalogCategory(event.target.value); setCatalogOffset(0); setCatalogPage(null); setCatalogLoading(true); }}><option value="">All categories</option>{[...new Set(missions.map(item => item.category))].map(item => <option key={item} value={item}>{item}</option>)}</select><select aria-label="Filter difficulty" value={catalogDifficulty} onChange={event => { setCatalogDifficulty(event.target.value); setCatalogOffset(0); setCatalogPage(null); setCatalogLoading(true); }}><option value="">All difficulties</option>{[...new Set(missions.map(item => item.difficulty))].map(item => <option key={item} value={item}>{item}</option>)}</select></div>
        {catalogError && <div className={styles.catalogError} role="alert">{catalogError}<button onClick={() => { setCatalogLoading(true); setCatalogRetry(value => value + 1); }}>Retry search</button></div>}
        <div className={styles.missionList}>{railMissions.map((mission, index) => <button key={mission.slug} onClick={() => selectMission(mission)} className={`${mission.slug === selected?.slug ? styles.missionItem+" "+styles.activeMission : styles.missionItem}`} aria-current={mission.slug === selected?.slug ? "true" : undefined}><span className={styles.missionIndex}>{String(catalogOffset + index + 1).padStart(2, "0")}</span><span className={styles.missionText}><strong>{mission.title}</strong><small>{mission.category} · {mission.difficulty}</small></span><span className={styles.missionStatus}>{mission.completed ? <Check size={15} /> : `${mission.xp_reward} XP`}</span></button>)}{catalogLoading ? <p className={styles.catalogEmpty} role="status">Searching missions…</p> : !railMissions.length && !catalogError && <p className={styles.catalogEmpty}>No published missions match these filters.</p>}</div>
        {catalogPage && (catalogOffset > 0 || catalogPage.next_offset !== null) && <div className={styles.catalogPaging}><button disabled={catalogOffset === 0} onClick={() => { setCatalogOffset(Math.max(0, catalogOffset - 10)); setCatalogPage(null); setCatalogLoading(true); }}>Previous</button><span>{catalogOffset + 1}–{Math.min(catalogOffset + 10, catalogPage.total)} of {catalogPage.total}</span><button disabled={catalogPage.next_offset === null} onClick={() => { setCatalogOffset(catalogPage.next_offset!); setCatalogPage(null); setCatalogLoading(true); }}>Next</button></div>}
        <div className={styles.comingSoon}><small>IN DEVELOPMENT</small>{comingSoon.map((mission) => <div key={mission.slug}><span className={styles.lockDot} /> <span>{mission.title}</span><small>SOON</small></div>)}</div>
      </aside>

      {selected ? <div className={styles.challenge}>
        <div className={styles.challengeHeader}><div><p className={styles.track}>{selected.category.toUpperCase()} <span>·</span> {selected.difficulty.toUpperCase()}</p><h2>{selected.title}</h2><p>{selected.summary}</p></div><div className={styles.reward}><Trophy size={14} /> {selected.completed ? "VERIFIED" : `${selected.xp_reward} XP`}</div></div>
        <div className={styles.attemptContext}>
          <strong>{!attempt ? "Starter preview" : attempt.status === "COMPLETED" ? "Completed submission · your saved solution" : attempt.status === "SURRENDERED" ? "Surrendered attempt · read only" : attempt.revision === 0 ? "New attempt · starter scaffold" : "Resumed draft · your saved work"}</strong>
          <span>{selected.evaluator_type === "parquet-artifact-v1" ? "Parquet artifact lab" : configMission ? "Bounded configuration simulation" : "DuckDB SQL"} · Practice content</span>
          {attempt?.status === "IN_PROGRESS" && <button disabled={busy} onClick={() => { if (window.confirm("Replace your current draft with the starter scaffold?")) { editSql(selected.starter_code ?? starters[selected.slug] ?? ""); setResult(null); } }}>Reset starter</button>}
        </div>
        <div className={styles.challengeBody}>
          <section className={styles.brief}><div className={styles.sectionLabel}><BookOpen size={15} /> BUSINESS BRIEF</div><p>{selected.business_context}</p><h3>Engineering task</h3><p>{selected.problem_statement}</p><h3>Acceptance criteria</h3><ul>{selected.acceptance_criteria.map((item) => <li key={item}>{item}</li>)}</ul><div className={styles.resource}><ShieldCheck size={14} /><span>{selected.resource_constraints}</span></div>
            <details className={styles.schema} open><summary><Database size={14} /> Dataset · <code>{selected.tables ? `${selected.tables.length} tables` : selected.table}</code><ChevronDown size={13} /></summary>{(selected.tables ?? [{ table: selected.table ?? "", columns: selected.columns ?? [], rows: selected.rows ?? [] }]).map((source) => <div key={source.table}><h3>{source.table}</h3><div className={styles.schemaTable}><div className={styles.schemaHead}><span>FIELD</span><span>TYPE</span><span>DESCRIPTION</span></div>{source.columns.map((column) => <div className={styles.schemaRow} key={column.name}><code>{column.name}</code><span>{column.type}</span><span>{column.description}</span></div>)}</div><p className={styles.sampleCount}>{source.rows.length} synthetic example rows provided</p><div className={styles.resultTable} tabIndex={0} role="region" aria-label={`${source.table} public dataset`}><table><caption>Public dataset preview</caption><thead><tr>{source.columns.map(column => <th key={column.name}>{column.name}</th>)}</tr></thead><tbody>{source.rows.slice(0, 20).map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell === null ? "NULL" : String(cell)}</td>)}</tr>)}</tbody></table></div></div>)}<p className={styles.sampleCount}>Protected cases are also evaluated.</p></details>
          </section>
           <section className={styles.editorPanel} aria-label={configMission ? "JSON configuration editor" : "SQL challenge editor"}><div className={styles.editorTitle}><div><span className={styles.sqlTag}><Code2 size={13} /> {configMission ? "JSON" : "SQL"}</span><span className={styles.fileName}>{configMission ? "solution.json" : "solution.sql"}</span></div><span role="status" aria-live="polite" className={styles.autosave}>{attempt?.status === "IN_PROGRESS" ? saveState : attempt ? "Read only" : "Start an attempt"}</span></div><ArenaEditor value={sql} readOnly={busy || attempt?.status !== "IN_PROGRESS"} language={configMission ? "json" : "sql"} table={selected.table ?? selected.tables?.[0]?.table ?? ""} columns={selected.columns ?? selected.tables?.[0]?.columns ?? []} tables={selected.tables} onChange={editSql} onRun={() => void run()} /><div id="editor-help" className={styles.editorFoot}><span><kbd>Ctrl</kbd> + <kbd>Enter</kbd> to run public examples</span><span>{configMission ? "Synthetic configuration simulator" : "DuckDB · read only"}</span></div>
            <div className={styles.actionRow}><button className={styles.runButton} onClick={() => void run("run")} disabled={busy || !attempt || !sql.trim() || executionBlocked}><Play size={15} /> Run Code</button><button className={styles.hintButton} onClick={() => void run("tests")} disabled={busy || !attempt || !sql.trim() || executionBlocked}>Run Tests</button><button className={styles.runButton} onClick={() => void run("submit")} disabled={busy || attempt?.status !== "IN_PROGRESS" || !sql.trim() || executionBlocked}>Submit Solution</button></div>
             <div className={styles.actionRow}><button className={styles.hintButton} onClick={() => void requestHint()} disabled={busy || !attempt || attempt.hint_level >= 5}><Lightbulb size={15} /> Hint {attempt?.hint_level ? `${attempt.hint_level}/5` : ""}</button><button className={styles.hintButton} onClick={() => void requestMentor()} disabled={busy || mentorBusy || !attempt}><Sparkles size={15} /> {mentorBusy ? "Thinking…" : "Ask mentor"}</button>{attempt?.status === "IN_PROGRESS"&&<button className={styles.startButton} onClick={() => void surrender()} disabled={busy}>Surrender</button>}<button className={styles.startButton} onClick={() => void start()} disabled={busy || Boolean(attempt?.status === "IN_PROGRESS")}><CircleHelp size={14} /> {attempt?.status === "IN_PROGRESS" ? "Attempt active" : "New attempt"}</button></div>
            {busy && <p role="status">{jobId ? `Evaluation ${jobStatus.toLowerCase() || "pending"}…` : "Working…"}</p>}
            {jobId && <button onClick={async () => {
              const response = await api(`/api/v1/arena/jobs/${jobId}/cancel`, { method: "POST" });
              if (response.error) setNotice(response.error);
            }}>Cancel evaluation</button>}
            {saveError && <div role="alert" className={styles.notice}>{saveError}<button onClick={() => void saver.current?.flush()}>Retry save</button><button onClick={async () => { if (!attempt || !window.confirm("Reload the server draft? Your current text remains available as a local recovery copy.")) return; const response = await api<ArenaAttempt>(`/api/v1/arena/attempts/${attempt.id}`); if (response.data) adoptAttempt(response.data); }}>Reload server draft</button></div>}
            {recovery !== null && attempt?.status === "IN_PROGRESS" && <div className={styles.hintBox}><p>Unsaved text from an interrupted session is available.</p><button onClick={() => { editSql(recovery); setRecovery(null); }}>Restore local text</button><button onClick={() => { try { sessionStorage.removeItem(`arena-draft:${attempt.id}`); } catch { /* Ignore unavailable storage. */ } setRecovery(null); }}>Keep server draft</button></div>}
            {hint&&<div className={styles.hintBox}><span>HINT {hint.level} / 5</span><p>{hint.hint}</p></div>}
             {mentor&&<div className={styles.hintBox}><span>{mentor.source === "ai" ? "ACADEMY MENTOR" : "ACADEMY GUIDE"}</span><p>{mentor.explanation}</p><p>{mentor.question}</p><Link href={`/academy/courses/${mentor.academy.course_slug}/lessons/${mentor.academy.lesson_slug}`}>Read {mentor.academy.lesson_title} <ArrowUpRight size={13} /></Link></div>}
            {notice&&<div role="alert" className={styles.notice}>{notice}</div>}
            <div className={styles.output}><div className={styles.outputHeader}><span><Braces size={14} /> EVALUATION OUTPUT</span>{result&&<strong data-passed={result.passed}>{result.score === null ? (result.mode === "tests" ? (result.passed ? "PRACTICE PASSED" : "PRACTICE FAILED") : "PUBLIC RUN") : result.passed ? "VERIFIED" : `${result.score} / 100`}</strong>}</div>{result ? <><p className={styles.feedback}>{result.feedback}</p>{typeof result.runtime_ms === "number" && <p className={styles.feedback}>Measured evaluation time: {result.runtime_ms} ms</p>}{result.rows?.length>0&&<div className={styles.resultTable}><table><thead><tr>{result.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead><tbody>{result.rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{String(cell ?? "NULL")}</td>)}</tr>)}</tbody></table></div>}<div className={styles.criteria}>{Object.entries(result.criteria).map(([criterion, passed])=><span key={criterion} data-passed={passed}><i />{criterion.replaceAll("_", " ")}</span>)}</div></> : <div className={styles.emptyOutput}><span><Play size={15} /></span><p>Run your query to see deterministic evaluation, example rows, and engineering feedback.</p></div>}</div>
             {attempt && result?.score !== null && result?.score !== undefined && <><button className={styles.hintButton} onClick={() => void loadReport()} disabled={reportBusy}>{reportBusy ? "Loading report…" : "View evaluation report"}</button>{report && <section className={styles.hintBox} aria-label="Mission evaluation report"><strong>{report.mission.title} · version {report.mission.version}</strong><p>{report.assessment.passed ? "Verified completion" : "Submission needs revision"} · {report.assessment.score ?? 0}/100 · {report.xp_earned} XP earned</p><p>{report.assessment.feedback}</p><div className={styles.criteria}>{Object.entries(report.assessment.criteria).map(([criterion, passed]) => <span key={criterion} data-passed={passed}><i />{criterion.replaceAll("_", " ")}</span>)}</div><small>{report.assessment.assisted ? "Assisted" : "Independent"} · {report.assessment.evaluator_version} · evidence {report.assessment.fingerprint.slice(0, 12)}</small></section>}</>}
            {attempt && <section className={styles.submissionHistory} aria-label="Submission history"><button className={styles.hintButton} onClick={async () => { const id = attempt.id; const response = await api<{ submissions: NonNullable<typeof history> }>(`/api/v1/arena/attempts/${id}/submissions`); if (activeId.current !== id) return; if (response.data) setHistory(response.data.submissions); else setNotice(response.error ?? "Could not load submission history."); }}>Load submission history</button>{history && (history.length ? history.map(item => <article key={item.id}><strong>Revision {item.revision} · {item.result.passed ? "Passed" : "Needs revision"}</strong><p>{item.result.feedback}</p><small>{item.assisted ? "Assisted" : "Independent"} · {new Date(item.created_at).toLocaleString()}</small></article>) : <p>No graded submissions for this attempt yet.</p>)}</section>}
            {attempt?.status === "SURRENDERED"&&<button className={styles.revealButton} onClick={()=>{void api<{level:number;hint:string}>(`/api/v1/arena/attempts/${attempt.id}/hints`,{method:"POST",body:JSON.stringify({level:5})}).then((response)=>{if(response.data)setHint(response.data);else setNotice(response.error??"Explanation unavailable.");});}}>Reveal final explanation</button>}
          </section>
        </div>
      </div> : <div className={styles.noMissions}>No published missions are available yet.</div>}
    </section>

    <section className={styles.lowerGrid}><div className={styles.lowerCard}><div className={styles.lowerHeading}><span><Clock3 size={15}/></span><div><strong>Recent attempts</strong><small>Activity from your account</small></div></div>{dashboard?.recent_attempts.length ? dashboard.recent_attempts.slice(0,5).map((item,index)=><div className={styles.recentRow} key={`${item.mission_slug}-${index}`}><span className={styles.recentIcon}>{item.status==="COMPLETED"?<Check size={14}/>:<Braces size={14}/>}</span><span><strong>{item.mission_title}</strong><small>{new Date(item.started_at).toLocaleDateString()} · {item.status.replaceAll("_"," ")}</small></span><b>{item.score === null ? "—" : `${item.score}%`}</b></div>):<div className={styles.lowerEmpty}>Your submissions will appear here as you work through missions.</div>}</div><div className={styles.lowerCard}><div className={styles.lowerHeading}><span><Sparkles size={15}/></span><div><strong>Recommended next</strong><small>Based on mission completion</small></div></div>{dashboard?.recommendation?<button className={styles.recommend} onClick={()=>selectMission(dashboard.recommendation!)}><span><small>{dashboard.recommendation.category}</small><strong>{dashboard.recommendation.title}</strong><p>{dashboard.recommendation.summary}</p></span><ArrowUpRight size={17}/></button>:<div className={styles.lowerEmpty}>Complete a mission to get a next step.</div>}<Link className={styles.academyLink} href="/academy"><BookOpen size={14}/> Explore PyLake Academy <ArrowUpRight size={13}/></Link></div></section>
    <section className={styles.lowerGrid} aria-label="Verified progression"><div className={styles.lowerCard}><div className={styles.lowerHeading}><span><Trophy size={15}/></span><div><strong>Verified skills and achievements</strong><small>Derived from completed mission evidence</small></div></div>{dashboard.skill_ratings?.length ? dashboard.skill_ratings.map((item) => <div className={styles.recentRow} key={item.skill}><span><strong>{item.skill}</strong><small>{item.completed_missions} of {item.available_missions} missions completed</small></span><b>{item.rating}%</b></div>) : <div className={styles.lowerEmpty}>Complete a mission to establish skill evidence.</div>}{dashboard.achievements?.map((item) => <div className={styles.recentRow} key={item.id}><span><strong>{item.title}</strong><small>{item.evidence_count} verified {item.evidence_count === 1 ? "result" : "results"}</small></span><Check size={14}/></div>)}</div><div className={styles.lowerCard}><div className={styles.lowerHeading}><span><FileCheck2 size={15}/></span><div><strong>Engineering portfolio</strong><small>Versioned evaluation records from your account</small></div></div>{portfolio.length ? portfolio.map((entry) => <div className={styles.recentRow} key={entry.fingerprint}><span><strong>{entry.mission_title}</strong><small>{entry.category} · v{entry.mission_version} · {entry.assisted ? "assisted" : "independent"}</small></span><b>{entry.score}%</b></div>) : <div className={styles.lowerEmpty}>Verified submissions will appear here.</div>}</div></section>
    <footer className={styles.footer}><span>PYLAKE ENGINEERING ARENA · VERSIONED MISSIONS</span><span>Verified results reflect deterministic challenge checks.</span></footer>
  </main>;
}
