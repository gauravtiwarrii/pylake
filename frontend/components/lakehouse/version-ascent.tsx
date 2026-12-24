import { formatDateTime } from "@/lib/format";
import { layerName, type Version } from "./types";
import s from "./lakehouse.module.css";

const depth = { GOLD: 0, SILVER: 1, BRONZE: 2 };
const step = 96, row = 46, left = 34, top = 24;

/** A table's history as a rise through the lakehouse: time runs right, refinement runs up. */
export function VersionAscent({ versions, active, onSelect }: { versions: Version[]; active: string; onSelect: (version: Version) => void }) {
  const ordered = [...versions].sort((a, b) => a.version_number - b.version_number);
  const width = Math.max(320, left * 2 + (ordered.length - 1) * step + 40), height = top * 2 + row * 2;
  const at = (version: Version, index: number) => ({ x: left + 20 + index * step, y: top + depth[version.layer] * row });
  const points = ordered.map(at);
  return <div className={s.ascent}>
    <div className={s.depths} aria-hidden="true">{(["GOLD", "SILVER", "BRONZE"] as const).map((layer) => <span key={layer} data-layer={layer}>{layerName[layer]}</span>)}</div>
    <div className={s.track}><div style={{ position: "relative", minWidth: width, height }}>
      <svg width="100%" height={height} aria-hidden="true">
        {[0, 1, 2].map((line) => <line key={line} x1="0" x2="100%" y1={top + line * row} y2={top + line * row} />)}
        {points.slice(1).map((point, index) => { const from = points[index], mid = (from.x + point.x) / 2; return <path key={index} d={`M${from.x} ${from.y}C${mid} ${from.y} ${mid} ${point.y} ${point.x} ${point.y}`} />; })}
      </svg>
      {ordered.map((version, index) => <button key={version.id} type="button" data-layer={version.layer} aria-pressed={version.id === active} style={{ left: points[index].x, top: points[index].y }} onClick={() => onSelect(version)}
        aria-label={`v${version.version_number}, ${layerName[version.layer]}`} title={version.created_at ? `${layerName[version.layer]}, ${formatDateTime(version.created_at)}` : layerName[version.layer]}>v{version.version_number}</button>)}
    </div></div>
  </div>;
}
