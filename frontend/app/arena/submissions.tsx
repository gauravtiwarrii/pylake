"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { Badge, ErrorState, SkeletonRows } from "@/components/ui/feedback";
import type { SubmissionRecord } from "./types";
import s from "./workspace.module.css";

export function Submissions({ attemptId, revision }: { attemptId?: string; revision: string }) {
  const [items, setItems] = useState<SubmissionRecord[] | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!attemptId) return;
    let active = true;
    void api<{ submissions: SubmissionRecord[] }>(`/api/v1/arena/attempts/${attemptId}/submissions`).then((response) => { if (!active) return; setItems(response.data?.submissions ?? null); setError(response.error ?? ""); });
    return () => { active = false; };
  }, [attemptId, revision, retry]);
  if (!attemptId) return <p className="muted">Graded submissions for this mission appear here.</p>;
  if (error) return <ErrorState title="Submissions did not load" message={error} onRetry={() => setRetry(retry + 1)} />;
  if (!items) return <SkeletonRows rows={3} label="Loading submissions" />;
  return <div className={s.submissions}>{items.length ? <ol>{items.map((item) => <li key={item.id}><header><strong>Revision {item.revision}</strong><Badge tone={item.result.passed ? "success" : "danger"}>{item.result.passed ? "Passed" : "Not yet"}</Badge></header><p>{item.result.feedback}</p><small>{formatDateTime(item.created_at)}, {item.assisted ? "assisted" : "independent"}</small></li>)}</ol>
    : <p className="muted">Nothing graded in this attempt yet. Running code and tests does not count.</p>}
    {items.length > 0 && <p className="muted">Think a grade is wrong? <Link className="link" href="/arena/appeals">Ask for a review</Link>.</p>}</div>;
}
