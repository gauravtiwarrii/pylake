"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import styles from "./career.module.css";

type Requirement = { id: string; required: number; actual: number; remaining: number; met: boolean };
type Pathway = { id: string; title: string; role_focus: string; ready_for_practice: boolean; requirements: Requirement[] };
type CareerProgress = {
  basis: string; scope: string; verified_mission_count: number; available_mission_count: number;
  skill_coverage: { category: string; verified_missions: number; available_missions: number }[];
  pathways: Pathway[];
  next_mission: { slug: string; title: string; category: string } | null;
};

const labels: Record<string, string> = {
  easy_missions: "Easy missions", medium_missions: "Medium missions", unassisted_missions: "Independent missions",
  unassisted_medium_missions: "Independent Medium missions", skill_categories: "Skill categories",
};

export default function ArenaCareerPage() {
  const [progress, setProgress] = useState<CareerProgress | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const response = await api<CareerProgress>("/api/v1/arena/career");
      if (cancelled) return;
      setProgress(response.data ?? null);
      setError(response.error ?? "");
      setLoading(false);
    }, 0);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, []);
  return <main className={styles.page}>
    <nav><Link href="/arena">← Arena</Link><Link href="/arena/competitions">Competitions</Link></nav>
    <header><p className={styles.eyebrow}>ENGINEERING ARENA</p><h1>Practice pathways</h1><p>Track the skills you have demonstrated through versioned mission submissions.</p></header>
    {loading && <p role="status">Loading your evidence…</p>}
    {error && <p role="alert">{error}</p>}
    {progress && <>
      <section className={styles.summary}><strong>{progress.verified_mission_count} verified missions</strong><span>across {progress.available_mission_count} available missions</span><p>{progress.basis}</p><small>{progress.scope}</small></section>
      <section className={styles.grid} aria-label="Practice pathways">{progress.pathways.map((pathway) => <article key={pathway.id} className={styles.card}>
        <p className={styles.eyebrow}>{pathway.role_focus}</p><h2>{pathway.title}</h2><p>{pathway.ready_for_practice ? "Practice milestone met" : "Practice milestone in progress"}</p>
        <ul>{pathway.requirements.map((item) => <li key={item.id}><span>{labels[item.id] ?? item.id}</span><strong>{item.actual} / {item.required}</strong><small>{item.met ? "Met" : `${item.remaining} to go`}</small></li>)}</ul>
      </article>)}</section>
      <section className={styles.card}><h2>Skill coverage</h2>{progress.skill_coverage.map((item) => <p key={item.category}>{item.category}: {item.verified_missions} / {item.available_missions} missions</p>)}
        {progress.next_mission ? <p>Suggested next mission: <Link href="/arena">{progress.next_mission.title}</Link> ({progress.next_mission.category})</p> : <p>No unfinished published mission is available.</p>}
      </section>
    </>}
  </main>;
}
