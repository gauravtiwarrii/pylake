"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, BookOpen, Braces, Check, ChevronDown, CircleHelp, Clock3, Code2, Database, FileCheck2, Lightbulb, LoaderCircle, Play, RotateCcw, ShieldCheck, Sparkles, Trophy, Zap } from "lucide-react";
import { api } from "@/lib/api";
import styles from "./arena.module.css";

type ArenaAttempt = { id: string; mission_slug: string; mission_version: number; sql: string; status: string; score: number | null; hint_level: number; feedback?: Evaluation; };
type Evaluation = { score: number; passed: boolean; feedback: string; criteria: Record<string, boolean>; columns: string[]; rows: unknown[][] };
type Mission = { slug: string; version: number; title: string; category: string; difficulty: string; difficulty_rank: number; estimated_minutes: number; xp_reward: number; summary: string; business_context: string; problem_statement: string; requirements: string[]; acceptance_criteria: string[]; resource_constraints: string; table: string; columns: { name: string; type: string; description: string }[]; rows: unknown[][]; completed: boolean; latest_attempt: ArenaAttempt | null; };
type Dashboard = { engineer_level: number; rank: string; xp: number; xp_to_next_level: number; completed_missions: number; streak_days: number; active_missions: number; recent_attempts: { mission_slug: string; mission_title: string; status: string; score: number | null; started_at: string }[]; activity: { date: string; attempts: number }[]; skill_ratings: { skill: string; rating: number }[]; recommendation: Mission | null };

const starters: Record<string, string> = {
  "customer-retention-sql": "SELECT\n    customer_id,\n    COUNT(*) AS order_count,\n    ROUND(SUM(amount), 2) AS total_spend\nFROM orders\nWHERE status = 'completed'\nGROUP BY customer_id\nHAVING COUNT(*) >= 2\nORDER BY total_spend DESC, customer_id ASC;",
  "payment-duplicate-audit": "SELECT\n    payment_ref,\n    COUNT(*) AS row_count\nFROM payments\nGROUP BY payment_ref\nHAVING COUNT(*) > 1\nORDER BY payment_ref ASC;",
};

