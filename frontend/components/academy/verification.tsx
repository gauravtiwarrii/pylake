"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BadgeCheck, CircleSlash } from "lucide-react";
import { ErrorState, SkeletonRows } from "@/components/ui/feedback";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { root } from "./types";
import s from "./academy.module.css";

type Credential = { curriculum_version: number; recipient: string; course: string; issued_at: string; status: string; id: string };

export function Verification({ id }: { id: string }) {
  const [record, setRecord] = useState<Credential>();
  const [problem, setProblem] = useState<{ message: string; missing: boolean; hidden?: boolean }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    void api<Credential>(root + "/verify/" + encodeURIComponent(id), { cache: "no-store" }).then((result) => {
      if (!live) return;
      setRecord(result.data);
      setProblem(result.error ? { message: result.status === 422 ? "This is not a PyLake credential identifier. Check the link or scan the code again." : result.error, missing: result.status === 404 || result.status === 422, hidden: result.status === 404 } : undefined);
    });
    return () => { live = false; };
  }, [id, attempt]);
  const revoked = record && record.status !== "Valid";
  return <main className={`page ${s.verify}`}>
    <h1 className="page-title">Certificate verification</h1>
    {problem ? <div className="card"><ErrorState title={problem.missing ? "No public record" : "The record did not load"} message={problem.message} onRetry={problem.missing ? undefined : () => { setProblem(undefined); setAttempt(attempt + 1); }} />
      {problem.hidden && <p className={s.why}>Certificates stay private until their owner turns on public verification. Ask the person who shared the link to check that setting.</p>}</div>
      : record ? <article className={`card ${s.certificate} ${s.record}`} data-revoked={revoked || undefined}>
        <header><h2>{revoked ? <CircleSlash size={18} aria-hidden /> : <BadgeCheck size={18} aria-hidden />}{record.status}</h2><span className="muted">Checked with PyLake Academy just now</span></header>
        <p className={s.recipient}>{record.recipient}</p>
        <p>{revoked ? "PyLake Academy withdrew this certificate for" : "completed the lessons, lab and assessment in"}</p>
        <p className={s.awarded}>{record.course}</p>
        <dl><div><dt>Issued</dt><dd>{formatDate(record.issued_at)}</dd></div><div><dt>Curriculum version</dt><dd>{record.curriculum_version}</dd></div><div><dt>Credential ID</dt><dd><code>{record.id}</code></dd></div></dl>
        <footer>The lab requires a published table that matches reference results. <Link className="link" href="/docs/certificates">How certificates work</Link></footer>
      </article> : <div className="card"><SkeletonRows rows={4} label="Checking credential" /></div>}
  </main>;
}
