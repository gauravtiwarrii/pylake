"use client";

import { AlertTriangle, CircleAlert, Info, type LucideIcon } from "lucide-react";
import type { Tone } from "@/components/ui/feedback";

export type Severity = "BREAKING" | "WARNING" | "INFO";

const looks: Record<Severity, { tone: Tone; label: string; icon: LucideIcon }> = {
  BREAKING: { tone: "danger", label: "Breaking change", icon: CircleAlert },
  WARNING: { tone: "warning", label: "Warning", icon: AlertTriangle },
  INFO: { tone: "neutral", label: "Info", icon: Info },
};

export function SeverityBadge({ severity }: { severity: Severity }) {
  const look = looks[severity] ?? looks.INFO;
  return <span role="img" aria-label={`Severity: ${look.label}`} className="badge" data-tone={look.tone}><look.icon size={12} aria-hidden /><span className="sentence">{severity}</span></span>;
}