function newKey() { return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`; }

export default function EngineeringArenaPage() {
  const [missions, setMissions] = useState<Mission[]>([]);
  const [comingSoon, setComingSoon] = useState<{ slug: string; title: string; category: string; difficulty: string }[]>([]);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [selectedSlug, setSelectedSlug] = useState("");
  const [attempt, setAttempt] = useState<ArenaAttempt | null>(null);
  const [sql, setSql] = useState("");
  const [result, setResult] = useState<Evaluation | null>(null);
  const [hint, setHint] = useState<{ level: number; hint: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [loaded, setLoaded] = useState(false);

  const selected = missions.find((mission) => mission.slug === selectedSlug) ?? missions[0] ?? null;

  const refresh = useCallback(async (initialize = false) => {
    const [missionResponse, dashboardResponse] = await Promise.all([
      api<{ missions: Mission[]; coming_soon: typeof comingSoon }>("/api/v1/arena/missions"),
      api<Dashboard>("/api/v1/arena/dashboard"),
    ]);
    if (missionResponse.data) {
      setMissions(missionResponse.data.missions);
      setComingSoon(missionResponse.data.coming_soon);
      if (initialize) {
        const first = missionResponse.data.missions[0];
        if (first) {
          setSelectedSlug(first.slug);
          const active = first.latest_attempt?.status === "IN_PROGRESS" ? first.latest_attempt : null;
          setAttempt(active);
          setSql(active?.sql || starters[first.slug] || "");
          setResult(first.latest_attempt?.feedback ?? null);
        }
      }
    }
    if (dashboardResponse.data) setDashboard(dashboardResponse.data);
    if (missionResponse.error || dashboardResponse.error) setNotice(missionResponse.error ?? dashboardResponse.error ?? "");
    setLoaded(true);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(true); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const selectMission = (mission: Mission) => {
    setSelectedSlug(mission.slug);
    const active = mission.latest_attempt?.status === "IN_PROGRESS" ? mission.latest_attempt : null;
    setAttempt(active);
    setSql(active?.sql || starters[mission.slug] || "");
    setResult(mission.latest_attempt?.feedback ?? null);
    setHint(null);
    setNotice("");
  };

  useEffect(() => {
    if (!attempt || attempt.status !== "IN_PROGRESS") return;
    const timer = window.setTimeout(() => { void api(`/api/v1/arena/attempts/${attempt.id}`, { method: "PATCH", body: JSON.stringify({ sql }) }); }, 650);
    return () => window.clearTimeout(timer);
  }, [sql, attempt]);

  const start = async () => {
    if (!selected) return;
    setBusy(true); setNotice("");
    const response = await api<ArenaAttempt>("/api/v1/arena/attempts", { method: "POST", body: JSON.stringify({ mission_slug: selected.slug, idempotency_key: newKey() }) });
    setBusy(false);
    if (response.data) { setAttempt(response.data); setSql(response.data.sql || starters[selected.slug] || ""); setResult(null); }
    else setNotice(response.error ?? "Could not start this mission.");
  };

  const run = async () => {
    if (!selected) return;
    setBusy(true); setNotice("");
    let activeAttempt = attempt?.status === "IN_PROGRESS" ? attempt : null;
    if (!activeAttempt) {
      const started = await api<ArenaAttempt>("/api/v1/arena/attempts", { method: "POST", body: JSON.stringify({ mission_slug: selected.slug, idempotency_key: newKey() }) });
      if (!started.data) { setBusy(false); setNotice(started.error ?? "Could not start this mission."); return; }
      activeAttempt = started.data;
      setAttempt(activeAttempt);
    }
    const saved = await api<ArenaAttempt>(`/api/v1/arena/attempts/${activeAttempt.id}`, { method: "PATCH", body: JSON.stringify({ sql }) });
    if (!saved.data) { setBusy(false); setNotice(saved.error ?? "Could not save your query."); return; }
    const submitted = await api<ArenaAttempt & { result: Evaluation }>(`/api/v1/arena/attempts/${activeAttempt.id}/submit`, { method: "POST" });
    setBusy(false);
    if (submitted.data) { setAttempt(submitted.data); setResult(submitted.data.result); await refresh(); }
    else setNotice(submitted.error ?? "Submission failed.");
  };

  const requestHint = async () => {
    if (!attempt) { setNotice("Start this mission to unlock hints."); return; }
    const level = (attempt.hint_level ?? 0) + 1;
    const response = await api<{ level: number; hint: string }>(`/api/v1/arena/attempts/${attempt.id}/hints`, { method: "POST", body: JSON.stringify({ level }) });
    if (response.data) { setHint(response.data); setAttempt({ ...attempt, hint_level: level }); }
    else setNotice(response.error ?? "Hint unavailable.");
  };

  const surrender = async () => {
    if (!attempt || !window.confirm("Surrender this attempt and reveal the final explanation?")) return;
    const response = await api<ArenaAttempt>(`/api/v1/arena/attempts/${attempt.id}/surrender`, { method: "POST" });
    if (response.data) { setAttempt(response.data); setNotice("Attempt surrendered. The final explanation is now available as hint 5."); }
  };

  const activity = useMemo(() => dashboard?.activity ?? [], [dashboard]);

  if (!loaded) return <main className={styles.loading}><LoaderCircle className="animate-spin" size={20} /> Loading Engineering Arena…</main>;

  return <main className={styles.arena}>
    <header className={styles.topbar}>
      <Link href="/workspaces" className={styles.brand}><span className={styles.brandmark}><Braces size={18} /></span><span>PyLake <i>/</i> Arena</span></Link>
      <nav aria-label="Arena links"><a href="#missions">Missions</a><Link href="/academy">Academy <ArrowUpRight size={13} /></Link></nav>
      <span className={styles.online}><span /> DATA SYSTEMS ONLINE</span>
    </header>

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

    <section className={styles.workbench} id="missions">
      <aside className={styles.missionRail}>
        <div className={styles.railTitle}><div><small>MISSION BOARD</small><strong>{missions.length} available</strong></div><span>v1</span></div>
        <div className={styles.filters}><span>PUBLISHED SQL MISSIONS</span><span>2 TRACKS</span></div>
        <div className={styles.missionList}>{missions.map((mission, index) => <button key={mission.slug} onClick={() => selectMission(mission)} className={`${mission.slug === selected?.slug ? styles.missionItem+" "+styles.activeMission : styles.missionItem}`} aria-current={mission.slug === selected?.slug ? "true" : undefined}><span className={styles.missionIndex}>{String(index + 1).padStart(2, "0")}</span><span className={styles.missionText}><strong>{mission.title}</strong><small>{mission.category} · {mission.difficulty}</small></span><span className={styles.missionStatus}>{mission.completed ? <Check size={15} /> : `${mission.xp_reward} XP`}</span></button>)}</div>
        <div className={styles.comingSoon}><small>IN DEVELOPMENT</small>{comingSoon.map((mission) => <div key={mission.slug}><span className={styles.lockDot} /> <span>{mission.title}</span><small>SOON</small></div>)}</div>
      </aside>

      {selected ? <div className={styles.challenge}>
        <div className={styles.challengeHeader}><div><p className={styles.track}>{selected.category.toUpperCase()} <span>·</span> {selected.difficulty.toUpperCase()}</p><h2>{selected.title}</h2><p>{selected.summary}</p></div><div className={styles.reward}><Trophy size={14} /> {selected.completed ? "VERIFIED" : `${selected.xp_reward} XP`}</div></div>
        <div className={styles.challengeBody}>
          <section className={styles.brief}><div className={styles.sectionLabel}><BookOpen size={15} /> BUSINESS BRIEF</div><p>{selected.business_context}</p><h3>Engineering task</h3><p>{selected.problem_statement}</p><h3>Acceptance criteria</h3><ul>{selected.acceptance_criteria.map((item) => <li key={item}>{item}</li>)}</ul><div className={styles.resource}><ShieldCheck size={14} /><span>{selected.resource_constraints}</span></div>
            <details className={styles.schema}><summary><Database size={14} /> Dataset · <code>{selected.table}</code><ChevronDown size={13} /></summary><div className={styles.schemaTable}><div className={styles.schemaHead}><span>FIELD</span><span>TYPE</span><span>DESCRIPTION</span></div>{selected.columns.map((column) => <div className={styles.schemaRow} key={column.name}><code>{column.name}</code><span>{column.type}</span><span>{column.description}</span></div>)}</div><p className={styles.sampleCount}>{selected.rows.length} synthetic example rows provided · protected cases are also evaluated</p></details>
          </section>
          <section className={styles.editorPanel} aria-label="SQL challenge editor"><div className={styles.editorTitle}><div><span className={styles.sqlTag}><Code2 size={13} /> SQL</span><span className={styles.fileName}>solution.sql</span></div><span className={styles.autosave}>{attempt?.status === "IN_PROGRESS" ? "● SAVED TO ATTEMPT" : "● DRAFT"}</span></div><label className={styles.srOnly} htmlFor="arena-sql">SQL solution</label><textarea id="arena-sql" spellCheck={false} value={sql} disabled={attempt?.status === "SURRENDERED"} onChange={(event) => setSql(event.target.value)} onKeyDown={(event)=>{if((event.ctrlKey||event.metaKey)&&event.key==="Enter"){event.preventDefault();void run();}}} placeholder="Write a query against the supplied table…" aria-describedby="editor-help" /><div id="editor-help" className={styles.editorFoot}><span><kbd>Ctrl</kbd> + <kbd>Enter</kbd> to evaluate</span><span>DuckDB · read only</span></div>
            <div className={styles.actionRow}><button className={styles.runButton} onClick={() => void run()} disabled={busy || !sql.trim()}><Play size={15} fill="currentColor" /> {busy ? "Evaluating…" : "Run & evaluate"}</button><button className={styles.hintButton} onClick={() => void requestHint()} disabled={busy}><Lightbulb size={15} /> Hint {attempt?.hint_level ? `${attempt.hint_level}/5` : ""}</button>{attempt?.status === "IN_PROGRESS"&&<button className={styles.startButton} onClick={() => void surrender()} disabled={busy}>Surrender</button>}<button className={styles.startButton} onClick={() => void start()} disabled={busy || Boolean(attempt?.status === "IN_PROGRESS")}><CircleHelp size={14} /> {attempt?.status === "IN_PROGRESS" ? "Attempt active" : "New attempt"}</button></div>
            {hint&&<div className={styles.hintBox}><span>HINT {hint.level} / 5</span><p>{hint.hint}</p></div>}
            {notice&&<div role="alert" className={styles.notice}>{notice}</div>}
            <div className={styles.output}><div className={styles.outputHeader}><span><Braces size={14} /> EVALUATION OUTPUT</span>{result&&<strong data-passed={result.passed}>{result.passed?"PASSED":`${result.score} / 100`}</strong>}</div>{result ? <><p className={styles.feedback}>{result.feedback}</p>{result.rows?.length>0&&<div className={styles.resultTable}><table><thead><tr>{result.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead><tbody>{result.rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{String(cell ?? "NULL")}</td>)}</tr>)}</tbody></table></div>}<div className={styles.criteria}>{Object.entries(result.criteria).map(([criterion, passed])=><span key={criterion} data-passed={passed}><i />{criterion.replaceAll("_", " ")}</span>)}</div></> : <div className={styles.emptyOutput}><span><Play size={15} /></span><p>Run your query to see deterministic evaluation, example rows, and engineering feedback.</p></div>}</div>
            {attempt?.status === "SURRENDERED"&&<button className={styles.revealButton} onClick={()=>{void api<{level:number;hint:string}>(`/api/v1/arena/attempts/${attempt.id}/hints`,{method:"POST",body:JSON.stringify({level:5})}).then((response)=>{if(response.data)setHint(response.data);else setNotice(response.error??"Explanation unavailable.");});}}>Reveal final explanation</button>}
          </section>
        </div>
      </div> : <div className={styles.noMissions}>No published missions are available yet.</div>}
    </section>

    <section className={styles.lowerGrid}><div className={styles.lowerCard}><div className={styles.lowerHeading}><span><Clock3 size={15}/></span><div><strong>Recent attempts</strong><small>Activity from your account</small></div></div>{dashboard?.recent_attempts.length ? dashboard.recent_attempts.slice(0,5).map((item,index)=><div className={styles.recentRow} key={`${item.mission_slug}-${index}`}><span className={styles.recentIcon}>{item.status==="COMPLETED"?<Check size={14}/>:<Braces size={14}/>}</span><span><strong>{item.mission_title}</strong><small>{new Date(item.started_at).toLocaleDateString()} · {item.status.replaceAll("_"," ")}</small></span><b>{item.score === null ? "—" : `${item.score}%`}</b></div>):<div className={styles.lowerEmpty}>Your submissions will appear here as you work through missions.</div>}</div><div className={styles.lowerCard}><div className={styles.lowerHeading}><span><Sparkles size={15}/></span><div><strong>Recommended next</strong><small>Based on mission completion</small></div></div>{dashboard?.recommendation?<button className={styles.recommend} onClick={()=>selectMission(dashboard.recommendation!)}><span><small>{dashboard.recommendation.category}</small><strong>{dashboard.recommendation.title}</strong><p>{dashboard.recommendation.summary}</p></span><ArrowUpRight size={17}/></button>:<div className={styles.lowerEmpty}>Complete a mission to get a next step.</div>}<Link className={styles.academyLink} href="/academy"><BookOpen size={14}/> Explore PyLake Academy <ArrowUpRight size={13}/></Link></div></section>
    <footer className={styles.footer}><span>PYLAKE ENGINEERING ARENA · MISSION DEFINITIONS V1</span><span>Verified results reflect deterministic challenge checks.</span></footer>
  </main>;
}
