"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { VersionAscent } from "@/components/lakehouse/version-ascent";
import { layerName, type Layer, type Version } from "@/components/lakehouse/types";
import { delivered, orders, revenue } from "./sample";
import s from "./site.module.css";

type Sample = Version & { change: string };
const make = (version_number: number, layer: Layer, row_count: number, names: string[], change: string): Sample => ({
  id: String(version_number), dataset_id: "sample", version_number, layer, file_format: "parquet", row_count, column_count: names.length, file_size_bytes: 0,
  schema_json: { columns: names.map((name) => ({ name, type: "String" })) }, created_at: "", status: "COMPLETED", change,
});
const raw = ["Order ID", "Region", "Amount", "Ordered At"], tidy = ["order_id", "region", "amount", "ordered_at"];
const history = [
  make(1, "BRONZE", delivered.length, raw, "Uploaded orders.csv"),
  make(2, "SILVER", delivered.length, tidy, "Tidied column names"),
  make(3, "SILVER", orders.length, tidy, "Removed duplicate rows"),
  make(4, "GOLD", revenue.length, ["region", "revenue"], "Added up revenue by region"),
];

export function VersionDemo() {
  const [versions, setVersions] = useState(history);
  const [active, setActive] = useState("3");
  const current = versions.find((version) => version.id === active)!;
  const latest = versions[versions.length - 1];
  function restore() {
    const next = { ...current, id: String(versions.length + 1), version_number: versions.length + 1, change: `Restored version ${current.version_number}` };
    setVersions([...versions, next]);
    setActive(next.id);
  }
  return <div className={s.window}>
    <VersionAscent versions={versions} active={active} onSelect={(version) => setActive(version.id)} />
    <div className={s.versionCard} aria-live="polite">
      <div><h3>Version {current.version_number}<span className="badge" data-tone={current.layer.toLowerCase()}>{layerName[current.layer]}</span></h3><p>{current.change}</p></div>
      <dl><div><dt>Rows</dt><dd>{current.row_count}</dd></div><div><dt>Columns</dt><dd><code>{current.schema_json?.columns?.map((column) => column.name).join(", ")}</code></dd></div></dl>
      {current.id === latest.id ? <p className="muted">This is the live version.{versions.length > history.length && <> <button type="button" className="link" onClick={() => { setVersions(history); setActive("3"); }}>Start over</button></>}</p>
        : current.layer === "BRONZE" ? <p className="muted">The original file is always kept.</p>
        : <button type="button" className="btn btn-sm" disabled={versions.length > 7} onClick={restore}><RotateCcw size={13} aria-hidden />Restore this version</button>}
    </div>
  </div>;
}
