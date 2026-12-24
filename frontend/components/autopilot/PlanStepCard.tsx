import { CircleAlert } from "lucide-react";
import { StatusBadge } from "@/components/ui/feedback";
import { RiskBadge } from "./RiskBadge";
import type { PlanStep } from "./types";
import s from "./autopilot.module.css";

const text = (value: unknown) => value === null || value === undefined || value === "" ? "None" : typeof value === "object" ? JSON.stringify(value) : String(value);

/** Settings as a readable list. Anything nested keeps its exact JSON, because this is what gets approved. */
export function Settings({ values }: { values: Record<string, unknown> }) {
  const entries = Object.entries(values);
  if (!entries.length) return <p className="muted">No settings.</p>;
  return <dl className={s.settings}>{entries.map(([key, value]) => {
    const nested = value !== null && typeof value === "object" && JSON.stringify(value).length > 60;
    return <div key={key}><dt>{key}</dt><dd>{nested ? <pre tabIndex={0} aria-label={key}>{JSON.stringify(value, null, 2)}</pre> : text(value)}</dd></div>;
  })}</dl>;
}

export function PlanStepCard({ step }: { step: PlanStep }) {
  return <article className={s.step} aria-label={`Action ${step.step_order}`}>
    <header><span className={s.order} aria-hidden>{step.step_order}</span>
      <div><h3>{step.title}</h3><code>{step.action_key}</code></div>
      <span className="toolbar"><RiskBadge risk={step.risk_level} /><StatusBadge status={step.status} /></span></header>
    {step.rationale && <p>{step.rationale}</p>}
    {step.evidence_json?.length ? <ul className={s.evidence} aria-label="Evidence">{step.evidence_json.map((item, index) => <li key={`${item.source ?? "evidence"}-${index}`}>{item.source && <span>{item.source}:</span>} <em>{item.detail}</em></li>)}</ul> : null}
    {step.error_message && <p role="alert" className={s.failed}><CircleAlert size={14} aria-hidden />{step.error_message}</p>}
    <details open={step.preview_json || step.result_json ? undefined : true}><summary>Exact settings</summary><Settings values={step.arguments_json} /></details>
    {step.preview_json && <details open={!step.result_json}><summary>Preview</summary><Settings values={step.preview_json} /></details>}
    {step.result_json && <details open><summary>Result</summary><Settings values={step.result_json} /></details>}
  </article>;
}
