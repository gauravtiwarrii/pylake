"use client";

import { useState } from "react";
import { orders } from "./sample";
import s from "./site.module.css";

const some = orders.slice(0, 3);
const columns = ["order_id", "region", "amount"] as const;
const pick = ({ order_id, region, amount }: (typeof some)[number]) => ({ order_id, region, amount });
const formats = [
  { name: "CSV", file: "orders.csv", body: [columns.join(","), ...some.map((row) => columns.map((key) => row[key]).join(","))].join("\n"), note: "Types are read from the values." },
  { name: "JSON", file: "orders.json", body: "[\n" + some.map((row) => "  " + JSON.stringify(pick(row))).join(",\n") + "\n]", note: "An array of records." },
  { name: "NDJSON", file: "orders.ndjson", body: some.map((row) => JSON.stringify(pick(row))).join("\n"), note: "One record on each line." },
  { name: "Excel", file: "orders.xlsx", body: null, note: "The first sheet with a header row is read. Set its types when you clean it." },
  { name: "Parquet", file: "orders.parquet", body: columns.map((key) => key.padEnd(10) + some.map((row) => String(row[key]).padEnd(7)).join("")).join("\n"), note: "Already typed, and stored column by column." },
];

export function Formats() {
  const [active, setActive] = useState(0);
  const format = formats[active];
  return <div className={s.window}>
    <div className={s.queryTabs} role="group" aria-label="File format">{formats.map((item, index) => <button key={item.name} type="button" aria-pressed={active === index} onClick={() => setActive(index)}>{item.name}</button>)}</div>
    <div className={s.formatBody} aria-live="polite">
      <div><p className={s.fileName}>{format.file}</p>{format.body === null
        ? <table className={s.cells}><tbody><tr><th /><th>A</th><th>B</th><th>C</th></tr>{[columns, ...some.map((row) => columns.map((key) => row[key]))].map((row, index) => <tr key={index}><th>{index + 1}</th>{row.map((cell) => <td key={cell}>{cell}</td>)}</tr>)}</tbody></table>
        : <pre tabIndex={0} aria-label={`${format.name} example`}>{format.body}</pre>}<p className="muted">{format.note}</p></div>
      <div><p className={s.fileName}>The table you get</p><table className={s.schema}><tbody>{columns.map((key) => <tr key={key}><th scope="row"><code>{key}</code></th><td>{format.name === "Excel" ? "unknown" : key === "region" ? "String" : "Int64"}</td></tr>)}</tbody></table></div>
    </div>
  </div>;
}
