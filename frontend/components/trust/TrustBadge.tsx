export function TrustBadge({ score }: { score: number | null | undefined }) {
  return <span className="badge" data-tone={score == null ? undefined : score >= 90 ? "success" : score >= 70 ? "info" : "warning"} aria-label={score == null ? "Trust not measured" : `Trust ${score.toFixed(0)} out of 100`}>{score == null ? "Not measured" : `${score.toFixed(0)} / 100`}</span>;
}
