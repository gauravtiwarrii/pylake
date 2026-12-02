import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from "react";
import { Database, GitBranch, Scan, Search, Shrink, SquareTerminal, Layers3, Minus, Plus } from "lucide-react";
import { layoutSteps, nodeWidth, nodeHeight, stepTypes, type Point, type Step, type StepType } from "./graph-model";
import styles from "./studio.module.css";

const inks: Record<StepType, string> = {
  SOURCE_DATASET: "var(--layer-bronze)", SQL_QUERY: "var(--accent)", TRANSFORM: "var(--accent-strong)",
  DATA_QUALITY: "var(--success)", MATERIALIZE: "var(--layer-gold)",
};
const icons = { SOURCE_DATASET: Database, SQL_QUERY: SquareTerminal, TRANSFORM: GitBranch, DATA_QUALITY: Scan, MATERIALIZE: Layers3 };
const height = 310;
type View = Point & { scale: number };
type Drag = { key: string | null; start: Point; origin: Point; moved: boolean };

export function PipelineGraph({ steps, selected, onSelect, statuses, storageKey, onAdd }: {
  steps: Step[]; selected: string | null; onSelect: (key: string) => void;
  statuses: Record<string, string>; storageKey: string; onAdd?: () => void;
}) {
  const marker = useId().replaceAll(":", "");
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const [width, setWidth] = useState(640);
  const [search, setSearch] = useState("");
  const [manualView, setManualView] = useState<View | null>(null);
  const [offsets, setOffsets] = useState<Record<string, Point>>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) ?? "{}") as Record<string, Point>;
      return Object.fromEntries(Object.entries(stored).filter(([, point]) => Number.isFinite(point?.x) && Number.isFinite(point?.y)));
    } catch { return {}; }
  });
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(1, entry.contentRect.width)));
    observer.observe(svg);
    return () => observer.disconnect();
  }, [steps.length === 0]); // The graph mounts after the first step is added.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try { localStorage.setItem(storageKey, JSON.stringify(offsets)); } catch { /* Storage can be disabled. */ }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [storageKey, offsets]);

  const auto = useMemo(() => layoutSteps(steps), [steps]);
  const points = useMemo(() => Object.fromEntries(steps.map(({ step_key }) => [step_key, offsets[step_key] ?? auto[step_key]])), [steps, offsets, auto]);
  const positions = Object.values(points);
  const left = positions.length ? Math.min(...positions.map((p) => p.x)) - 18 : 0;
  const top = positions.length ? Math.min(...positions.map((p) => p.y)) - 18 : 0;
  const totalW = Math.max(1, ...positions.map((p) => p.x + nodeWidth + 18 - left));
  const totalH = Math.max(1, ...positions.map((p) => p.y + nodeHeight + 18 - top));
  const fit = Math.min(1.25, width / totalW, (height - 26) / totalH);
  const view = manualView ?? { x: (width - totalW * fit) / 2 - left * fit, y: (height - totalH * fit) / 2 - top * fit, scale: fit };
  const center = (key: string) => {
    const point = points[key];
    if (!point) return;
    const scale = Math.max(view.scale, 0.85);
    setManualView({ x: width / 2 - (point.x + nodeWidth / 2) * scale, y: height / 2 - (point.y + nodeHeight / 2) * scale, scale });
    onSelect(key);
  };
  const zoom = (amount: number) => {
    const scale = Math.max(Math.min(fit, 0.2), Math.min(2.25, view.scale * amount));
    setManualView({ scale, x: width / 2 + (view.x - width / 2) * scale / view.scale, y: height / 2 + (view.y - height / 2) * scale / view.scale });
  };
  const pointerDown = (event: PointerEvent<SVGElement>, key: string | null) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    svgRef.current?.setPointerCapture(event.pointerId);
    setManualView(view);
    drag.current = { key, start: { x: event.clientX, y: event.clientY }, origin: key ? points[key] : view, moved: false };
  };
  const pointerMove = (event: PointerEvent) => {
    const state = drag.current;
    if (!state) return;
    const dx = event.clientX - state.start.x, dy = event.clientY - state.start.y;
    if (Math.abs(dx) + Math.abs(dy) < 3 && !state.moved) return;
    state.moved = true;
    if (state.key) setOffsets((old) => ({ ...old, [state.key!]: { x: state.origin.x + dx / view.scale, y: state.origin.y + dy / view.scale } }));
    else setManualView({ ...view, x: state.origin.x + dx, y: state.origin.y + dy });
  };
  const searchResults = steps.filter((step) => step.name.toLowerCase().includes(search.trim().toLowerCase()));
  return <div className={styles.graph}>
    <div className={styles.graphbar}>
      <strong><GitBranch size={15} />Dependency graph</strong>
      <div className={styles.tools}>
        <label className={styles.find}><Search size={13} /><input aria-label="Find graph node" placeholder="Find node" value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && searchResults[0]) { center(searchResults[0].step_key); setSearch(""); } }} /></label>
        <button aria-label="Zoom out" onClick={() => zoom(1 / 1.25)} disabled={!steps.length}><Minus size={15} /></button>
        <button aria-label="Zoom in" onClick={() => zoom(1.25)} disabled={!steps.length}><Plus size={15} /></button>
        <button aria-label="Fit graph to view" onClick={() => setManualView(null)} disabled={!steps.length}><Shrink size={15} /></button>
      </div>
    </div>
    {search.trim() && <div className={styles.matches}>{searchResults.length ? searchResults.map((step) => <button key={step.id} onClick={() => { center(step.step_key); setSearch(""); }}>{step.name}</button>) : <span>No matching nodes.</span>}</div>}
    {steps.length ? <div className={styles.viewport}>
      <svg ref={svgRef} className={styles.canvas} height={height} role="group" aria-label="Pipeline dependency graph. Select a node to inspect it. Drag the background to pan and use arrow keys on a node to reposition it."
        onPointerDown={(event) => pointerDown(event, null)} onPointerMove={pointerMove}
        onPointerUp={() => { const state = drag.current; if (state?.key && !state.moved) onSelect(state.key); drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}>
        <defs><marker id={marker} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" fill="var(--muted)" /></marker></defs>
        <g transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}>
          {steps.flatMap((step) => step.dependencies_json.map((key) => {
            const a = points[key], b = points[step.step_key];
            if (!a || !b) return null;
            const start = a.x + nodeWidth, end = b.x - 2, mid = Math.max(26, Math.abs(end - start) / 2);
            return <path key={`${key}-${step.step_key}`} d={`M${start},${a.y + 34} C${start + mid},${a.y + 34} ${end - mid},${b.y + 34} ${end},${b.y + 34}`}
              fill="none" stroke="var(--muted)" strokeWidth="1.5" markerEnd={`url(#${marker})`} className={statuses[step.id] === "RUNNING" ? styles.flow : undefined}><title>{key} → {step.name}</title></path>;
          }))}
          {steps.map((step) => {
            const pos = points[step.step_key], ink = inks[step.step_type], Icon = icons[step.step_type];
            const status = statuses[step.id];
            return <g key={step.id} transform={`translate(${pos.x} ${pos.y})`} role="button" tabIndex={0} aria-pressed={selected === step.step_key} aria-label={`${step.name}, ${stepTypes[step.step_type]}${status ? `, ${status}` : ""}`} className={styles.node}
              onPointerDown={(event) => pointerDown(event, step.step_key)} onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(step.step_key); }
                const delta: Record<string, Point> = { ArrowUp: { x: 0, y: -12 }, ArrowDown: { x: 0, y: 12 }, ArrowLeft: { x: -12, y: 0 }, ArrowRight: { x: 12, y: 0 } };
                if (delta[event.key]) { event.preventDefault(); setManualView(view); const d = delta[event.key]; setOffsets((old) => ({ ...old, [step.step_key]: { x: pos.x + d.x, y: pos.y + d.y } })); }
              }}>
              <title>{step.name} · {stepTypes[step.step_type]} · {step.dependencies_json.length} upstream</title>
              <rect width={nodeWidth} height={nodeHeight} rx="7" fill="var(--surface-raised)" stroke={selected === step.step_key ? "var(--accent)" : "var(--border-strong)"} strokeWidth="1.5" />
              <Icon x="12" y="11" size={14} color={ink} />
              <text x="33" y="22" fill={ink} fontSize="10">{stepTypes[step.step_type]}</text>
              <text x="12" y="44" fill="var(--foreground)" fontWeight="600" fontSize="12">{step.name.length > 21 ? step.name.slice(0, 20) + "…" : step.name}</text>
              <text x="12" y="59" fill="var(--muted)" fontSize="9">{status ?? `${step.dependencies_json.length} upstream`}</text>
            </g>;
          })}
        </g>
      </svg>
      {steps.length > 1 && <svg className={styles.minimap} viewBox={`${left} ${top} ${totalW} ${totalH}`} role="img" aria-label="Overview of graph node positions">{steps.map((step) => <rect key={step.id} x={points[step.step_key].x} y={points[step.step_key].y} width={nodeWidth} height={nodeHeight} fill={selected === step.step_key ? "var(--accent)" : inks[step.step_type]} />)}
        <rect x={-view.x / view.scale} y={-view.y / view.scale} width={width / view.scale} height={height / view.scale} fill="none" stroke="var(--foreground)" strokeWidth="1" vectorEffect="non-scaling-stroke" /></svg>}
    </div> : <div className={styles.graphEmpty}><GitBranch size={32} /><strong>No steps in this pipeline</strong><p>Add a source or SQL query to start the graph.</p>{onAdd && <button className={styles.tool} onClick={onAdd}><Plus size={14} />Add first step</button>}</div>}
  </div>;
}
