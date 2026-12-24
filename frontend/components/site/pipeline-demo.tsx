"use client";

import { useEffect, useRef, useState } from "react";
import { Check, CircleAlert, CopyMinus, Database, Layers3, LoaderCircle, Minus, Play, ScanSearch } from "lucide-react";
import { byRegion, delivered, orders, repeats, total } from "./sample";
import s from "./site.module.css";

type Status = "idle" | "running" | "done" | "failed" | "skipped";
const words: Record<Status, string> = { idle: "Not run yet", running: "Running", done: "Successful", failed: "Failed", skipped: "Skipped" };

export function PipelineDemo() {
  const [clean, setClean] = useState(true);
  const [statuses, setStatuses] = useState<Status[] | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const rows = clean ? orders : delivered;
  const steps = [
    { name: "Read orders", kind: "Source dataset", icon: Database, result: `${delivered.length} rows` },
    ...(clean ? [{ name: "Remove duplicates", kind: "Transform", icon: CopyMinus, result: `${rows.length} rows, ${repeats} removed` }] : []),
    { name: "No repeated orders", kind: "Data quality", icon: ScanSearch, result: clean ? "0 repeats found" : `${repeats} repeats found, 0 allowed` },
    { name: "Revenue by region", kind: "Materialize", icon: Layers3, result: `${byRegion(total, rows).length} rows in Gold` },
  ];
  const now = statuses ?? steps.map((): Status => "idle");
  const busy = now.includes("running"), failed = now.includes("failed"), finished = !!statuses && !busy;

  function run() {
    window.clearTimeout(timer.current);
    const blocked = clean ? -1 : 1;
    const next = (at: number) => {
      const stop = blocked >= 0 && at > blocked;
      setStatuses(steps.map((_, index) => stop ? index < blocked ? "done" : index === blocked ? "failed" : "skipped" : index < at ? "done" : index === at ? "running" : "idle"));
      if (!stop && at < steps.length) timer.current = window.setTimeout(() => next(at + 1), 560);
    };
    next(0);
  }
  return <div className={s.window}>
    <div className={s.pipeBar}>
      <button type="button" className="btn btn-primary" disabled={busy} onClick={run}>{busy ? <LoaderCircle size={14} className={s.spin} aria-hidden /> : <Play size={13} fill="currentColor" aria-hidden />}{busy ? "Running" : statuses ? "Run again" : "Run pipeline"}</button>
      <label className="check"><input type="checkbox" checked={clean} disabled={busy} onChange={(event) => { setClean(event.target.checked); setStatuses(null); }} />Remove duplicates before the check</label>
    </div>
    <ol className={s.pipe}>{steps.map((step, index) => <li key={step.name} data-status={now[index]}>
      <span className={s.pipeIcon}><step.icon size={17} strokeWidth={1.7} aria-hidden /></span>
      <span><strong>{step.name}</strong><small>{step.kind}</small></span>
      <em>{now[index] === "running" ? <LoaderCircle size={12} className={s.spin} aria-hidden /> : now[index] === "done" ? <Check size={12} aria-hidden /> : now[index] === "failed" ? <CircleAlert size={12} aria-hidden /> : <Minus size={12} aria-hidden />}{now[index] === "done" || now[index] === "failed" ? step.result : words[now[index]]}</em>
    </li>)}</ol>
    <p className={s.pipeNote} role="status" data-tone={failed ? "danger" : undefined}>{failed ? <><strong>The check stopped the run.</strong> Gold still holds its last good version, because nothing after a failed step is written.</>
      : finished ? <><strong>The run finished.</strong> Now untick the box and run it again to see what a failed check does.</>
      : busy ? "Each step waits for the one before it." : "Run it to see each step report its own result."}</p>
  </div>;
}
