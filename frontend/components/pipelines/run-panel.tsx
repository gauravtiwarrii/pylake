"use client";

import { useEffect, useState } from "react";
import { Ban } from "lucide-react";
import { api } from "@/lib/api";
import { formatDuration, formatDateTime, timeAgo } from "@/lib/format";
import { EmptyState, SkeletonRows, StatusBadge } from "@/components/ui/feedback";
import { FailureDiagnosisPanel, type FailureDiagnosis } from "./FailureDiagnosisPanel";
import type { Step } from "./graph-model";
import styles from "./studio.module.css";

export type Run = { id: string; status: "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELLED"; created_at: string; started_at: string | null; completed_at: string | null; duration_ms: number | null; error_message: string | null; schedule_id?: string | null };
export type StepRun = { id: string; pipeline_step_id: string; status: string; duration_ms: number | null; rows_processed: number | null; output_metadata_json: Record<string, unknown>; error_message: string | null };
export const isLive = (run?: { status: string } | null) => run?.status === "QUEUED" || run?.status === "RUNNING";

export function RunPanel({ workspaceId, runs, active, stepRuns, steps, canRun, cancelling, onSelect, onCancel, onStep }: {
  workspaceId: string; runs: Run[] | null; active: Run | null; stepRuns: StepRun[] | null; steps: Step[]; canRun: boolean; cancelling: boolean;
  onSelect: (run: Run) => void; onCancel: (run: Run) => void; onStep: (key: string) => void;
}) {
  const [diagnosis, setDiagnosis] = useState<{ run: string; value: FailureDiagnosis | null } | null>(null);
  const failedId = active?.status === "FAILED" ? active.id : null;
  useEffect(() => {
    if (!failedId) return;
    const controller = new AbortController();
    void api<FailureDiagnosis>(`/api/v1/workspaces/${workspaceId}/pipelines/runs/${failedId}/diagnosis`, { signal: controller.signal }).then((result) => { if (!controller.signal.aborted) setDiagnosis({ run: failedId, value: result.data ?? null }); });
    return () => controller.abort();
  }, [failedId, workspaceId]);
  const names = new Map(steps.map((step) => [step.id, step]));
  const order = (item: StepRun) => names.get(item.pipeline_step_id)?.execution_order ?? 999;
  return <>
    <div className={styles.listhead} style={{ minHeight: 40 }}><span className="toolbar">Runs{active && <StatusBadge status={active.status} />}</span>
      {active && isLive(active) && canRun && <button type="button" className="btn btn-sm" disabled={cancelling} onClick={() => onCancel(active)}><Ban size={13} aria-hidden />{cancelling ? "Cancelling…" : "Cancel run"}</button>}</div>
    {runs && !runs.length ? <EmptyState headingLevel={3} title="Not run yet">Each run is listed here with the result of every step.</EmptyState> : <div>
      <div className={styles.runlist}>{!runs ? <SkeletonRows rows={3} label="Loading runs" /> : runs.map((run) => <button key={run.id} type="button" aria-pressed={run.id === active?.id} onClick={() => onSelect(run)} title={formatDateTime(run.created_at)}>
        <StatusBadge status={run.status} /><span style={{ marginLeft: "auto" }}>{timeAgo(run.created_at)}{run.schedule_id ? ", scheduled" : ""}</span><span style={{ minWidth: 48, textAlign: "right" }}>{run.duration_ms === null ? "" : formatDuration(run.duration_ms)}</span></button>)}</div>
      <div className={styles.log}>
        {active?.error_message && !failedId && <p className="card-pad muted">{active.error_message}</p>}
        {failedId && diagnosis?.run === failedId && (diagnosis.value ? <FailureDiagnosisPanel diagnosis={diagnosis.value} /> : <p className="card-pad" style={{ color: "var(--danger)" }}>{active?.error_message ?? "This run failed."}</p>)}
        {!active ? null : !stepRuns ? <SkeletonRows rows={3} label="Loading step results" /> : !stepRuns.length ? <p className="card-pad muted" role="status">{active.status === "QUEUED" ? "Waiting for a worker to pick this up. After a quiet spell this can take up to 15 minutes." : "No steps were recorded for this run."}</p>
          : <table className="table"><thead><tr><th scope="col">Step</th><th scope="col">Result</th><th scope="col" className="num">Rows</th><th scope="col" className="num">Time</th></tr></thead><tbody>{[...stepRuns].sort((a, b) => order(a) - order(b)).map((item) => {
            const step = names.get(item.pipeline_step_id);
            return <tr key={item.id}><td className="strong">{step ? <button type="button" className="link" style={{ textAlign: "left" }} onClick={() => onStep(step.step_key)}>{step.name}</button> : "Removed step"}{item.error_message && <small style={{ display: "block", color: "var(--danger)", whiteSpace: "normal", fontWeight: 400 }}>{item.error_message}</small>}</td>
              <td><StatusBadge status={item.status} /></td><td className="num">{item.rows_processed?.toLocaleString() ?? "–"}</td><td className="num">{item.duration_ms === null ? "–" : formatDuration(item.duration_ms)}</td></tr>;
          })}</tbody></table>}
      </div>
    </div>}
  </>;
}
