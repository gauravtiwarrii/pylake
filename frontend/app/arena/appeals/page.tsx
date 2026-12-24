"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { ErrorState, Notice, SkeletonRows, Spinner, StatusBadge } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import s from "../arena.module.css";

type Submission = { id: string; mission_title: string; mission_version: number; score: number | null; passed: boolean | null; evaluated_at: string; appeal_id: string | null };
type Appeal = {
  id: string; submission_id: string; reason: string; created_at: string; status: "OPEN" | "UPHELD" | "DENIED";
  decision: { outcome: "UPHELD" | "DENIED"; rationale: string; reviewed_at: string } | null; grading_evidence_unchanged: boolean;
};
const shortest = 20;

export default function ArenaAppealsPage() {
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [total, setTotal] = useState(0);
  const [appeals, setAppeals] = useState<Appeal[]>([]);
  const [reviews, setReviews] = useState<Appeal[] | null>(null);
  const [selected, setSelected] = useState("");
  const [reason, setReason] = useState("");
  const [reviewId, setReviewId] = useState("");
  const [decision, setDecision] = useState<"UPHELD" | "DENIED">("DENIED");
  const [rationale, setRationale] = useState("");
  const [busy, setBusy] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    const [graded, mine, queue] = await Promise.all([api<{ submissions: Submission[]; total: number }>("/api/v1/arena/appeals/eligible?limit=50"), api<{ appeals: Appeal[] }>("/api/v1/arena/appeals"), api<{ appeals: Appeal[] }>("/api/v1/arena/appeals/reviews")]);
    setSubmissions(graded.data?.submissions ?? []);
    setTotal(graded.data?.total ?? 0);
    setAppeals(mine.data?.appeals ?? []);
    setReviews(queue.data?.appeals ?? null);
    setError(graded.error ?? mine.error ?? (queue.status !== 403 ? queue.error : undefined) ?? "");
    setLoaded(true);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  async function file(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || reason.trim().length < shortest || busy) return;
    setBusy("file"); setError(""); setNotice("");
    const result = await api<Appeal>("/api/v1/arena/appeals", { method: "POST", body: JSON.stringify({ submission_id: selected, reason: reason.trim() }) });
    if (result.data) { setSelected(""); setReason(""); await refresh(); setNotice("Appeal filed. Your grade stays as it is while someone else reviews it."); } else setError(result.error ?? "The appeal was not filed.");
    setBusy("");
  }
  async function decide(event: React.FormEvent) {
    event.preventDefault();
    if (!reviewId || rationale.trim().length < shortest || busy) return;
    setBusy("decide"); setError(""); setNotice("");
    const result = await api<Appeal>(`/api/v1/arena/appeals/${reviewId}/decision`, { method: "POST", body: JSON.stringify({ decision, rationale: rationale.trim() }) });
    if (result.data) { setReviewId(""); setRationale(""); await refresh(); setNotice("Decision recorded. The original grading evidence is unchanged."); } else setError(result.error ?? "The decision was not recorded.");
    setBusy("");
  }
  async function older() {
    setBusy("older"); setError("");
    const result = await api<{ submissions: Submission[]; total: number }>(`/api/v1/arena/appeals/eligible?limit=50&offset=${submissions.length}`);
    if (result.data) { const more = result.data; setSubmissions((all) => [...all, ...more.submissions]); setTotal(more.total); } else setError(result.error ?? "Older submissions did not load.");
    setBusy("");
  }
  const available = submissions.filter((item) => !item.appeal_id);
  const failed = !!error && !submissions.length && !appeals.length && reviews === null;
  const reviewing = reviews?.find((item) => item.id === reviewId);

  return <main className="page">
    <PageHeader title="Appeals" description="Think a mission was graded wrongly? Someone who was not involved will look at it. Their decision is recorded beside the original result, which never changes." />
    {!loaded ? <SkeletonRows rows={5} label="Loading appeals" /> : <div className={s.sideBySide}>
      <div className={s.stack}>
        {notice && <Notice tone="success" live>{notice}</Notice>}
        {failed ? <ErrorState title="Appeals did not load" message={error} onRetry={() => { setLoaded(false); void refresh(); }} /> : error && <Notice tone="danger">{error}</Notice>}
        <section className="card" aria-labelledby="mine-title"><div className="card-head"><h2 id="mine-title">Your appeals</h2></div>
          {appeals.length ? <ul className="list">{appeals.map((item) => <li key={item.id} className={s.appeal}><header><div><strong>{submissions.find((submission) => submission.id === item.submission_id)?.mission_title ?? "Graded submission"}</strong><small>Filed {formatDate(item.created_at)}</small></div><StatusBadge status={item.status} /></header><p>{item.reason}</p>
            {item.decision && <blockquote><strong>Reviewer, {formatDate(item.decision.reviewed_at)}</strong>{item.decision.rationale}</blockquote>}</li>)}</ul> : <p className="card-pad muted">You have not filed any appeals.</p>}</section>
        {reviews !== null && <section className="card" aria-labelledby="queue-title"><div className="card-head"><h2 id="queue-title">Review queue</h2><span className="muted">{reviews.length} waiting</span></div>
          {reviews.length ? <form className={s.form} onSubmit={decide}>
            <div className="form-grid"><label className="field"><span>Appeal to review</span><select className="input" value={reviewId} onChange={(event) => setReviewId(event.target.value)}><option value="">Choose an appeal</option>{reviews.map((item) => <option key={item.id} value={item.id}>{item.id.slice(0, 8)}, filed {formatDate(item.created_at)}</option>)}</select></label>
              <label className="field"><span>Appeal decision</span><select className="input" value={decision} onChange={(event) => setDecision(event.target.value as "UPHELD" | "DENIED")}><option value="DENIED">Deny</option><option value="UPHELD">Uphold, to be put right separately</option></select></label></div>
            {reviewing && <p>{reviewing.reason}</p>}
            <label className="field"><span>Review rationale</span><textarea className="input" maxLength={2000} value={rationale} onChange={(event) => setRationale(event.target.value)} /><span className="field-hint">At least {shortest} characters. The learner can read it.</span></label>
            <button type="submit" className="btn btn-primary" disabled={!reviewId || rationale.trim().length < shortest || !!busy}>{busy === "decide" && <Spinner size={13} />}Record decision</button>
          </form> : <p className="card-pad muted">Nothing is waiting for your review.</p>}</section>}
      </div>
      <section className="card" aria-labelledby="file-title"><div className="card-head"><h2 id="file-title">File an appeal</h2></div>
        {available.length ? <form className={s.form} onSubmit={file}>
          <label className="field"><span>Graded submission</span><select className="input" value={selected} onChange={(event) => setSelected(event.target.value)}><option value="">Choose a submission</option>{available.map((item) => <option key={item.id} value={item.id}>{item.mission_title}, {item.score === null ? "not scored" : `${item.score}%`}, {formatDate(item.evaluated_at)}</option>)}</select></label>
          <label className="field"><span>What looks wrong</span><textarea className="input" maxLength={2000} rows={5} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Describe the result you expected and why" /><span className="field-hint">At least {shortest} characters. The reviewer sees this and the submission reference.</span></label>
          <button type="submit" className="btn btn-primary" disabled={!selected || reason.trim().length < shortest || !!busy}>{busy === "file" && <Spinner size={13} />}File appeal</button>
        </form> : <p className="card-pad muted">{failed ? "Your graded submissions are unavailable right now." : submissions.length ? "You have already appealed every graded submission." : "Graded submissions appear here after you submit a mission."}</p>}
        {submissions.length < total && <div className="pager"><span>{submissions.length} of {total}</span><button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => void older()}>Load older submissions</button></div>}
      </section>
    </div>}
  </main>;
}
