"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Flag, Lightbulb, Sparkles } from "lucide-react";
import { api } from "@/lib/api";
import { Spinner } from "@/components/ui/feedback";
import type { ArenaAttempt, MentorReply } from "./types";
import s from "./workspace.module.css";

/** Hints, the mentor and giving up. Everything here is recorded, so the page says so first. */
export function MissionHelp({ attempt, busy, onAttempt, onError, onSurrender }: {
  attempt: ArenaAttempt | null; busy: boolean; onAttempt: (attempt: ArenaAttempt) => void; onError: (message: string) => void; onSurrender: () => void;
}) {
  const [hints, setHints] = useState<Record<number, string>>({});
  const [mentor, setMentor] = useState<MentorReply | null>(null);
  const [waiting, setWaiting] = useState("");
  if (!attempt) return <p className="muted">Start the mission to unlock hints and the mentor.</p>;
  const finished = attempt.status !== "IN_PROGRESS";
  const level = attempt.hint_level ?? 0;
  const path = `/api/v1/arena/attempts/${attempt.id}`;

  async function reveal(wanted: number) {
    setWaiting("hint");
    const response = await api<{ level: number; hint: string }>(`${path}/hints`, { method: "POST", body: JSON.stringify({ level: wanted }) });
    setWaiting("");
    if (!response.data) { onError(response.error ?? "That hint is unavailable."); return; }
    const { hint } = response.data;
    setHints((all) => ({ ...all, [wanted]: hint }));
    if (wanted > level) onAttempt({ ...attempt!, hint_level: wanted });
  }
  async function ask() {
    setWaiting("mentor");
    const response = await api<MentorReply>(`${path}/mentor`, { method: "POST", body: JSON.stringify({ mode: "next_step" }) });
    setWaiting("");
    if (response.data) setMentor(response.data); else onError(response.error ?? "The mentor is unavailable.");
  }
  const seen = Array.from({ length: Math.min(level, 4) }, (_, index) => index + 1);

  return <div className={s.help}>
    <section><h2>Hints</h2><p className="muted">Each one says a little more. Using a hint or the mentor records your solution as assisted.</p>
      {seen.length > 0 && <ol>{seen.map((number) => <li key={number}><strong>Hint {number}</strong>{hints[number] ? <p>{hints[number]}</p> : <button type="button" className="link" disabled={!!waiting} onClick={() => void reveal(number)}>Read it again</button>}</li>)}</ol>}
      {hints[5] && <div className={s.explanation}><strong>Full explanation</strong><p>{hints[5]}</p></div>}
      <div className="toolbar">
        {!finished && <button type="button" className="btn" disabled={busy || !!waiting || level >= 4} onClick={() => void reveal(level + 1)}>{waiting === "hint" ? <Spinner size={13} /> : <Lightbulb size={14} aria-hidden />}{level >= 4 ? "All hints used" : `Reveal hint ${level + 1} of 4`}</button>}
        {finished && !hints[5] && <button type="button" className="btn" disabled={!!waiting} onClick={() => void reveal(5)}>{waiting === "hint" ? <Spinner size={13} /> : <Lightbulb size={14} aria-hidden />}Reveal full explanation</button>}
      </div></section>
    <section><h2>Mentor</h2><p className="muted">Suggests one next step and a lesson that covers it. It never writes the solution.</p>
      {mentor && <div className={s.mentor} data-ai={mentor.source === "ai" || undefined}><strong>{mentor.source === "ai" ? "Mentor" : "Course guide"}</strong><p>{mentor.explanation}</p><p>{mentor.question}</p>
        <Link className="link" href={`/academy/courses/${mentor.academy.course_slug}/lessons/${mentor.academy.lesson_slug}`}>Read {mentor.academy.lesson_title}<ArrowUpRight size={13} aria-hidden /></Link></div>}
      <div className="toolbar"><button type="button" className="btn btn-ai" disabled={busy || !!waiting} onClick={() => void ask()}>{waiting === "mentor" ? <Spinner size={13} /> : <Sparkles size={14} aria-hidden />}Ask mentor</button></div></section>
    {!finished && <section><h2>Give up</h2><p className="muted">Ends this attempt and unlocks the full explanation. You can start a new attempt, and it will count as assisted.</p>
      <div className="toolbar"><button type="button" className="btn btn-danger" disabled={busy} onClick={onSurrender}><Flag size={14} aria-hidden />Surrender</button></div></section>}
  </div>;
}
