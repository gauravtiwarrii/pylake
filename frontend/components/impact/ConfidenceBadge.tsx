"use client";

export type Confidence = "RECORDED" | "PARSED" | "INFERRED_NAME";

export const confidenceLabels: Record<Confidence, string> = {
  RECORDED: "Recorded lineage",
  PARSED: "Parsed from SQL",
  INFERRED_NAME: "Name-only match",
};

/** How sure PyLake is about a link. Confidence is not an outcome, so it carries no status color. */
export function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  const label = confidenceLabels[confidence] ?? confidence;
  return <span role="img" aria-label={`Confidence: ${label}`} title={label} className="badge"><span className="sentence">{confidence === "INFERRED_NAME" ? "NAME ONLY" : confidence}</span></span>;
}
