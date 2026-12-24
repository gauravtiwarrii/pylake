"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight, Search, SearchX } from "lucide-react";
import { api } from "@/lib/api";
import { formatDate, formatNumber, plural, timeAgo } from "@/lib/format";
import { EmptyState, ErrorState, Notice, SkeletonRows } from "@/components/ui/feedback";
import { Activity } from "./activity";
import { AttemptBadge, Depth } from "./mission-parts";
import type { Dashboard, Mission, MissionList, PortfolioEntry } from "./types";
import s from "./arena.module.css";

type CatalogPage = { missions: { slug: string }[]; total: number; next_offset: number | null };
type Filters = { q: string; category: string; difficulty: string; offset: number };
const pageSize = 15;
const none: Filters = { q: "", category: "", difficulty: "", offset: 0 };

function NextStep({ label, mission, action }: { label: string; mission: Mission; action: string }) {
  return <li><Link href={`/arena/missions/${mission.slug}`} className={s.step}>
    <small>{label}</small>
    <span><strong>{mission.title}</strong><span>{mission.summary}</span><span className={s.meta}><Depth rank={mission.difficulty_rank} label={mission.difficulty} /><span>{mission.estimated_minutes} min</span><span>{mission.xp_reward} XP</span></span></span>
    <em>{action}<ArrowRight size={14} aria-hidden /></em></Link></li>;
}

