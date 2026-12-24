"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight, Medal } from "lucide-react";
import { api } from "@/lib/api";
import { formatDate, formatDateTime, parseDate } from "@/lib/format";
import { Badge, EmptyState, ErrorState, Notice, SkeletonRows, Spinner } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import s from "../arena.module.css";

type Competition = { slug: string; title: string; mission_slug: string; mission_version: number; opens_at: string; closes_at: string };
type Leaderboard = { enrolled_count: number; verified_count: number; rankings: { rank: number; alias: string; verified_at: string }[] };
type Enrollment = { alias: string; enrolled_at: string };
const pageSize = 50;

function phase(item: Competition, now: number) {
  if (parseDate(item.closes_at).getTime() <= now) return { label: "Closed", tone: "neutral" as const, open: false, when: `Closed ${formatDate(item.closes_at)}` };
  if (parseDate(item.opens_at).getTime() > now) return { label: "Upcoming", tone: "info" as const, open: true, when: `Opens ${formatDate(item.opens_at)}` };
  return { label: "Open", tone: "success" as const, open: true, when: `Closes ${formatDate(item.closes_at)}` };
}

export default function ArenaCompetitionsPage() {
  const [competitions, setCompetitions] = useState<Competition[] | null>(null);
  const [selected, setSelected] = useState<Competition | null>(null);
  const [leaderboard, setLeaderboard] = useState<Leaderboard | null>(null);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(0);
  const [joined, setJoined] = useState(0);

  const load = useCallback(async () => {
    setLoadError("");
    const response = await api<{ competitions: Competition[] }>("/api/v1/arena/competitions?limit=100");
    setNow(Date.now());
    if (!response.data) { setLoadError(response.error ?? "Competitions did not load."); return; }
    const all = response.data.competitions;
    setCompetitions(all);
    setSelected((previous) => all.find((item) => item.slug === previous?.slug) ?? all[0] ?? null);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  useEffect(() => {
    if (!selected) return;
    let active = true;
    void Promise.all([api<Leaderboard>(`/api/v1/arena/competitions/${selected.slug}/leaderboard?limit=${pageSize}&offset=${offset}`), api<Enrollment>(`/api/v1/arena/competitions/${selected.slug}/me`)]).then(([ranks, mine]) => {
      if (!active) return;
      setLeaderboard(ranks.data ?? null);
      // Choosing another competition clears this, so a failed refresh never undoes an enrollment the server confirmed.
      if (mine.data) setEnrollment(mine.data);
      if (ranks.error) setError(ranks.error);
    });
    return () => { active = false; };
  }, [selected, offset, joined]);
  async function enroll() {
    if (!selected || busy) return;
    setBusy(true);
    const response = await api<Enrollment>(`/api/v1/arena/competitions/${selected.slug}/enrollment`, { method: "POST" });
    if (response.data) { setEnrollment(response.data); setJoined(joined + 1); setError(""); } else setError(response.error ?? "You were not enrolled.");
    setBusy(false);
  }
  const state = selected && phase(selected, now);

  return <main className="page">
    <PageHeader title="Competitions" description="Everyone solves the same mission in the same window. Rankings show passing solutions made without hints, under an alias." />
    {loadError ? <ErrorState title="Competitions did not load" message={loadError} onRetry={() => void load()} /> : !competitions ? <SkeletonRows rows={5} label="Loading competitions" /> : !competitions.length
      ? <div className="card"><EmptyState icon={Medal} title="No competitions scheduled" action={<Link href="/arena" className="btn">Browse missions</Link>}>When an organizer opens one, it appears here. Any mission is good preparation.</EmptyState></div>
      : <div className="browse">
        <section aria-label="Competitions" className="card browse-list"><div className="browse-items"><div className="list">{competitions.map((item) => { const at = phase(item, now); return <button key={item.slug} type="button" className="row" aria-current={selected?.slug === item.slug ? "true" : undefined} onClick={() => { setSelected(item); setOffset(0); setLeaderboard(null); setEnrollment(null); setError(""); }}><span><strong>{item.title}</strong><small>{at.when}</small></span><Badge tone={at.tone}>{at.label}</Badge></button>; })}</div></div></section>
        {selected && state && <section aria-label="Competition details" className={s.stack}>
          <header className={s.contest}><div><h2>{selected.title}</h2><p>{formatDateTime(selected.opens_at)} to {formatDateTime(selected.closes_at)}</p></div>
            <div className="toolbar"><Link className="btn" href={`/arena/missions/${selected.mission_slug}`}>Open the mission<ArrowRight size={14} aria-hidden /></Link>
              {!enrollment && <button type="button" className="btn btn-primary" disabled={busy || !state.open} onClick={() => void enroll()}>{busy && <Spinner size={13} />}{state.open ? "Enroll" : "Enrollment closed"}</button>}</div></header>
          {error && <Notice tone="danger">{error}</Notice>}
          {enrollment && <Notice tone="success">You are enrolled as <strong>{enrollment.alias}</strong>. Only this alias appears in the rankings.</Notice>}
          <section className="card" aria-labelledby="ranking-title"><div className="card-head"><h3 id="ranking-title">Rankings</h3>{leaderboard && <span className="muted">{leaderboard.verified_count} verified of {leaderboard.enrolled_count} enrolled</span>}</div>
            {!leaderboard ? <SkeletonRows rows={4} label="Loading rankings" /> : leaderboard.rankings.length ? <div className="table-wrap"><table className="table"><thead><tr><th scope="col" className="num">Rank</th><th scope="col">Alias</th><th scope="col">Verified</th></tr></thead><tbody>{leaderboard.rankings.map((item) => <tr key={item.alias} data-me={item.alias === enrollment?.alias || undefined}><td className="num">{item.rank}</td><td className="strong">{item.alias}{item.alias === enrollment?.alias && <span className="muted"> (you)</span>}</td><td><time dateTime={item.verified_at}>{formatDateTime(item.verified_at)}</time></td></tr>)}</tbody></table></div>
              : <p className="card-pad muted">No qualifying solutions yet.</p>}
            {leaderboard && (offset > 0 || offset + pageSize < leaderboard.verified_count) && <nav className="pager" aria-label="Ranking pages"><button type="button" className="btn btn-sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}><ChevronLeft size={13} aria-hidden />Previous</button><button type="button" className="btn btn-sm" disabled={offset + pageSize >= leaderboard.verified_count} onClick={() => setOffset(offset + pageSize)}>Next<ChevronRight size={13} aria-hidden /></button></nav>}</section>
        </section>}
      </div>}
  </main>;
}
