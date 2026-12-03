"use client";

import { useState } from "react";

export function ResultDistribution({ columns, rows }: { columns: { name: string }[]; rows: Record<string, unknown>[] }) {
  const [column, setColumn] = useState(columns[0]?.name ?? "");
  if (!rows.length || !columns.length) return null;
  const counts = new Map<string, number>();
  for (const row of rows) {
    const value = row[column];
    const label = value === null ? "NULL" : JSON.stringify(value) ?? "Missing";
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  return <details className="border-b border-[var(--border)] px-4 py-3 text-xs">
    <summary className="cursor-pointer font-medium">Explore result distribution</summary>
    <div className="mt-3 flex flex-wrap items-center gap-3"><label>Column <select className="rounded border border-[var(--border)] bg-[var(--surface)] p-1" value={column} onChange={e => setColumn(e.target.value)}>{columns.map((c,i) => <option key={i}>{c.name}</option>)}</select></label>
    <p>Top {top.length} values in {rows.length} returned rows</p></div>
    <ol className="mt-3 grid gap-1">{top.map(([label,count]) => <li key={label} className="grid grid-cols-[minmax(5rem,1fr)_2fr_3rem] items-center gap-2">
      <span className="truncate" title={label}>{label}</span><meter aria-label={label} min={0} max={rows.length} value={count} className="w-full" /><span>{count}</span>
    </li>)}</ol>
  </details>;
}
