"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import styles from "../experience.module.css";

type Evidence = { mission_slug: string; mission_version: number; title: string; skill_category: string; score: number; assisted: boolean; verified_at: string };
type Passport = { display_name: string; basis: string; scope: string; verified_mission_count: number;
  skill_coverage: { category: string; verified_missions: number; available_missions: number }[];
  pathways: { id: string; title: string; ready_for_practice: boolean }[]; evidence: Evidence[] };
type Share = { id: string; display_name: string; created_at: string; expires_at: string; revoked_at: string | null; active: boolean };

export default function EngineeringPassportPage() {
  const [passport, setPassport] = useState<Passport | null>(null);
  const [shares, setShares] = useState<Share[]>([]);
  const [name, setName] = useState("");
  const [days, setDays] = useState(30);
  const [consent, setConsent] = useState(false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const [profile, existing] = await Promise.all([
        api<Passport>("/api/v1/arena/passport"),
        api<{ shares: Share[] }>("/api/v1/arena/passport/shares"),
      ]);
      if (cancelled) return;
      setPassport(profile.data ?? null);
      setShares(existing.data?.shares ?? []);
      setError(profile.error ?? existing.error ?? "");
      setLoading(false);
    }, 0);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, []);

  async function createShare() {
    if (!consent || !name.trim() || busy) return;
    setBusy(true); setError(""); setLink("");
    const result = await api<Share & { token: string }>("/api/v1/arena/passport/shares", {
      method: "POST", body: JSON.stringify({ consent: true, display_name: name.trim(), expires_in_days: days }),
    });
    if (result.data) {
      setLink(`${window.location.origin}/arena/passport/public/${result.data.token}`);
      setConsent(false);
      const listing = await api<{ shares: Share[] }>("/api/v1/arena/passport/shares");
      if (listing.data) setShares(listing.data.shares);
      else setError(listing.error ?? "Link created, but the share list could not be refreshed.");
    } else setError(result.error ?? "Could not create a Passport link.");
    setBusy(false);
  }

  async function revokeShare(id: string) {
    if (!window.confirm("Revoke this public Passport link? Existing copies will stop working.")) return;
    setBusy(true); setError("");
    const result = await api<Share>(`/api/v1/arena/passport/shares/${id}/revoke`, { method: "POST" });
    if (result.data) {
      setShares(current => current.map(item => item.id === id ? result.data! : item));
      setLink("");
    } else setError(result.error ?? "Could not revoke this link.");
    setBusy(false);
  }

  return <main className={styles.page}>
    <nav className={styles.nav}><Link href="/arena">← Arena</Link><Link href="/arena/career">Pathways</Link><Link href="/arena/appeals">Assessment appeals</Link></nav>
    <header><p className={styles.eyebrow}>ENGINEERING ARENA</p><h1>Engineering Passport</h1><p className={styles.muted}>A shareable record of the missions you have actually passed.</p></header>
    {loading && <p role="status">Loading your Passport…</p>}
    {error && <p role="alert" className={styles.alert}>{error}</p>}
    {passport && <>
      <section className={styles.card}><h2>{passport.verified_mission_count} verified {passport.verified_mission_count === 1 ? "mission" : "missions"}</h2><p>{passport.basis}</p><p className={styles.muted}>{passport.scope}</p></section>
      <div className={styles.grid}>
        <section className={styles.card}><h2>Skill coverage</h2>{passport.skill_coverage.length ? passport.skill_coverage.map(item => <div className={styles.row} key={item.category}><strong>{item.category}</strong><span>{item.verified_missions} / {item.available_missions} missions</span></div>) : <p>No verified skill evidence yet.</p>}</section>
        <section className={styles.card}><h2>Practice pathways</h2>{passport.pathways.map(item => <div className={styles.row} key={item.id}><strong>{item.title}</strong><span>{item.ready_for_practice ? "Milestone met" : "In progress"}</span></div>)}</section>
      </div>
      <section className={styles.card}><h2>Verified work</h2>{passport.evidence.length ? passport.evidence.map(item => <div className={styles.row} key={item.mission_slug}><div><strong>{item.title}</strong><small>{item.skill_category} · version {item.mission_version} · {item.assisted ? "assisted" : "independent"}</small></div><span>{item.score}%</span></div>) : <p>Passing, versioned mission results will appear here.</p>}</section>
      <section className={styles.card}><h2>Share your Passport</h2><p className={styles.muted}>A public link reveals the display name and verified work shown above. It expires automatically and you can revoke it at any time. Your solution code, private tests, email, and account ID stay private.</p>
        <div className={styles.controls}><label>Public display name<input aria-label="Public display name" maxLength={80} value={name} onChange={event => setName(event.target.value)} /></label><label>Link duration<select aria-label="Link duration" value={days} onChange={event => setDays(Number(event.target.value))}><option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option></select></label></div>
        <label className={styles.consent}><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} /> I consent to making this Passport public through a time-limited link.</label>
        <button className={styles.button} disabled={!consent || !name.trim() || busy} onClick={() => void createShare()}>{busy ? "Working…" : "Create public link"}</button>
        {link && <div role="status"><p className={styles.success}>Link created. Copy it now; it will not appear in your share list later.</p><a className={styles.shareLink} href={link}>{link}</a><button className={styles.secondary} onClick={() => void navigator.clipboard.writeText(link)}>Copy link</button></div>}
      </section>
      <section className={styles.card}><h2>Your share links</h2>{shares.length ? shares.map(item => <div className={styles.row} key={item.id}><div><strong>{item.display_name}</strong><small>Expires {new Date(item.expires_at).toLocaleDateString()} · {item.active ? "Active" : item.revoked_at ? "Revoked" : "Expired"}</small></div>{item.active && <button className={styles.secondary} disabled={busy} onClick={() => void revokeShare(item.id)}>Revoke link</button>}</div>) : <p>No public links created.</p>}</section>
    </>}
  </main>;
}