export function ArenaHome() {
  const [list, setList] = useState<MissionList | null>(null);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioEntry[]>([]);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState<Filters | null>(null);
  const [catalog, setCatalog] = useState<CatalogPage | null>(null);
  const [catalogError, setCatalogError] = useState("");
  const [retry, setRetry] = useState(0);
  const missions = list?.missions;

  const load = useCallback(async () => {
    setError("");
    const [all, mine, work] = await Promise.all([api<MissionList>("/api/v1/arena/missions"), api<Dashboard>("/api/v1/arena/dashboard"), api<{ entries: PortfolioEntry[] }>("/api/v1/arena/portfolio?limit=5")]);
    if (!all.data || !mine.data) { setError(all.error ?? mine.error ?? "The Arena did not load."); return; }
    setList(all.data);
    setDashboard(mine.data);
    setPortfolio(work.data?.entries ?? []);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const query = new URLSearchParams(window.location.search);
      setFilters({ q: query.get("q") ?? "", category: query.get("category") ?? "", difficulty: query.get("difficulty") ?? "", offset: Math.max(0, Number(query.get("from")) || 0) });
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!filters || !missions?.length) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      const response = await api<CatalogPage>(`/api/v1/arena/catalog?${new URLSearchParams({ q: filters.q, category: filters.category, difficulty: filters.difficulty, limit: String(pageSize), offset: String(filters.offset) })}`);
      if (!active) return;
      if (response.data) { setCatalog(response.data); setCatalogError(""); } else setCatalogError(response.error ?? "Mission search did not load.");
      // Kept in the address, so returning from a mission lands on the same results.
      const query = new URLSearchParams();
      if (filters.q) query.set("q", filters.q);
      if (filters.category) query.set("category", filters.category);
      if (filters.difficulty) query.set("difficulty", filters.difficulty);
      if (filters.offset) query.set("from", String(filters.offset));
      window.history.replaceState(null, "", window.location.pathname + (query.size ? `?${query}` : ""));
    }, 200);
    return () => { active = false; window.clearTimeout(timer); };
  }, [filters, missions?.length, retry]);
  const change = (next: Partial<Filters>) => { setFilters({ ...(filters ?? none), offset: 0, ...next }); setCatalog(null); setCatalogError(""); };

  if (error) return <main className="page"><ErrorState title="The Arena did not load" message={error} onRetry={() => void load()} /></main>;
  if (!list || !dashboard || !filters) return <main className="page"><div className="page-head"><div><h1 className="page-title">Engineering Arena</h1></div></div><SkeletonRows rows={8} label="Loading the Arena" /></main>;

  const bySlug = new Map(list.missions.map((mission) => [mission.slug, mission]));
  const rows = catalog?.missions.flatMap((item) => bySlug.get(item.slug) ?? []) ?? [];
  const open = dashboard.recent_attempts.find((item) => item.status === "IN_PROGRESS" && bySlug.has(item.mission_slug));
  const current = open && bySlug.get(open.mission_slug);
  const daily = dashboard.daily_challenge?.mission;
  const suggested = dashboard.recommendation;
  const levelXp = dashboard.xp_to_next_level > 0 ? dashboard.xp % 500 : 500;
  const filtered = !!(filters.q || filters.category || filters.difficulty);

  return <main className="page">
    <div className="page-head"><div><h1 className="page-title">Engineering Arena</h1><p className="page-desc">Realistic data engineering problems with real tables. Every submission is checked against test cases you cannot see.</p></div></div>
    {list.execution?.enabled === false && <div className={s.notice}><Notice tone="warning">{list.execution.reason}</Notice></div>}

    <div className={s.top}>
      <section aria-label="Up next"><ul className={`card ${s.steps}`}>
        {current && <NextStep label="In progress" mission={current} action="Continue" />}
        {daily && daily.slug !== current?.slug && <NextStep label="Today's practice" mission={daily} action={bySlug.get(daily.slug)?.completed ? "Review" : "Open"} />}
        {suggested && suggested.slug !== current?.slug && suggested.slug !== daily?.slug && <NextStep label="Suggested next" mission={suggested} action="Open" />}
      </ul></section>
      <section aria-label="Your record" className={`card ${s.record}`}>
        <header><div><h2>{dashboard.rank}</h2><span className="muted">Level {dashboard.engineer_level} of 7</span></div><strong>{formatNumber(dashboard.xp)} XP</strong></header>
        <div><span className="progress" role="progressbar" aria-label="Progress to the next level" aria-valuemin={0} aria-valuemax={500} aria-valuenow={levelXp}><i style={{ width: `${levelXp / 5}%` }} /></span>
          <small>{dashboard.xp_to_next_level > 0 ? `${formatNumber(dashboard.xp_to_next_level)} XP to the next level` : "Highest level reached"}</small></div>
        <dl><div><dt>Cleared</dt><dd>{dashboard.completed_missions}<small> of {list.missions.length}</small></dd></div><div><dt>In progress</dt><dd>{dashboard.active_missions}</dd></div><div><dt>Streak</dt><dd>{dashboard.streak_days}<small> {dashboard.streak_days === 1 ? "day" : "days"}</small></dd></div></dl>
        <Activity days={dashboard.activity} />
      </section>
    </div>

    <section className="section" id="missions" aria-label="Missions">
      <div className="section-head"><h2 className="section-title">Missions</h2>
        <div className={`toolbar ${s.filters}`}>
          <div className="search"><Search size={14} aria-hidden /><input className="input" aria-label="Search missions" placeholder="Search missions" value={filters.q} onChange={(event) => change({ q: event.target.value })} /></div>
          <select className="input" aria-label="Filter category" value={filters.category} onChange={(event) => change({ category: event.target.value })}><option value="">All categories</option>{[...new Set(list.missions.map((item) => item.category))].sort().map((item) => <option key={item}>{item}</option>)}</select>
          <select className="input" aria-label="Filter difficulty" value={filters.difficulty} onChange={(event) => change({ difficulty: event.target.value })}><option value="">All levels</option>{[...new Set([...list.missions].sort((a, b) => a.difficulty_rank - b.difficulty_rank).map((item) => item.difficulty))].map((item) => <option key={item}>{item}</option>)}</select>
        </div></div>
      {catalogError ? <ErrorState title="Mission search did not load" message={catalogError} onRetry={() => { setCatalogError(""); setRetry(retry + 1); }} />
        : <div className={`card ${s.catalog}`} aria-busy={!catalog}>
          {!catalog ? <SkeletonRows rows={8} label="Loading missions" /> : rows.length ? <ul>{rows.map((mission) => <li key={mission.slug}><Link href={`/arena/missions/${mission.slug}`} className={s.mission}>
            <span><strong>{mission.title}</strong><span>{mission.summary}</span></span>
            <span className={s.category}>{mission.category}</span><Depth rank={mission.difficulty_rank} label={mission.difficulty} /><span className={s.minutes}>{mission.estimated_minutes} min</span><span className={s.xp}>{mission.xp_reward} XP</span>
            <span className={s.state}>{mission.completed ? <AttemptBadge status="COMPLETED" /> : mission.latest_attempt ? <AttemptBadge status={mission.latest_attempt.status} /> : null}</span></Link></li>)}</ul>
            : <EmptyState icon={SearchX} headingLevel={3} title="No missions match" action={filtered && <button type="button" className="btn" onClick={() => change(none)}>Clear filters</button>}>Try a shorter search or another level.</EmptyState>}
          {catalog && (filters.offset > 0 || catalog.next_offset !== null) && <nav className="pager" aria-label="Mission pages"><span>{filters.offset + 1} to {Math.min(filters.offset + pageSize, catalog.total)} of {catalog.total}</span><span className="toolbar">
            <button type="button" className="btn btn-sm" disabled={filters.offset === 0} onClick={() => change({ offset: Math.max(0, filters.offset - pageSize) })}><ChevronLeft size={13} aria-hidden />Previous</button>
            <button type="button" className="btn btn-sm" disabled={catalog.next_offset === null} onClick={() => change({ offset: catalog.next_offset! })}>Next<ChevronRight size={13} aria-hidden /></button></span></nav>}
        </div>}
      {list.coming_soon.length > 0 && <p className={s.soon}>In development: {list.coming_soon.map((mission) => mission.title).join("; ")}.</p>}
    </section>

    {(dashboard.recent_attempts.length > 0 || portfolio.length > 0) && <div className={`section ${s.evidence}`}>
      {dashboard.recent_attempts.length > 0 && <section aria-labelledby="arena-recent"><h2 id="arena-recent" className="section-title">Recent attempts</h2><ul className="card list">{dashboard.recent_attempts.slice(0, 6).map((item, index) => <li key={index}><Link href={`/arena/missions/${item.mission_slug}`} className="row"><span><strong>{item.mission_title}</strong><small>Started {timeAgo(item.started_at)}</small></span>{item.score !== null && item.status !== "COMPLETED" && <span className="muted">{item.score}%</span>}<AttemptBadge status={item.status} /></Link></li>)}</ul></section>}
      {portfolio.length > 0 && <section aria-labelledby="arena-work"><h2 id="arena-work" className="section-title">Verified work</h2><ul className="card list">{portfolio.map((entry, index) => <li key={entry.fingerprint + index} className="row"><span><strong>{entry.mission_title}</strong><small>{entry.category}, {entry.assisted ? "with hints" : "independent"}, {formatDate(entry.verified_at)}</small></span><span className="muted">{entry.score}%</span></li>)}</ul></section>}
      {dashboard.skill_ratings?.length > 0 && <section aria-labelledby="arena-skills"><h2 id="arena-skills" className="section-title">Skills with evidence</h2><ul className={`card ${s.skills}`}>{dashboard.skill_ratings.map((item) => <li key={item.skill}><span>{item.skill}</span><span className="muted">{item.completed_missions} of {plural(item.available_missions, "mission")}</span><span className="progress" aria-hidden><i style={{ width: `${item.rating}%` }} /></span></li>)}</ul></section>}
      {dashboard.achievements?.length > 0 && <section aria-labelledby="arena-milestones"><h2 id="arena-milestones" className="section-title">Milestones</h2><ul className="card list">{dashboard.achievements.map((item) => <li key={item.id} className="row"><span><strong>{item.title}</strong></span><span className="muted">{plural(item.evidence_count, "verified result")}</span></li>)}</ul></section>}
    </div>}
  </main>;
}
