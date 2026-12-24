/** Inline trend of real measurements. Renders nothing for fewer than two points. */
export function Sparkline({ values, label, width = 96, height = 28 }: { values: number[]; label: string; width?: number; height?: number }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const step = (width - 4) / (values.length - 1);
  const points = values.map((value, index) => [2 + index * step, height - 3 - (value / max) * (height - 6)] as const);
  const line = points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const [endX, endY] = points[points.length - 1];
  return <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
    <polygon points={`2,${height} ${line} ${endX.toFixed(1)},${height}`} fill="var(--chart-1)" opacity="0.12" />
    <polyline points={line} fill="none" stroke="var(--chart-1)" strokeWidth="1.5" strokeLinejoin="round" />
    <circle cx={endX} cy={endY} r="2" fill="var(--chart-1)" />
  </svg>;
}
