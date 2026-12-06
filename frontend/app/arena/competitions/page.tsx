"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import styles from "./competitions.module.css";

type Competition = {
  slug: string;
  title: string;
  mission_slug: string;
  mission_version: number;
  opens_at: string;
  closes_at: string;
};
type Ranking = { rank: number; alias: string; verified_at: string };
type Leaderboard = {
  enrolled_count: number;
  verified_count: number;
  rankings: Ranking[];
};
type Enrollment = { alias: string; enrolled_at: string };

export default function ArenaCompetitionsPage() {
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selected, setSelected] = useState<Competition | null>(null);
  const [leaderboard, setLeaderboard] = useState<Leaderboard | null>(null);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [offset, setOffset] = useState(0);
  const [clock, setClock] = useState<number | null>(null);

  const loadCompetitions = useCallback(async () => {
    setLoading(true);
    const response = await api<{ competitions: Competition[] }>("/api/v1/arena/competitions?limit=100");
    if (response.data) {
      setCompetitions(response.data.competitions);
      setSelected((previous) => response.data!.competitions.find((item) => item.slug === previous?.slug)
        ?? response.data!.competitions[0] ?? null);
      setError("");
    } else setError(response.error ?? "Could not load competitions.");
    setLoading(false);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { setClock(Date.now()); void loadCompetitions(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadCompetitions]);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    const load = async () => {
      const [ranks, mine] = await Promise.all([
        api<Leaderboard>(`/api/v1/arena/competitions/${selected.slug}/leaderboard?limit=50&offset=${offset}`),
        api<Enrollment>(`/api/v1/arena/competitions/${selected.slug}/me`),
      ]);
      if (cancelled) return;
      setLeaderboard(ranks.data ?? null);
      setEnrollment(mine.data ?? null);
      if (ranks.error) setError(ranks.error);
    };
    void load();
    return () => { cancelled = true; };
  }, [selected, offset]);

  const enroll = async () => {
    if (!selected || busy) return;
    setBusy(true);
    const response = await api<Enrollment>(`/api/v1/arena/competitions/${selected.slug}/enrollment`, { method: "POST" });
    if (response.data) { setEnrollment(response.data); setError(""); }
    else setError(response.error ?? "Could not enroll.");
    setBusy(false);
  };

  const closed = selected && clock !== null ? new Date(selected.closes_at).getTime() <= clock : false;
  return <main className={styles.page}>
    <nav className={styles.nav}><Link href="/arena">← Arena</Link><Link href="/academy">Academy</Link></nav>
    <header><p className={styles.eyebrow}>ENGINEERING ARENA</p><h1>Verified competitions</h1><p>Rankings show passing, independent submissions for the selected mission version during its competition window.</p></header>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {loading ? <p role="status">Loading competitions…</p> : competitions.length === 0
      ? <section className={styles.empty}><h2>No competitions scheduled</h2><p>Available competitions will appear here after an organizer creates one.</p><button onClick={() => void loadCompetitions()}>Refresh</button></section>
      : <div className={styles.grid}>
        <section aria-label="Competitions" className={styles.list}>
          {competitions.map((item) => <button key={item.slug} onClick={() => { setSelected(item); setOffset(0); setLeaderboard(null); setEnrollment(null); setError(""); }} aria-current={selected?.slug === item.slug ? "true" : undefined}>
            <strong>{item.title}</strong><span>{item.mission_slug} · v{item.mission_version}</span><small>Closes {new Date(item.closes_at).toLocaleString()}</small>
          </button>)}
        </section>
        {selected && <section className={styles.details} aria-label="Competition details">
          <h2>{selected.title}</h2>
          <p>Mission <strong>{selected.mission_slug}</strong>, version {selected.mission_version}</p>
          <p>Opens {new Date(selected.opens_at).toLocaleString()} · Closes {new Date(selected.closes_at).toLocaleString()}</p>
          {enrollment ? <p>Your competition alias: <strong>{enrollment.alias}</strong></p>
            : <button disabled={busy || clock === null || closed} onClick={() => void enroll()}>{closed ? "Enrollment closed" : busy ? "Enrolling…" : "Enroll"}</button>}
          {leaderboard ? <>
            <h3>Verified results</h3>
            <p>{leaderboard.verified_count} verified of {leaderboard.enrolled_count} enrolled</p>
            {leaderboard.rankings.length ? <ol start={offset + 1} className={styles.rankings}>{leaderboard.rankings.map((item) => <li key={item.alias}><span>{item.rank}. {item.alias}</span><time dateTime={item.verified_at}>{new Date(item.verified_at).toLocaleString()}</time></li>)}</ol>
              : <p>No qualifying submissions yet.</p>}
            {(offset > 0 || offset + 50 < leaderboard.verified_count) && <div className={styles.paging}><button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 50))}>Previous</button><button disabled={offset + 50 >= leaderboard.verified_count} onClick={() => setOffset(offset + 50)}>Next</button></div>}
          </> : <p role="status">Loading verified results…</p>}
          <Link href="/arena">Work on Arena missions</Link>
        </section>}
      </div>}
  </main>;
}
