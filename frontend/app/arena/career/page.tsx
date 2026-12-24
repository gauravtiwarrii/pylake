"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { api } from "@/lib/api";
import { plural } from "@/lib/format";
import { Badge, ErrorState, SkeletonRows } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { SkillCoverage, type Skill } from "../passport/record";
import s from "../arena.module.css";

type Requirement = { id: string; required: number; actual: number; remaining: number; met: boolean };
type Pathway = { id: string; title: string; role_focus: string; ready_for_practice: boolean; requirements: Requirement[] };
type CareerProgress = {
  basis: string; scope: string; verified_mission_count: number; available_mission_count: number;
  skill_coverage: Skill[]; pathways: Pathway[]; next_mission: { slug: string; title: string; category: string } | null;
};
const labels: Record<string, string> = {
  easy_missions: "Entry missions", medium_missions: "Intermediate missions", unassisted_missions: "Solved without hints",
  unassisted_medium_missions: "Intermediate, without hints", skill_categories: "Different skills",
};

export default function ArenaCareerPage() {
  const [progress, setProgress] = useState<CareerProgress | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      const response = await api<CareerProgress>("/api/v1/arena/career");
      if (!active) return;
      setProgress(response.data ?? null);
      setError(response.error ?? "");
    }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [retry]);
  return <main className="page">
    <PageHeader title="Career paths" description="Three practice paths, from first queries to work that crosses the whole platform. Only missions you have passed count." />
    {error ? <ErrorState title="Your progress did not load" message={error} onRetry={() => { setError(""); setRetry(retry + 1); }} /> : !progress ? <SkeletonRows rows={6} label="Loading your progress" /> : <>
      <section aria-label="Practice pathways" className={s.paths}>{progress.pathways.map((pathway) => {
        const met = pathway.requirements.filter((item) => item.met).length;
        return <article key={pathway.id} className="card">
          <header><div><h2>{pathway.title}</h2><p>{pathway.role_focus}</p></div>{pathway.ready_for_practice ? <Badge tone="success" icon={Check}>Reached</Badge> : <span className="muted">{met} of {pathway.requirements.length}</span>}</header>
          <ul>{pathway.requirements.map((item) => <li key={item.id} data-met={item.met || undefined}><span>{labels[item.id] ?? item.id.replaceAll("_", " ")}</span><strong>{item.actual}<small> of {item.required}</small></strong>
            <span className="progress" aria-hidden><i style={{ width: `${Math.min(100, item.actual / item.required * 100)}%` }} /></span><small>{item.met ? "Met" : `${item.remaining} to go`}</small></li>)}</ul>
        </article>;
      })}</section>
      {progress.next_mission && <Link href={`/arena/missions/${progress.next_mission.slug}`} className={`card ${s.nextMission}`}><span><small>Suggested next</small><strong>{progress.next_mission.title}</strong></span><span className="muted">{progress.next_mission.category}</span><em>Open mission<ArrowRight size={14} aria-hidden /></em></Link>}
      <section className="section" aria-labelledby="career-skills"><div className="section-head"><h2 id="career-skills" className="section-title">Skill coverage</h2><span className="section-note"><strong>{plural(progress.verified_mission_count, "verified mission")}</strong> across {progress.available_mission_count} available</span></div>
        <div className="card"><SkillCoverage skills={progress.skill_coverage} /></div></section>
      <p className={s.basis}>{progress.basis} <span>{progress.scope}</span></p>
    </>}
  </main>;
}
