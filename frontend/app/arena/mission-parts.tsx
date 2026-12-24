import { Check, X } from "lucide-react";
import { statusLook, Badge } from "@/components/ui/feedback";
import { sentence } from "./types";
import s from "./arena.module.css";

/** Difficulty as depth: the harder the mission, the more layers it reaches. */
export function Depth({ rank, label }: { rank: number; label: string }) {
  return <span className={s.depth}><span aria-hidden>{[1, 2, 3, 4].map((layer) => <i key={layer} data-on={layer <= rank || undefined} />)}</span>{label}</span>;
}

export function AttemptBadge({ status }: { status: string }) {
  if (status === "COMPLETED") return <Badge tone="success" icon={Check}>Cleared</Badge>;
  if (status === "IN_PROGRESS") return <Badge tone="info">In progress</Badge>;
  if (status === "SURRENDERED") return <Badge>Surrendered</Badge>;
  return <Badge>{statusLook(status).label}</Badge>;
}

export function Criteria({ values }: { values: Record<string, boolean> }) {
  const entries = Object.entries(values);
  if (!entries.length) return null;
  return <ul className={s.criteria} aria-label="Checks">{entries.map(([name, passed]) => <li key={name} data-passed={passed}>
    {passed ? <Check size={14} aria-label="Passed:" /> : <X size={14} aria-label="Failed:" />}{sentence(name)}</li>)}</ul>;
}
