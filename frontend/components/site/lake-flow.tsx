"use client";

import { useEffect, useRef, useState } from "react";
import { FileText, Pause, Play } from "lucide-react";
import { Wave } from "@/components/workspace/depth-profile";
import { runFlow, type FlowState } from "./flow-engine";
import { csv, delivered, isRepeat, orders, repeats, revenue } from "./sample";
import s from "./site.module.css";

const stages = [
  { key: "raw", name: "Raw", title: "orders.csv", note: `${delivered.length} lines, exactly as the supplier sent them.` },
  { key: "bronze", name: "Bronze", title: "orders", note: `The original is kept. ${repeats} lines repeat an earlier order.` },
  { key: "silver", name: "Silver", title: "orders", note: "Column names tidied, repeats removed, types set. Saved as a new version." },
  { key: "gold", name: "Gold", title: "revenue_by_region", note: "One row for each region, ready to query." },
] as const;
const strata = [
  { stage: 3, name: "Gold", text: "Ready to analyse" },
  { stage: 2, name: "Silver", text: "Clean and typed" },
  { stage: 1, name: "Bronze", text: "Kept as received" },
];

function Specimen({ stage }: { stage: number }) {
  if (stage === 0) return <pre>{csv}</pre>;
  if (stage === 3) return <table><thead><tr><th>region</th><th className={s.num}>orders</th><th className={s.num}>revenue</th></tr></thead>
    <tbody>{revenue.map((row) => <tr key={row.region}><td>{row.region}</td><td className={s.num}>{row.orders}</td><td className={s.num}>{row.value}</td></tr>)}</tbody></table>;
  const rows = stage === 1 ? delivered : orders;
  const heads = stage === 1 ? ["Order ID", "Region", "Amount", "Ordered At"] : ["order_id", "region", "amount", "ordered_at"];
  return <table><thead><tr>{heads.map((head, index) => <th key={head} className={index === 0 || index === 2 ? s.num : undefined}>{head}{stage === 2 && <small>{["Int64", "String", "Int64", "Date"][index]}</small>}</th>)}</tr></thead>
    <tbody>{rows.map((row, index, all) => { const repeat = isRepeat(row, index, all); return <tr key={index} data-repeat={repeat || undefined}><td className={s.num}>{repeat && <span className="sr-only">Repeat: </span>}{row.order_id}</td><td>{row.region}</td><td className={s.num}>{row.amount}</td><td>{row.ordered_at}</td></tr>; })}</tbody></table>;
}

/** The lakehouse seen from the side. Records enter raw, settle, and rise as they are refined. */
export function LakeFlow() {
  const [stage, setStage] = useState(2);
  const [focus, setFocus] = useState(-1);
  const [paused, setPaused] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const zone = useRef<HTMLDivElement>(null);
  const state = useRef<FlowState>({ paused: false, focus: -1 });
  useEffect(() => { state.current = { paused, focus }; canvas.current?.dispatchEvent(new Event("flow")); }, [paused, focus]);
  useEffect(() => canvas.current && zone.current ? runFlow(canvas.current, zone.current, state) : undefined, []);
  const choose = (next: number) => { setStage(next); setFocus(next); };
  const current = stages[stage];

  return <div className={s.lake}>
    <div className={s.strata} aria-hidden="true">{strata.map((layer) => <div key={layer.name} data-layer={layer.name.toLowerCase()} data-lit={focus === layer.stage || undefined} onClick={() => choose(layer.stage)}><Wave className={s.waterline} /></div>)}</div>
    <canvas ref={canvas} className={s.flow} aria-hidden="true" />
    <div className={s.lakeInner}>
      <div className={s.specimen}>
        <div className={s.stages} role="group" aria-label="Follow one file through the lakehouse">{stages.map((item, index) => <button key={item.key} type="button" data-stage={item.key} aria-pressed={stage === index} onClick={() => choose(index)}>{item.name}</button>)}</div>
        <div className={s.sheet} role="region" aria-label={`${current.name}: ${current.title}`} tabIndex={0} aria-live="polite"><Specimen stage={stage} /></div>
        <p className={s.sheetNote}><strong>{current.title}</strong>{current.note}</p>
      </div>
      <div ref={zone} className={s.zone}>
        <span className={s.arrival}><FileText size={13} aria-hidden />orders.csv</span>
        <ul className={s.depths}>{strata.map((layer) => <li key={layer.name} data-layer={layer.name.toLowerCase()} data-lit={focus === layer.stage || undefined}><strong>{layer.name}</strong>{layer.text}</li>)}</ul>
      </div>
    </div>
    <button type="button" className={s.pause} onClick={() => setPaused(!paused)}>{paused ? <Play size={13} aria-hidden /> : <Pause size={13} aria-hidden />}{paused ? "Resume motion" : "Pause motion"}</button>
  </div>;
}
