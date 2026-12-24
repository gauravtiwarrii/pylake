import { ChevronDown, Lightbulb } from "lucide-react";
import { Spinner } from "@/components/ui/feedback";
import { RiskBadge } from "./RiskBadge";
import type { Recommendation } from "./types";
import s from "./autopilot.module.css";

export function ProposedActionCard({ recommendation, busy = false, onAccept, onDismiss }: {
  recommendation: Recommendation; busy?: boolean; onAccept: () => void; onDismiss: () => void;
}) {
  return <details className={s.proposal}>
    <summary><Lightbulb size={15} aria-hidden /><span>{recommendation.title}</span><RiskBadge risk={recommendation.risk_level} /><ChevronDown size={14} aria-hidden /></summary>
    <div>
      <p>{recommendation.description}</p>
      {recommendation.evidence.length > 0 && <ul className={s.evidence} aria-label="Evidence">{recommendation.evidence.map((item, index) => <li key={`${item.source}-${index}`}><span>{item.source}:</span> <em>{item.detail}</em></li>)}</ul>}
      <p className="muted">{recommendation.expected_impact} Confidence is {recommendation.confidence.toLowerCase()}. Uses <code>{recommendation.proposed_action.tool}</code>.</p>
      <div className="toolbar">
        <button type="button" className="btn btn-sm" onClick={onAccept} disabled={busy}>{busy && <Spinner size={12} />}Create a draft plan</button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={onDismiss} disabled={busy}>Dismiss</button>
      </div>
    </div>
  </details>;
}
