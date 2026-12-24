import { Badge, type Tone } from "@/components/ui/feedback";
import type { RiskLevel } from "./types";

const tones: Record<RiskLevel, Tone> = { LOW: "neutral", MEDIUM: "warning", HIGH: "danger" };

export function RiskBadge({ risk }: { risk: RiskLevel }) {
  return <Badge tone={tones[risk]}><span className="sentence">{risk} risk</span></Badge>;
}
