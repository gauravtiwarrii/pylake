export function OverallTrustScore({ score }: { score: number | null }) {
  const measured = score !== null;
  const filled = measured ? Math.max(0, Math.min(100, score)) : 0;
  return (
    <div role="img" aria-label={measured ? `Overall trust score ${score.toFixed(1)} out of 100` : "Overall trust score not measured"} className="relative grid size-24 shrink-0 place-items-center">
      <svg aria-hidden="true" viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
        <circle cx="50" cy="50" r="45" fill="none" stroke="var(--surface-hover)" strokeWidth="5" />
        {measured && <circle cx="50" cy="50" r="45" fill="none" stroke="var(--accent)" strokeWidth="5" strokeDasharray={`${filled * 2.827} 282.7`} strokeLinecap="round" />}
      </svg>
      <span className="text-center"><strong style={{ display: "block", fontSize: "1.625rem", lineHeight: 1.1, fontWeight: 600, letterSpacing: "-0.03em" }}>{measured ? score.toFixed(0) : "–"}</strong><span className="muted" style={{ fontSize: "0.6875rem" }}>{measured ? "of 100" : "not measured"}</span></span>
    </div>
  );
}
