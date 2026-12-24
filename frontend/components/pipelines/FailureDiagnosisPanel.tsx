export type FailureDiagnosis = {
  classification: string;
  evidence: Record<string, unknown>;
  explanation: string;
  retryable: boolean;
  repair_suggestion?: Record<string, unknown> | null;
};

export function FailureDiagnosisPanel({ diagnosis }: { diagnosis: FailureDiagnosis }) {
  const schemaDiff = diagnosis.evidence.schema_diff as Record<string, unknown> | undefined;
  const { error, previous_successful_rows: before, current_rows: now, deviation_percent: change } = diagnosis.evidence;
  return <section aria-label="Failure diagnosis" className="card-pad" style={{ display: "grid", gap: 10, borderBottom: "1px solid var(--border)" }}>
    <div className="toolbar"><h4 className="section-title" style={{ margin: 0 }}>Diagnosis: {diagnosis.classification.replaceAll("_", " ")}</h4>
      <span className="badge" data-tone={diagnosis.retryable ? "warning" : "danger"} aria-label={diagnosis.retryable ? "Retryable" : "Not retryable"}>{diagnosis.retryable ? "Retryable" : "Not retryable"}</span></div>
    <p className="muted">{diagnosis.explanation}</p>
    {typeof error === "string" && <div className="code-block"><pre style={{ color: "var(--danger)", whiteSpace: "pre-wrap" }}>{error}</pre></div>}
    {schemaDiff && <div style={{ display: "grid", gap: 4, fontSize: "0.8125rem" }}><strong>Recorded schema difference: {String(schemaDiff.table ?? "table")}</strong>
      {(["added_columns", "removed_columns", "type_changes"] as const).map((key) => <div key={key}><span className="muted">{key.replaceAll("_", " ")}: </span><code>{JSON.stringify(schemaDiff[key] ?? [])}</code></div>)}</div>}
    {typeof before === "number" && typeof now === "number" && <p>Rows: {before} previously, {now} now{typeof change === "number" ? ` (${change}% change)` : ""}</p>}
    {diagnosis.repair_suggestion && <details><summary className="link" style={{ cursor: "pointer" }}>Repair suggestion, draft only</summary><p className="muted" style={{ margin: "6px 0" }}>Review this proposal before changing the pipeline. It has not been applied.</p>
      <div className="code-block"><pre style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify(diagnosis.repair_suggestion, null, 2)}</pre></div></details>}
  </section>;
}

export function RepeatedFailuresIndicator({ repeated, consecutive_failures, classification }: { repeated: boolean; consecutive_failures: number; classification: string | null }) {
  if (!repeated) return null;
  return <span className="badge" data-tone="danger" aria-label={`${consecutive_failures} consecutive ${classification ?? "classified"} failures`}>Failed {consecutive_failures} times in a row</span>;
}
