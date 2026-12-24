import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Database, GitBranch, Layers3, Minus, Plus, Scan, Search, Shrink, SquareTerminal, Workflow, X } from "lucide-react";
import { statusLook } from "@/components/ui/feedback";
import { layoutSteps, nodeHeight, nodeWidth, stepTypes, wouldCycle, type Point, type Step, type StepType } from "./graph-model";
import styles from "./studio.module.css";

export const stepIcons = { SOURCE_DATASET: Database, SQL_QUERY: SquareTerminal, TRANSFORM: GitBranch, DATA_QUALITY: Scan, MATERIALIZE: Layers3 };
/** Sources sit at the bed and outputs at the surface, so they borrow the lakehouse layer colors. */
const inks: Record<StepType, string> = {
  SOURCE_DATASET: "var(--layer-bronze)", SQL_QUERY: "var(--accent-strong)", TRANSFORM: "var(--layer-silver)",
  DATA_QUALITY: "var(--success)", MATERIALIZE: "var(--layer-gold)",
};
type View = Point & { scale: number };
type Drag = { kind: "pan" | "move" | "connect"; key: string; start: Point; origin: Point; moved: boolean };

export function PipelineGraph({ steps, selected, onSelect, statuses, storageKey, onAdd, onConnect, onDisconnect, problems = {}, fill = false }: {
  steps: Step[]; selected: string | null; onSelect: (key: string) => void;
  statuses: Record<string, string>; storageKey: string; onAdd?: () => void;
  /** With these, steps can be joined by dragging between handles and lines can be removed. */
  onConnect?: (from: string, to: string) => void; onDisconnect?: (from: string, to: string) => void;
  problems?: Record<string, string>; fill?: boolean;
}) {
  const shell = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [size, setSize] = useState({ width: 640, height: 310 });
  const [search, setSearch] = useState("");
  const [manualView, setManualView] = useState<View | null>(null);
  const [link, setLink] = useState<{ from: string; to: Point; over: string | null } | null>(null);
  const isEmpty = steps.length === 0;
  const [offsets, setOffsets] = useState<Record<string, Point>>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) ?? "{}") as Record<string, Point>;
      return Object.fromEntries(Object.entries(stored).filter(([, point]) => Number.isFinite(point?.x) && Number.isFinite(point?.y)));
    } catch { return {}; }
  });
  useEffect(() => {
    const element = shell.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: Math.max(1, entry.contentRect.width), height: Math.max(1, entry.contentRect.height) }));
    observer.observe(element);
    return () => observer.disconnect();
  }, [isEmpty]); // The graph mounts after the first step is added.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try { localStorage.setItem(storageKey, JSON.stringify(offsets)); } catch { /* Storage can be disabled. */ }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [storageKey, offsets]);

  const auto = useMemo(() => layoutSteps(steps), [steps]);
  const points = useMemo(() => Object.fromEntries(steps.map(({ step_key }) => [step_key, offsets[step_key] ?? auto[step_key]])), [steps, offsets, auto]);
  const positions = Object.values(points);
  const left = positions.length ? Math.min(...positions.map((p) => p.x)) - 28 : 0;
  const top = positions.length ? Math.min(...positions.map((p) => p.y)) - 28 : 0;
  const totalW = Math.max(1, ...positions.map((p) => p.x + nodeWidth + 28 - left));
  const totalH = Math.max(1, ...positions.map((p) => p.y + nodeHeight + 28 - top));
  const fit = Math.max(0.2, Math.min(1, size.width / totalW, size.height / totalH));
  // Until someone asks to fit everything, keep labels readable and start at the first step.
  const readable = Math.max(fit, Math.min(0.72, size.height / totalH));
  const start = readable > fit ? { x: -left * readable, y: (size.height - totalH * readable) / 2 - top * readable, scale: readable } : null;
  const fitted = { x: (size.width - totalW * fit) / 2 - left * fit, y: (size.height - totalH * fit) / 2 - top * fit, scale: fit };
  const view = manualView ?? start ?? fitted;
  const zoomAt = (amount: number, x = size.width / 2, y = size.height / 2) => setManualView((current) => {
    const from = current ?? view;
    const scale = Math.max(0.2, Math.min(2, from.scale * amount));
    return { scale, x: x + (from.x - x) * scale / from.scale, y: y + (from.y - y) * scale / from.scale };
  });
  const wheel = useRef(zoomAt);
  useEffect(() => { wheel.current = zoomAt; });
  useEffect(() => {
    const element = shell.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      // Zoom is opt-in, so a graph inside a scrolling page never traps the wheel.
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const box = element.getBoundingClientRect();
      wheel.current(Math.exp(-event.deltaY / 400), event.clientX - box.left, event.clientY - box.top);
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [isEmpty]);
  const center = (key: string) => {
    const point = points[key];
    if (!point) return;
    const scale = Math.max(view.scale, 0.85);
    setManualView({ x: size.width / 2 - (point.x + nodeWidth / 2) * scale, y: size.height / 2 - (point.y + nodeHeight / 2) * scale, scale });
    onSelect(key);
  };

  const inGraph = (event: PointerEvent): Point => {
    const box = shell.current!.getBoundingClientRect();
    return { x: (event.clientX - box.left - view.x) / view.scale, y: (event.clientY - box.top - view.y) / view.scale };
  };
  const pointerDown = (event: PointerEvent, kind: Drag["kind"], key = "") => {
    if (event.button !== 0) return;
    event.stopPropagation();
    shell.current?.setPointerCapture?.(event.pointerId);
    setManualView(view);
    drag.current = { kind, key, start: { x: event.clientX, y: event.clientY }, origin: kind === "move" ? points[key] : view, moved: false };
  };
  const pointerMove = (event: PointerEvent) => {
    const state = drag.current;
    if (!state) return;
    const dx = event.clientX - state.start.x, dy = event.clientY - state.start.y;
    if (Math.abs(dx) + Math.abs(dy) < 3 && !state.moved) return;
    state.moved = true;
    if (state.kind === "move") setOffsets((old) => ({ ...old, [state.key]: { x: state.origin.x + dx / view.scale, y: state.origin.y + dy / view.scale } }));
    else if (state.kind === "pan") setManualView({ ...view, x: state.origin.x + dx, y: state.origin.y + dy });
    else {
      const at = inGraph(event);
      const target = steps.find(({ step_key }) => { const p = points[step_key]; return at.x > p.x - 18 && at.x < p.x + nodeWidth && at.y > p.y && at.y < p.y + nodeHeight; });
      const allowed = target && !target.dependencies_json.includes(state.key) && !wouldCycle(steps, state.key, target.step_key);
      setLink({ from: state.key, to: at, over: allowed ? target.step_key : null });
    }
  };
  const pointerUp = () => {
    const state = drag.current;
    drag.current = null;
    if (state?.kind === "move" && !state.moved) onSelect(state.key);
    if (link?.over) onConnect?.(link.from, link.over);
    setLink(null);
  };
  const curve = (a: Point, b: Point) => { const bend = Math.max(36, Math.abs(b.x - a.x) / 2); return `M${a.x} ${a.y}C${a.x + bend} ${a.y} ${b.x - bend} ${b.y} ${b.x} ${b.y}`; };
  const out = (key: string) => ({ x: points[key].x + nodeWidth, y: points[key].y + nodeHeight / 2 });
  const into = (key: string) => ({ x: points[key].x, y: points[key].y + nodeHeight / 2 });

  const searchResults = steps.filter((step) => step.name.toLowerCase().includes(search.trim().toLowerCase()));
  if (isEmpty) return <div className={styles.graph} data-fill={fill || undefined}><div className={styles.graphEmpty}><Workflow size={30} strokeWidth={1.4} aria-hidden /><strong>No steps yet</strong><p>Start with a dataset or a query, then connect the steps that depend on it.</p>{onAdd && <button type="button" className="btn btn-primary" onClick={onAdd}><Plus size={14} aria-hidden />Add first step</button>}</div></div>;
  return <div className={styles.graph} data-fill={fill || undefined}>
    <div ref={shell} className={styles.canvas} role="group" aria-label="Pipeline dependency graph. Select a node to inspect it. Drag the background to pan and use arrow keys on a node to reposition it."
      style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${20 * view.scale}px ${20 * view.scale}px` }}
      onPointerDown={(event) => pointerDown(event, "pan")} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={() => { drag.current = null; setLink(null); }}>
      <div className={styles.stage} style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
        <svg className={styles.edges} aria-hidden="true">
          {steps.flatMap((step) => step.dependencies_json.map((key) => points[key] && <path key={`${key}-${step.step_key}`} d={curve(out(key), into(step.step_key))} data-live={statuses[step.id] === "RUNNING" || undefined} data-lit={selected === key || selected === step.step_key || undefined} />))}
          {link && <path d={curve(out(link.from), link.over ? into(link.over) : link.to)} data-link={link.over ? "ready" : "open"} />}
        </svg>
        {onDisconnect && steps.flatMap((step) => step.dependencies_json.map((key) => {
          if (!points[key]) return null;
          const a = out(key), b = into(step.step_key);
          return <button key={`${key}-${step.step_key}`} type="button" className={styles.cut} style={{ left: (a.x + b.x) / 2, top: (a.y + b.y) / 2 }} aria-label={`Disconnect ${steps.find((item) => item.step_key === key)?.name} from ${step.name}`} title="Disconnect"
            onPointerDown={(event) => event.stopPropagation()} onClick={() => onDisconnect(key, step.step_key)}><X size={11} aria-hidden /></button>;
        }))}
        {steps.map((step) => {
          const pos = points[step.step_key], Icon = stepIcons[step.step_type];
          const status = statuses[step.id], look = status ? statusLook(status) : null, problem = problems[step.step_key];
          return <div key={step.id} className={styles.node} role="button" tabIndex={0} aria-pressed={selected === step.step_key} data-tone={look?.tone} data-target={link?.over === step.step_key || undefined}
            style={{ left: pos.x, top: pos.y, width: nodeWidth, height: nodeHeight, "--ink": inks[step.step_type] } as React.CSSProperties}
            onPointerDown={(event) => pointerDown(event, "move", step.step_key)} onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(step.step_key); }
              const delta: Record<string, Point> = { ArrowUp: { x: 0, y: -12 }, ArrowDown: { x: 0, y: 12 }, ArrowLeft: { x: -12, y: 0 }, ArrowRight: { x: 12, y: 0 } };
              if (delta[event.key]) { event.preventDefault(); setManualView(view); const d = delta[event.key]; setOffsets((old) => ({ ...old, [step.step_key]: { x: pos.x + d.x, y: pos.y + d.y } })); }
            }}>
            <span className={styles.tile}><Icon size={16} strokeWidth={1.7} aria-hidden /></span>
            <span className={styles.words}><strong>{step.name}</strong><small>{stepTypes[step.step_type]}</small>
              {problem ? <><em data-tone="warning">{problem}</em>{look && <span className="sr-status">{look.label}</span>}</> : look ? <em data-tone={look.tone}><look.icon size={11} aria-hidden data-spin={look.spin || undefined} />{look.label}</em> : null}</span>
            <i className={styles.port} data-side="in" aria-hidden="true" />
            <i className={styles.port} data-side="out" data-active={!!onConnect || undefined} aria-hidden="true" title={onConnect ? "Drag to another step" : undefined} onPointerDown={onConnect ? (event) => pointerDown(event, "connect", step.step_key) : undefined} />
          </div>;
        })}
      </div>
      <div className={styles.controls} onPointerDown={(event) => event.stopPropagation()}>
        <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => zoomAt(1 / 1.25)}><Minus size={14} aria-hidden /></button>
        <output aria-label="Zoom level">{Math.round(view.scale * 100)}%</output>
        <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => zoomAt(1.25)}><Plus size={14} aria-hidden /></button>
        <button type="button" aria-label="Fit graph to view" title="Fit to view" onClick={() => setManualView(start ? fitted : null)}><Shrink size={14} aria-hidden /></button>
        {steps.some(({ step_key }) => offsets[step_key]) && <button type="button" aria-label="Arrange steps automatically" title="Arrange automatically" onClick={() => { setOffsets({}); setManualView(null); }}><Workflow size={14} aria-hidden /></button>}
      </div>
      {steps.length > 5 && <div className={styles.find} onPointerDown={(event) => event.stopPropagation()}><Search size={13} aria-hidden /><input aria-label="Find graph node" placeholder="Find step" value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && searchResults[0]) { center(searchResults[0].step_key); setSearch(""); } }} />
        {search.trim() && <div className={styles.matches}>{searchResults.length ? searchResults.slice(0, 8).map((step) => <button type="button" key={step.id} onClick={() => { center(step.step_key); setSearch(""); }}>{step.name}</button>) : <span>No matching steps</span>}</div>}</div>}
      {steps.length > 3 && <svg className={styles.minimap} viewBox={`${left} ${top} ${totalW} ${totalH}`} role="img" aria-label="Overview of graph node positions">{steps.map((step) => <rect key={step.id} x={points[step.step_key].x} y={points[step.step_key].y} width={nodeWidth} height={nodeHeight} rx="8" fill={selected === step.step_key ? "var(--accent)" : inks[step.step_type]} />)}
        <rect x={-view.x / view.scale} y={-view.y / view.scale} width={size.width / view.scale} height={size.height / view.scale} fill="none" stroke="var(--foreground)" strokeWidth="1" vectorEffect="non-scaling-stroke" /></svg>}
    </div>
  </div>;
}
