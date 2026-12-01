"use client";

export type Confidence = "RECORDED" | "PARSED" | "INFERRED_NAME";

const LABEL: Record<Confidence, string> = {
  RECORDED: "Recorded lineage",
  PARSED: "Parsed from SQL",
  INFERRED_NAME: "Name-only match",
};

const COLOR: Record<Confidence, string> = {
  RECORDED: "var(--success, #22c55e)",
  PARSED: "var(--accent)",
  INFERRED_NAME: "var(--muted)",
};

export function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  const label = LABEL[confidence] ?? confidence;
  const color = COLOR[confidence] ?? "var(--muted)";
  return (
    <span
      aria-label={`Confidence: ${label}`}
      style={{ color, borderColor: `color-mix(in srgb, ${color} 35%, transparent)` }}
      className="inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium"
    >
      {confidence}
    </span>
  );
}
