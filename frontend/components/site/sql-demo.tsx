"use client";

import { useState } from "react";
import { Database, Play } from "lucide-react";
import { highlight } from "@/components/ui/highlight";
import { byRegion, orders, total } from "./sample";
import s from "./site.module.css";

const queries = [
  { name: "Revenue by region", column: "revenue", expression: "SUM(amount)", measure: total },
  { name: "Orders by region", column: "orders", expression: "COUNT(*)", measure: (amounts: number[]) => amounts.length },
  { name: "Largest order", column: "largest", expression: "MAX(amount)", measure: (amounts: number[]) => Math.max(...amounts) },
];

export function SqlDemo() {
  const [chosen, setChosen] = useState(0);
  const [ran, setRan] = useState(0);
  const [pane, setPane] = useState<"results" | "source">("results");
  const [status, setStatus] = useState("");
  const query = queries[chosen], done = queries[ran];
  const rows = byRegion(done.measure);
  const sql = `SELECT\n  region,\n  ${query.expression} AS ${query.column}\nFROM orders\nGROUP BY region\nORDER BY ${query.column} DESC, region`;
  return <div className={s.window}>
    <div className={s.queryTabs} role="group" aria-label="Example queries">{queries.map((item, index) => <button key={item.name} type="button" aria-pressed={chosen === index} onClick={() => setChosen(index)}>{item.name}</button>)}</div>
    <div className={s.studio}>
      <div className={s.editor}>
        <div className={s.editorBar}><button type="button" className="btn btn-primary btn-sm" onClick={() => { setRan(chosen); setPane("results"); setStatus(`${query.name} returned ${rows.length} rows.`); }}><Play size={12} fill="currentColor" aria-hidden />Run query</button></div>
        <pre className={s.sql} tabIndex={0} aria-label="SQL query"><code>{highlight(sql)}</code></pre>
      </div>
      <div className={s.output}>
        <div className="tabs" role="group" aria-label="Output"><button type="button" aria-pressed={pane === "results"} aria-current={pane === "results" ? "page" : undefined} onClick={() => setPane("results")}>Results</button><button type="button" aria-pressed={pane === "source"} aria-current={pane === "source" ? "page" : undefined} onClick={() => setPane("source")}>Source rows</button></div>
        <div className={s.outputBody}>{pane === "results"
          ? <table className="table" key={ran}><caption className="sr-only">{done.name}</caption><thead><tr><th scope="col">region</th><th scope="col" className="num">{done.column}</th><th aria-hidden="true" /></tr></thead><tbody>{rows.map((row) => <tr key={row.region}><td className="strong">{row.region}</td><td className="num">{row.value}</td><td className={s.barCell} aria-hidden="true"><i style={{ width: `${100 * row.value / rows[0].value}%` }} /></td></tr>)}</tbody></table>
          : <table className="table"><caption className="sr-only">Sample orders</caption><thead><tr><th scope="col" className="num">order_id</th><th scope="col">region</th><th scope="col" className="num">amount</th></tr></thead><tbody>{orders.map((row) => <tr key={row.order_id}><td className="num">{row.order_id}</td><td>{row.region}</td><td className="num">{row.amount}</td></tr>)}</tbody></table>}</div>
      </div>
    </div>
    <div className={s.windowFoot}><span><Database size={12} aria-hidden />orders, {orders.length} sample rows</span><span>Runs in your browser. No account needed.</span></div>
    <span className="sr-only" role="status">{status}</span>
  </div>;
}
