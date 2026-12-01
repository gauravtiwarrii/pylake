export type FailureDiagnosis = {
  classification: string;
  evidence: Record<string, unknown>;
  explanation: string;
  retryable: boolean;
  repair_suggestion?: Record<string, unknown> | null;
};

export function FailureDiagnosisPanel({ diagnosis }: { diagnosis: FailureDiagnosis }) {
  const schemaDiff = diagnosis.evidence.schema_diff as Record<string, unknown> | undefined;
  const rowEvidence = diagnosis.evidence;
  return (
    <section aria-label="Failure diagnosis" className="mt-4 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">Diagnosis: {diagnosis.classification.replaceAll("_", " ")}</h4>
        <span aria-label={diagnosis.retryable ? "Retryable" : "Not retryable"}
          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${diagnosis.retryable ? "border-[color-mix(in_srgb,var(--warning,#f59e0b)_35%,transparent)] text-[var(--warning,#f59e0b)]" : "border-[color-mix(in_srgb,var(--danger)_35%,transparent)] text-[var(--danger)]"}`}>
          {diagnosis.retryable ? "Retryable" : "Not retryable"}
        </span>
      </div>
      <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{diagnosis.explanation}</p>
      {typeof diagnosis.evidence.error === "string" && (
        <div className="mt-3">
          <p className="text-xs font-semibold">Recorded error</p>
          <pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded-md border border-[var(--border)] bg-[var(--surface)] p-3 text-xs text-[var(--danger)]">{diagnosis.evidence.error}</pre>
        </div>
      )}
      {schemaDiff && (
        <div className="mt-3 space-y-2 text-xs">
          <p className="font-semibold">Recorded schema difference: {String(schemaDiff.table ?? "table")}</p>
          {(["added_columns", "removed_columns", "type_changes"] as const).map((key) => (
            <div key={key}><span className="font-medium">{key.replaceAll("_", " ")}: </span><code>{JSON.stringify(schemaDiff[key] ?? [])}</code></div>
          ))}
        </div>
      )}
      {typeof rowEvidence.previous_successful_rows === "number" && typeof rowEvidence.current_rows === "number" && (
        <p className="mt-3 text-xs">
          Rows: {rowEvidence.previous_successful_rows} previously, {rowEvidence.current_rows} now
          {typeof rowEvidence.deviation_percent === "number" ? ` (${rowEvidence.deviation_percent}% change)` : ""}
        </p>
      )}
      {diagnosis.repair_suggestion && (
        <div className="mt-4 rounded-md border border-[var(--border)] bg-[var(--surface)] p-3">
          <p className="text-xs font-semibold">Repair suggestion · draft only</p>
          <p className="mt-1 text-xs text-[var(--muted)]">Review this proposal before changing the pipeline. It has not been applied.</p>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap text-xs">{JSON.stringify(diagnosis.repair_suggestion, null, 2)}</pre>
        </div>
      )}
    </section>
  );
}

export function RepeatedFailuresIndicator({ repeated, consecutive_failures, classification }: {
  repeated: boolean;
  consecutive_failures: number;
  classification: string | null;
}) {
  if (!repeated) return null;
  return (
    <span aria-label={`${consecutive_failures} consecutive ${classification ?? "classified"} failures`}
      className="inline-flex items-center rounded-full border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--danger)]">
      Repeated failures · {consecutive_failures}
    </span>
  );
}
