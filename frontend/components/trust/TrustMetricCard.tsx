import { Fragment } from "react";
import { Badge } from "@/components/ui/feedback";
import { describeMetric, metricTitle } from "./metric-text";
import type { TrustMetric } from "./types";
import s from "./trust.module.css";

export function TrustMetricCard({ name, metric }: { name: string; metric: TrustMetric }) {
  const measured = metric.status === "MEASURED" && metric.score !== null;
  return <article className={`${s.metric} row`} style={{ display: "grid" }}>
    <h3>{metricTitle(name)}</h3>
    <p>{describeMetric(name, metric)}</p>
    <div className={s.score}>{measured
      ? <><strong>{Number(metric.score!.toFixed(1))}</strong><span className={`progress ${s.bar}`} aria-hidden><i style={{ width: `${metric.score}%` }} /></span></>
      : <Badge>Not measured</Badge>}</div>
  </article>;
}

/** The exact calculation behind each score, for anyone who needs to check it. */
export function TrustMethod({ metrics }: { metrics: [string, TrustMetric][] }) {
  return <details className={s.method}><summary>How each score is calculated</summary>
    <dl>{metrics.map(([name, metric]) => <Fragment key={name}><dt>{metricTitle(name)}</dt><dd>{metric.detail}<code>{metric.basis}</code></dd></Fragment>)}</dl></details>;
}
