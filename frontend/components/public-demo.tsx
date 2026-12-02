"use client";

import { useState } from "react";
import { Braces, ChartNoAxesColumnIncreasing, ChevronDown, Database, Play, Table2 } from "lucide-react";
import styles from "./public-landing.module.css";

const orders = [
  { region: "West", amount: 210 }, { region: "North", amount: 180 },
  { region: "East", amount: 150 }, { region: "West", amount: 310 },
  { region: "South", amount: 185 }, { region: "North", amount: 260 },
  { region: "East", amount: 165 }, { region: "West", amount: 230 },
];

const presets = [
  { label: "Revenue by region", expression: "SUM(amount)", column: "revenue", aggregate: (values: number[]) => values.reduce((a, b) => a + b, 0) },
  { label: "Orders by region", expression: "COUNT(*)", column: "orders", aggregate: (values: number[]) => values.length },
  { label: "Largest order by region", expression: "MAX(amount)", column: "largest", aggregate: (values: number[]) => Math.max(...values) },
];

function aggregate(index: number) {
  const grouped = new Map<string, number[]>();
  for (const order of orders) grouped.set(order.region, [...(grouped.get(order.region) ?? []), order.amount]);
  return Array.from(grouped, ([region, values]) => ({ region, value: presets[index].aggregate(values) }))
    .sort((left, right) => right.value - left.value || left.region.localeCompare(right.region));
}

export function PublicDemo() {
  const [selected, setSelected] = useState(0);
  const [executed, setExecuted] = useState(0);
  const [view, setView] = useState<"results" | "source">("results");
  const [announcement, setAnnouncement] = useState("");
  const result = aggregate(executed);
  const query = presets[selected];
  function run() {
    setExecuted(selected);
    setView("results");
    setAnnouncement(`Ran ${query.label}. Returned ${result.length} regions.`);
  }
  return (
    <div className={styles.demoWindow}>
      <div className={styles.demoTitle}><span><Braces size={16} /> SQL Studio</span><span className={styles.mono}>Sample workspace</span></div>
      <div className={styles.demoGrid}>
        <div className={styles.editor}>
          <label className={styles.querySelect}>Example query
            <span><select value={selected} onChange={(event) => setSelected(Number(event.target.value))}>
              {presets.map((item, index) => <option key={item.label} value={index}>{item.label}</option>)}
            </select><ChevronDown size={13} /></span>
          </label>
          <div className={styles.queryCode} aria-label="Example SQL query">
            <code><b>SELECT</b> region,</code>
            <code>  <i>{query.expression}</i> <b>AS</b> {query.column}</code>
            <code><b>FROM</b> gold.orders</code>
            <code><b>GROUP BY</b> region</code>
            <code><b>ORDER BY</b> {query.column} <b>DESC</b>, region;</code>
          </div>
          <button className={styles.runButton} type="button" onClick={run}><Play size={13} fill="currentColor" /> Run example</button>
        </div>
        <div className={styles.output}>
          <div className={styles.outputControls} aria-label="Sample data view">
            <button type="button" aria-pressed={view === "results"} onClick={() => setView("results")}><ChartNoAxesColumnIncreasing size={14} /> Results</button>
            <button type="button" aria-pressed={view === "source"} onClick={() => setView("source")}><Table2 size={14} /> Source</button>
          </div>
          {view === "results" ? <div>
            <p className={styles.resultTitle}>{presets[executed].label}</p>
            <ul className={styles.bars}>{result.map((row) => <li key={row.region}><span>{row.region}</span><i aria-hidden="true" style={{ width: `${(row.value / result[0].value) * 100}%` }} /><strong>{row.value}</strong></li>)}</ul>
          </div> : <div className={styles.sourceScroll}><table><caption>Sample orders</caption><thead><tr><th>region</th><th>amount</th></tr></thead>
            <tbody>{orders.map((order, i) => <tr key={i}><td>{order.region}</td><td>{order.amount}</td></tr>)}</tbody>
          </table></div>}
        </div>
      </div>
      <div className={styles.demoFoot}><span><Database size={13} /> gold.orders</span><span>8 sample orders · Browser demo</span></div>
      <span className={styles.srOnly} role="status">{announcement}</span>
    </div>
  );
}
