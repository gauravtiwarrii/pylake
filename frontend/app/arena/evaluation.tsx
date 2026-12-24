import Link from "next/link";
import { ArrowRight, Check, CircleAlert, Play, X } from "lucide-react";
import { Badge, Spinner } from "@/components/ui/feedback";
import { formatDuration } from "@/lib/format";
import { ValueTable } from "./mission-brief";
import { Criteria } from "./mission-parts";
import type { AttemptReport, Evaluation, Mission } from "./types";
import s from "./workspace.module.css";

function verdict(result: Evaluation) {
  if (result.score !== null) return result.passed ? <Badge tone="success" icon={Check}>Verified</Badge> : <Badge tone="danger" icon={X}>{result.score} of 100</Badge>;
  if (result.mode === "tests") return result.passed ? <Badge tone="success" icon={Check}>Example passed</Badge> : <Badge tone="danger" icon={X}>Example failed</Badge>;
  return <Badge tone="info" icon={Play}>Public example</Badge>;
}
const progress: Record<string, string> = { QUEUED: "Waiting for a worker", STARTING: "Starting a clean environment", RUNNING: "Running your solution", EVALUATING: "Checking the result", PENDING: "Reconnecting to your evaluation" };

export function EvaluationPanel({ result, job, onCancel, report, reportBusy, onReport, next }: {
  result: Evaluation | null; job: string | null; onCancel: () => void; report: AttemptReport | null; reportBusy: boolean; onReport?: () => void; next?: Mission | null;
}) {
  return <section id="mission-result" className={s.result} aria-label="Evaluation result">
    <header><h2>Result</h2>{job === null && result && verdict(result)}{job === null && typeof result?.runtime_ms === "number" && <span className="muted">{formatDuration(result.runtime_ms)}</span>}
      {job !== null ? <button type="button" className="btn btn-sm" onClick={onCancel}>Cancel evaluation</button> : onReport && <button type="button" className="btn btn-sm btn-ghost" onClick={onReport} disabled={reportBusy}>{reportBusy && <Spinner size={12} />}View evaluation report</button>}</header>
    <div className={s.resultBody}>
      {job !== null ? <div className={s.running} role="status"><span className="progress" data-indeterminate><i /></span>{progress[job] ?? "Checking your solution"}</div>
        : !result ? <p className="muted">Run your code to see its output on the example rows. Nothing is graded until you submit.</p> : <>
          <p className={s.feedback} data-passed={result.passed ?? undefined}>{result.passed === false && <CircleAlert size={15} aria-hidden />}{result.feedback}</p>
          {result.score !== null && result.passed && next && <Link className="link" href={`/arena/missions/${next.slug}`}>Next mission: {next.title}<ArrowRight size={13} aria-hidden /></Link>}
          <Criteria values={result.criteria} />
          {result.rows?.length > 0 && <ValueTable label="Your output" columns={result.columns} rows={result.rows} />}
        </>}
      {report && <section className={s.report} aria-label="Mission evaluation report">
        <h3>{report.mission.title}</h3>
        <p>{report.assessment.passed ? "Verified completion" : "Needs another revision"}. {report.assessment.feedback}</p>
        <dl className="dl"><div><dt>Score</dt><dd>{report.assessment.score ?? 0} of 100</dd></div><div><dt>Reward</dt><dd>{report.xp_earned} XP earned</dd></div><div><dt>Recorded as</dt><dd>{report.assessment.assisted ? "Assisted" : "Independent"}</dd></div>
          <div><dt>Mission version</dt><dd>{report.mission.version}</dd></div><div><dt>Evaluator</dt><dd className="mono">{report.assessment.evaluator_version}</dd></div><div><dt>Evidence</dt><dd className="mono">{report.assessment.fingerprint.slice(0, 12)}</dd></div></dl>
        <Criteria values={report.assessment.criteria} />
      </section>}
    </div>
  </section>;
}
