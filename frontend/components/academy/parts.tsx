"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { plural } from "@/lib/format";
import type { Progress, Result } from "./types";
import s from "./academy.module.css";

/** Sends the learner back to this page after they sign in. */
const remember = () => window.sessionStorage.setItem("academy-return", window.location.pathname);

export function SignIn() {
  return <div className="toolbar">
    <Link className="btn btn-primary" href="/register" onClick={remember}>Create account</Link>
    <Link className="btn" href="/login" onClick={remember}>Sign in</Link>
  </div>;
}

export function Rows({ data, caption, notes }: { data: Pick<Result, "columns" | "rows">; caption?: string; notes?: Record<number, string> }) {
  if (!data.rows.length) return <p className="muted">The query returned no rows.</p>;
  const numeric = data.columns.map((_, index) => data.rows.some((row) => typeof row[index] === "number"));
  return <div className={`${s.rows} ${notes ? s.noted : ""}`} tabIndex={0} role="group" aria-label={caption ?? "Rows"}><table>
    <thead><tr>{data.columns.map((column, index) => <th key={column} scope="col" data-num={numeric[index] || undefined}>{column}</th>)}{notes && <td />}</tr></thead>
    <tbody>{data.rows.map((row, index) => <tr key={index} data-noted={notes?.[index] ? "" : undefined}>
      {row.map((cell, column) => <td key={column} data-num={numeric[column] || undefined}>{cell === null ? <span className={s.null}>NULL</span> : String(cell)}</td>)}
      {notes && <td className={s.note}>{notes[index]}</td>}</tr>)}</tbody>
  </table></div>;
}

export function CourseProgress({ progress, total, title }: { progress: Progress; total: number; title: string }) {
  const done = Object.keys(progress.lessons).length;
  return <div className={s.progress}>
    <span className="progress" role="progressbar" aria-label={`Lessons completed in ${title}`} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}><i style={{ width: `${total ? done / total * 100 : 0}%` }} /></span>
    <small>{done} of {plural(total, "lesson")}{progress.lab_passed ? ", lab verified" : ""}{progress.credential && !progress.credential.revoked ? ", certificate issued" : ""}</small>
  </div>;
}

/** Marks a finished step. The number stays while it is still open. */
export function StepMark({ done, number }: { done: boolean; number: number }) {
  return <span className={s.mark} data-done={done || undefined}>{done ? <><Check size={12} strokeWidth={2.6} aria-hidden /><span className="sr-status">Completed</span></> : <span aria-hidden>{number}</span>}</span>;
}
