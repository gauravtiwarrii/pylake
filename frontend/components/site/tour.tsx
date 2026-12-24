"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import s from "./site.module.css";

const views = [
  { key: "overview", name: "Overview", text: "What ran, what failed and what needs attention today." },
  { key: "data", name: "Data Explorer", text: "Preview a file, read its schema and see how full each column is." },
  { key: "lakehouse", name: "Lakehouse", text: "Every table by layer, with its versions, quality and lineage." },
  { key: "sql", name: "SQL Workspace", text: "Tabs, autocomplete, saved queries, history and CSV export." },
  { key: "pipelines", name: "Pipelines", text: "Connect steps on a canvas, then run them now or on a schedule." },
];

/** Real screens from a sample workspace, in the reader's own theme. */
export function Tour() {
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (to: number) => { const next = (to + views.length) % views.length; setActive(next); tabs.current[next]?.focus(); };
  const view = views[active];
  return <div className={s.tour}>
    <div role="tablist" aria-label="Product screens" aria-orientation="vertical" className={s.tourTabs}>{views.map((item, index) => <button key={item.key} ref={(node) => { tabs.current[index] = node; }} type="button" role="tab" id={`tour-${item.key}`} aria-selected={active === index} aria-controls="tour-panel" tabIndex={active === index ? 0 : -1} onClick={() => setActive(index)}
      onKeyDown={(event) => { const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key]; if (step) { event.preventDefault(); move(index + step); } else if (event.key === "Home") { event.preventDefault(); move(0); } else if (event.key === "End") { event.preventDefault(); move(views.length - 1); } }}><strong>{item.name}</strong><span>{item.text}</span></button>)}</div>
    <div role="tabpanel" id="tour-panel" aria-labelledby={`tour-${view.key}`} className={s.screen}>
      {(["dark", "light"] as const).map((theme) => <Image key={view.key + theme} data-for={theme} src={`/product/${view.key}-${theme}.webp`} alt={`${view.name} in a sample PyLake workspace`} width={1440} height={900} sizes="(max-width: 1000px) 100vw, 960px" />)}
    </div>
  </div>;
}
