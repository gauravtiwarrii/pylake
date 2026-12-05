"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { api } from "@/lib/api";
import styles from "../../../experience.module.css";

type PublicPassport = { display_name: string; basis: string; scope: string; verified_mission_count: number;
  expires_at: string; skill_coverage: { category: string; verified_missions: number; available_missions: number }[];
  evidence: { mission_slug: string; title: string; mission_version: number; skill_category: string; score: number; assisted: boolean }[] };

export default function PublicPassportPage() {
  const { token } = useParams<{ token: string }>();
  const [passport, setPassport] = useState<PublicPassport | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const result = await api<PublicPassport>(`/api/v1/arena/passport/public/${encodeURIComponent(token)}`);
      if (cancelled) return;
      setPassport(result.data ?? null);
      setError(result.error ?? "");
      setLoading(false);
    }, 0);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [token]);
  return <main className={styles.page}>
    <nav className={styles.nav}><Link href="/">PyLake</Link><Link href="/arena">Engineering Arena</Link></nav>
    <header><p className={styles.eyebrow}>SHARED ENGINEERING PASSPORT</p><h1>{passport?.display_name ?? "Engineering Passport"}</h1></header>
    {loading && <p role="status">Loading shared Passport…</p>}
    {error && <p role="alert" className={styles.alert}>{error}</p>}
    {passport && <>
      <section className={styles.card}><h2>{passport.verified_mission_count} verified {passport.verified_mission_count === 1 ? "mission" : "missions"}</h2><p>{passport.basis}</p><p className={styles.muted}>{passport.scope}</p><p className={styles.badge}>Share expires {new Date(passport.expires_at).toLocaleDateString()}</p></section>
      <section className={styles.card}><h2>Skill coverage</h2>{passport.skill_coverage.map(item => <div className={styles.row} key={item.category}><strong>{item.category}</strong><span>{item.verified_missions} / {item.available_missions} missions</span></div>)}</section>
      <section className={styles.card}><h2>Verified mission evidence</h2>{passport.evidence.length ? passport.evidence.map(item => <div className={styles.row} key={item.mission_slug}><div><strong>{item.title}</strong><small>{item.skill_category} · version {item.mission_version} · {item.assisted ? "assisted" : "independent"}</small></div><span>{item.score}%</span></div>) : <p>No verified missions yet.</p>}</section>
    </>}
  </main>;
}
