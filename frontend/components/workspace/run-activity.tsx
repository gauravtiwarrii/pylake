"use client";

import { useState } from "react";
import styles from "./workspace.module.css";

export type DailyRuns = { date: string; counts: Record<string, number> };
const groups = [
  { name: "Successful", color: "var(--success)", key: "SUCCEEDED" },
  { name: "Failed", color: "var(--danger)", key: "FAILED" },
  { name: "Other", color: "var(--quiet)", key: "OTHER" },
];

function count(day: DailyRuns, key: string) {
  if (key !== "OTHER") return day.counts[key] || 0;
  return Object.entries(day.counts).reduce((sum,[status,n]) => sum + (status === "FAILED" || status === "SUCCEEDED" ? 0 : n), 0);
}
function dayLabel(date: string) {
  return new Intl.DateTimeFormat(undefined,{month:"short",day:"numeric",timeZone:"UTC"}).format(new Date(date+"T00:00:00Z"));
}

export function RunActivity({ days }: { days: DailyRuns[] }) {
  const [focused,setFocused] = useState("");
  const totals = days.map(day => Object.values(day.counts).reduce((a,b)=>a+b,0));
  const max = Math.max(1, ...totals);
  const description = (day: DailyRuns) => dayLabel(day.date)+" · "+groups.map(group => count(day,group.key)+" "+group.name.toLowerCase()).join(", ");
  const active = days.find(day=>day.date===focused);
  return <div className={styles.runPlot}>
    <div className={styles.chartControls}><span><strong>{totals.reduce((a,b)=>a+b,0).toLocaleString()}</strong> runs in the last {days.length} days</span><div className={styles.series}>{groups.map(group=><span key={group.key}><i style={{background:group.color}} />{group.name}</span>)}</div></div>
    {totals.some(Boolean) ? <>
      <div className={styles.plotFrame}><div className={styles.axis} aria-hidden="true"><span>{max}</span><span>0</span></div><div className={styles.plot} role="group" aria-label="Daily pipeline runs, UTC">
        {days.map(day => <button key={day.date} type="button" className={styles.bucket} aria-label={description(day)} onPointerEnter={()=>setFocused(day.date)} onFocus={()=>setFocused(day.date)} onClick={()=>setFocused(day.date)}>
          {groups.filter(group=>count(day,group.key)>0).map(group=><i key={group.key} style={{height:`${100*count(day,group.key)/max}%`,background:group.color}} />)}
        </button>)}
      </div></div>
      <div className={styles.xAxis}><span className={styles.long}>{dayLabel(days[0].date)}</span><span className={styles.short}>{dayLabel(days[Math.max(0, days.length-7)].date)}</span><span>{dayLabel(days[days.length-1].date)}</span></div>
      <output className={styles.readout}>{active ? description(active) : "Point at or focus a day for its breakdown."}</output>
    </> : <p className="py-5 muted">Runs from the last {days.length} days will chart here.</p>}
  </div>;
}
