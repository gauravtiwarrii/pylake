import { Pencil } from "lucide-react";
import { formatNumber } from "@/lib/format";
import type { DatasetColumn, Profile } from "./types";

const show = (value: unknown) => value === undefined || value === null ? "–" : typeof value === "number" ? formatNumber(value) : String(value);
export type DescribedColumn = Partial<DatasetColumn> & { name: string; note?: string | null };

/** Schema and measured statistics in one table, so a column is never described in two places. */
export function ColumnTable({ columns, profile, onEdit }: { columns: DescribedColumn[]; profile?: Profile | null; onEdit?: (name: string) => void }) {
  const documented = !!onEdit || columns.some((column) => column.note);
  return <div className="table-wrap"><table className="table">
    <thead><tr><th scope="col">Column</th><th scope="col">Type</th>{documented && <th scope="col">Meaning</th>}<th scope="col">Empty</th><th scope="col" className="num">Distinct</th><th scope="col" className="num">Min</th><th scope="col" className="num">Mean</th><th scope="col" className="num">Max</th></tr></thead>
    <tbody>{columns.map((column) => {
      const stats = profile?.statistics?.[column.name];
      return <tr key={column.name}>
        <td className="strong"><code className="mono">{column.name}</code></td>
        <td><code className="mono muted">{column.type ?? stats?.data_type ?? "unknown"}</code></td>
        {documented && <td>{onEdit ? <button type="button" className="link" style={{ textAlign: "left", display: "inline-flex", gap: 6, alignItems: "center" }} onClick={() => onEdit(column.name)} aria-label={column.note ? `${column.note}. Edit the description of ${column.name}` : `Describe ${column.name}`}>{column.note ? <span style={{ color: "var(--secondary)" }}>{column.note}</span> : "Describe"}<Pencil size={12} aria-hidden /></button> : column.note || "–"}</td>}
        <td>{stats ? <span className="toolbar" style={{ gap: 8, flexWrap: "nowrap" }}><span className="progress" style={{ width: 52 }} aria-hidden><i style={{ width: `${stats.null_percentage}%`, background: "var(--warning)" }} /></span>{stats.null_percentage.toFixed(stats.null_percentage > 0 && stats.null_percentage < 10 ? 1 : 0)}%</span> : column.nullable ? "Allowed" : "–"}</td>
        <td className="num">{stats ? stats.distinct_count.toLocaleString() : "–"}</td>
        <td className="num">{show(stats?.minimum)}</td><td className="num">{show(stats?.mean)}</td><td className="num">{show(stats?.maximum)}</td>
      </tr>;
    })}</tbody>
  </table></div>;
}
