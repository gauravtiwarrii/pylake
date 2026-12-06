"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import styles from "../experience.module.css";

type Submission = { id: string; mission_title: string; mission_version: number; score: number | null;
  passed: boolean | null; evaluated_at: string; appeal_id: string | null };
type Appeal = { id: string; submission_id: string; reason: string; created_at: string; status: "OPEN" | "UPHELD" | "DENIED";
  decision: { outcome: "UPHELD" | "DENIED"; rationale: string; reviewed_at: string } | null; grading_evidence_unchanged: boolean };

export default function ArenaAppealsPage() {
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [submissionTotal, setSubmissionTotal] = useState(0);
  const [appeals, setAppeals] = useState<Appeal[]>([]);
  const [reviews, setReviews] = useState<Appeal[] | null>(null);
  const [selected, setSelected] = useState("");
  const [reason, setReason] = useState("");
  const [reviewRationale, setReviewRationale] = useState("");
  const [reviewDecision, setReviewDecision] = useState<"UPHELD" | "DENIED">("DENIED");
  const [reviewId, setReviewId] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function refresh() {
    const [graded, mine, queue] = await Promise.all([
      api<{ submissions: Submission[]; total: number }>("/api/v1/arena/appeals/eligible?limit=50"),
      api<{ appeals: Appeal[] }>("/api/v1/arena/appeals"),
      api<{ appeals: Appeal[] }>("/api/v1/arena/appeals/reviews"),
    ]);
    setSubmissions(graded.data?.submissions ?? []);
    setSubmissionTotal(graded.data?.total ?? 0);
    setAppeals(mine.data?.appeals ?? []);
    setReviews(queue.data?.appeals ?? null);
    setError(graded.error ?? mine.error ?? (queue.status !== 403 ? queue.error : undefined) ?? "");
    setLoading(false);
  }

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function fileAppeal() {
    if (!selected || reason.trim().length < 20 || busy) return;
    setBusy(true); setError(""); setNotice("");
    const result = await api<Appeal>("/api/v1/arena/appeals", {
      method: "POST", body: JSON.stringify({ submission_id: selected, reason: reason.trim() }),
    });
    if (result.data) {
      setSelected(""); setReason(""); setNotice("Assessment appeal filed. Your original grade remains unchanged while it is reviewed.");
      await refresh();
    } else setError(result.error ?? "Could not file the appeal.");
    setBusy(false);
  }

  async function decide() {
    if (!reviewId || reviewRationale.trim().length < 20 || busy) return;
    setBusy(true); setError(""); setNotice("");
    const result = await api<Appeal>(`/api/v1/arena/appeals/${reviewId}/decision`, {
      method: "POST", body: JSON.stringify({ decision: reviewDecision, rationale: reviewRationale.trim() }),
    });
    if (result.data) {
      setReviewId(""); setReviewRationale(""); setNotice("Decision recorded. The original grading evidence was preserved.");
      await refresh();
    } else setError(result.error ?? "Could not record the decision.");
    setBusy(false);
  }

  async function loadOlderSubmissions() {
    setBusy(true); setError("");
    const result = await api<{ submissions: Submission[]; total: number }>(
      `/api/v1/arena/appeals/eligible?limit=50&offset=${submissions.length}`);
    if (result.data) {
      setSubmissions(current => [...current, ...result.data!.submissions]);
      setSubmissionTotal(result.data.total);
    } else setError(result.error ?? "Could not load older submissions.");
    setBusy(false);
  }

  const available = submissions.filter(item => !item.appeal_id);
  return <main className={styles.page}>
    <nav className={styles.nav}><Link href="/arena">← Arena</Link><Link href="/arena/passport">Engineering Passport</Link></nav>
    <header><p className={styles.eyebrow}>ENGINEERING ARENA</p><h1>Assessment appeals</h1><p className={styles.muted}>Ask an independent reviewer to examine a graded submission. A decision is recorded separately from your original result.</p></header>
    {loading && <p role="status">Loading assessment records…</p>}
    {error && <p role="alert" className={styles.alert}>{error}</p>}
    {notice && <p role="status" className={styles.success}>{notice}</p>}
    {!loading && <>
      <section className={styles.card}><h2>File an appeal</h2>{available.length ? <div className={styles.form}>
        <div className={styles.controls}><label>Graded submission<select aria-label="Graded submission" value={selected} onChange={event => setSelected(event.target.value)}><option value="">Select a submission</option>{available.map(item => <option key={item.id} value={item.id}>{item.mission_title} · version {item.mission_version} · {item.score ?? "unscored"}%</option>)}</select></label></div>
        <label htmlFor="appeal-reason">Explain the grading concern</label><textarea id="appeal-reason" maxLength={2000} value={reason} onChange={event => setReason(event.target.value)} placeholder="Describe the expected behavior and why this result needs review." />
        <p className={styles.muted}>The reviewer sees your reason and submission reference. Your score and XP do not change automatically.</p>
        <button className={styles.button} disabled={!selected || reason.trim().length < 20 || busy} onClick={() => void fileAppeal()}>File appeal</button>
      </div> : <p>No unappealed graded submission is available in the loaded results.</p>}{submissions.length < submissionTotal && <button className={styles.secondary} disabled={busy} onClick={() => void loadOlderSubmissions()}>Load older submissions</button>}</section>
      <section className={styles.card}><h2>Your appeals</h2>{appeals.length ? appeals.map(item => <div className={styles.row} key={item.id}><div><strong>{submissions.find(submission => submission.id === item.submission_id)?.mission_title ?? "Graded submission"}</strong><small>Filed {new Date(item.created_at).toLocaleDateString()} · {item.status}</small><p>{item.reason}</p>{item.decision && <p><strong>Reviewer rationale:</strong> {item.decision.rationale}</p>}</div></div>) : <p>No assessment appeals filed.</p>}</section>
      {reviews !== null && <section className={styles.card}><h2>Independent review queue</h2>{reviews.length ? <><div className={styles.controls}><label>Appeal to review<select aria-label="Appeal to review" value={reviewId} onChange={event => setReviewId(event.target.value)}><option value="">Select an appeal</option>{reviews.map(item => <option key={item.id} value={item.id}>{item.id.slice(0, 8)} · {new Date(item.created_at).toLocaleDateString()}</option>)}</select></label><label>Decision<select aria-label="Appeal decision" value={reviewDecision} onChange={event => setReviewDecision(event.target.value as "UPHELD" | "DENIED")}><option value="DENIED">Deny</option><option value="UPHELD">Uphold for remediation</option></select></label></div>
        {reviewId && <p>{reviews.find(item => item.id === reviewId)?.reason}</p>}
        <div className={styles.form}><label htmlFor="review-rationale">Review rationale</label><textarea id="review-rationale" maxLength={2000} value={reviewRationale} onChange={event => setReviewRationale(event.target.value)} /><p className={styles.muted}>A decision does not rewrite grading evidence. Upholding an appeal requires a separate remediation process.</p><button className={styles.button} disabled={!reviewId || reviewRationale.trim().length < 20 || busy} onClick={() => void decide()}>Record decision</button></div>
      </> : <p>No appeals await your review.</p>}</section>}
    </>}
  </main>;
}
