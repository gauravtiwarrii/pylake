import type { ReactNode } from "react";
import { FileCheck2 } from "lucide-react";
import { EmptyState } from "@/components/ui/feedback";
import { plural } from "@/lib/format";
import s from "../arena.module.css";

export type Skill = { category: string; verified_missions: number; available_missions: number };
export type Evidence = { mission_slug: string; mission_version: number; title: string; skill_category: string; score: number; assisted: boolean; verified_at?: string };
export type PassportData = { display_name: string; basis: string; scope: string; verified_mission_count: number; skill_coverage: Skill[]; evidence: Evidence[] };

export function SkillCoverage({ skills }: { skills: Skill[] }) {
  return <ul className={s.skills}>{[...skills].sort((a, b) => b.verified_missions - a.verified_missions || b.available_missions - a.available_missions).map((item) => <li key={item.category}><span>{item.category}</span><span className="muted">{item.verified_missions} of {item.available_missions}</span>
    <span className="progress" aria-hidden><i style={{ width: `${item.available_missions ? item.verified_missions / item.available_missions * 100 : 0}%` }} /></span></li>)}</ul>;
}

/** The record itself, identical for its owner and for anyone holding a shared link. */
export function PassportRecord({ passport, aside }: { passport: PassportData; aside?: ReactNode }) {
  return <article className={`card ${s.passport}`}>
    <header><div><h2>{passport.display_name}</h2><p>{plural(passport.verified_mission_count, "verified mission")}</p></div>{aside}</header>
    <section aria-labelledby="passport-work"><h3 id="passport-work">Verified work</h3>
      {passport.evidence.length ? <table><thead><tr><th scope="col">Mission</th><th scope="col">Skill</th><th scope="col">Solved</th><th scope="col">Score</th></tr></thead><tbody>{passport.evidence.map((item) => <tr key={item.mission_slug}><td><strong>{item.title}</strong><small>Version {item.mission_version}</small></td><td>{item.skill_category}</td><td>{item.assisted ? "With hints" : "Independently"}</td><td>{item.score}%</td></tr>)}</tbody></table>
        : <EmptyState icon={FileCheck2} headingLevel={3} title="No verified missions yet">Passing a mission adds it here, with its version and score.</EmptyState>}</section>
    {passport.verified_mission_count > 0 && <section aria-labelledby="passport-skills"><h3 id="passport-skills">Skill coverage</h3><SkillCoverage skills={passport.skill_coverage.filter((item) => item.verified_missions > 0)} /></section>}
    <footer>{passport.basis} <span>{passport.scope}</span></footer>
  </article>;
}
