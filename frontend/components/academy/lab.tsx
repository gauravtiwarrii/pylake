"use client";

import dynamic from "next/dynamic";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Check, CircleAlert, Download, Play, Workflow } from "lucide-react";
import { CodeBlock } from "@/components/ui/code";
import { Notice, Spinner, StatusBadge } from "@/components/ui/feedback";
import { API_URL } from "@/lib/api";
import { Rows, StepMark } from "./parts";
import { ReceivingWorkspace } from "./receiving";
import { courses, root, type Course, type Progress, type Result } from "./types";
import { useAction } from "./use-learning";
import s from "./academy.module.css";

const LabEditor = dynamic(() => import("./lab-editor"), { ssr: false, loading: () => <p role="status" className={s.editorLoading}>Loading the editor</p> });

/** One stage of the lab. The colour follows the data: bronze where it arrives, gold where it is published. */
function Stage({ number, title, done, layer, children }: { number: number; title: string; done: boolean; layer?: "bronze" | "gold"; children: ReactNode }) {
  return <li className={s.stage} data-layer={layer} data-done={done || undefined}><StepMark done={done} number={number} /><section aria-label={title}><h2>{title}</h2>{children}</section></li>;
}

export function Lab({ course, progress, base, reload }: { course: Course; progress?: Progress; base: string; reload: () => Promise<void> }) {
  const [sql, setSql] = useState(progress?.passed_sql ?? "SELECT * FROM orders");
  const [result, setResult] = useState<Result & { submitted: boolean }>();
  const [verified, setVerified] = useState<Result>();
  const query = useAction(reload), publish = useAction(reload), verify = useAction(reload);
  const upload = course.lab.requires_upload, status = progress?.run_status, active = status === "QUEUED" || status === "RUNNING";
  const execute = async (submit: boolean) => { const next = await query.run<Result>(base + "/sql", { data: { sql, submit }, refresh: submit }); if (next) setResult({ ...next, submitted: submit }); };

  return <article className={`${s.article} ${s.lab}`}>
    <header><p className="muted">SQL and pipeline lab</p><h1>{course.lab.title}</h1><p className={s.lead}>{course.lab.brief}</p></header>
    <ol className={s.stages}>
      <Stage number={1} layer="bronze" title={upload ? "Receive the source file" : "Inspect the source"} done={!!progress?.dataset_id || (!upload && !!progress?.passed_sql)}>
        {upload ? <p>Create your course workspace, open Data Explorer and upload the file you downloaded. Check its preview and schema, then come back here. The pipeline reads your latest completed orders.csv.</p> : <p>Each row is one delivery in the orders table. Decide what a row stands for before you count or add anything.</p>}
        <Rows data={course.dataset} caption="Rows in the orders table" />
        {upload ? <><ReceivingWorkspace {...{ progress, base, reload }} />
          <details><summary>How this lab is checked</summary><p>Receive the original delivery in your own course workspace. Return a numeric missing_quantity for every region on both grading fixtures. Publish and verify the worker output. The expected Gold rows are East with 0 and West with 1.</p></details></>
          : <div className="toolbar"><a className="btn btn-sm" href={`${API_URL}${root}/datasets/orders.csv`}><Download size={13} aria-hidden />Download orders CSV</a><a className="btn btn-sm" download href="/academy/reconcile_orders.py"><Download size={13} aria-hidden />Download Python practice file</a></div>}
      </Stage>

      <Stage number={2} title="Write the query" done={!!progress?.passed_sql}>
        <p>Return one row per region with a <code>{course.lab.metric}</code> column. Submitting also runs your query against rows you cannot see.</p>
        <details><summary>Show a hint</summary><p>{course.lab.hint}</p></details>
        {progress && <>
          <div className={s.editor}><LabEditor value={sql} onChange={setSql} onRun={() => void execute(false)} columns={course.dataset.columns} /></div>
          <div className="toolbar"><button type="button" className="btn" disabled={query.pending} onClick={() => void execute(false)}><Play size={13} aria-hidden />Run SQL</button><button type="button" className={progress.passed_sql ? "btn" : "btn btn-primary"} disabled={query.pending} onClick={() => void execute(true)}>Submit SQL</button>{query.pending && <Spinner />}</div>
          {query.error && <Notice tone="danger">{query.error}</Notice>}
          <p role="status" className={s.verdict} data-passed={result?.submitted ? !!result.passed : undefined}>{result && (!result.submitted ? "Query finished." : result.passed ? <><Check size={15} aria-hidden />Your SQL passed the sample and the grading cases.</> : <><CircleAlert size={15} aria-hidden />Compare each regional result with the brief, and check which rows contribute.</>)}</p>
          {result && <Rows data={result} caption="Query result" />}
        </>}
      </Stage>

      <Stage number={3} title="Publish the Gold table" done={status === "SUCCEEDED"}>
        <p>A PyLake worker reads the Bronze orders, runs the SQL you submitted and writes a versioned Gold table in your lab workspace.</p>
        {progress && <>
          {status && <p className={s.run} role="status"><StatusBadge status={status} />{active ? "This page updates while the worker runs." : status === "FAILED" ? "Open the pipeline to read the failed step, then run it again." : null}</p>}
          <div className="toolbar">
            {status !== "SUCCEEDED" && !active && <button type="button" className="btn btn-primary" disabled={publish.pending || !progress.passed_sql} onClick={() => void publish.run(base + "/lab")}>{status ? "Run pipeline again" : "Build and run pipeline"}</button>}
            {progress.workspace_id && status && <Link className="btn" href={`/workspaces/${progress.workspace_id}/pipelines`}><Workflow size={14} aria-hidden />Open workspace pipeline</Link>}
          </div>
          {!progress.passed_sql && <p className="muted">Submit a query that passes first.</p>}
          {status === "QUEUED" && <p className="muted">After a quiet spell a run can take up to 15 minutes to start. Still queued after that? <Link className="link" href="/docs/pipeline-lab">Check that a worker is connected.</Link></p>}
          {publish.error && <Notice tone="danger">{publish.error}</Notice>}
        </>}
      </Stage>

      <Stage number={4} layer="gold" title="Verify the published output" done={!!progress?.lab_passed}>
        <p>A finished run is not proof. This opens the stored Gold file and compares its rows with the reference totals.</p>
        {progress && <>
          <div className="toolbar"><button type="button" className={progress.lab_passed ? "btn" : "btn btn-primary"} disabled={verify.pending || status !== "SUCCEEDED"} onClick={async () => { const next = await verify.run<Result>(base + "/lab/verify"); if (next) setVerified(next); }}>Verify published output</button>
            {progress.lab_passed && <Link className="btn btn-primary" href={courses + course.slug + "/assessment"}>Continue to assessment<ArrowRight size={14} aria-hidden /></Link>}</div>
          {verify.error && <Notice tone="danger">{verify.error}</Notice>}
          <p role="status" className={s.verdict} data-passed={progress.lab_passed || undefined}>{progress.lab_passed && <><Check size={15} aria-hidden />The published rows match.</>}</p>
          {verified && <><Rows data={verified} caption="Published Gold rows" />{verified.version_id && <p className="muted">Gold version <code>{verified.version_id}</code></p>}</>}
          {progress.lab_passed && upload && <details><summary>Compare with the reference solution</summary><CodeBlock code={"SELECT region, COUNT(*) - COUNT(quantity) AS missing_quantity\nFROM orders\nGROUP BY region\nORDER BY region"} /><p>Both counts use the same regional population. Their difference isolates the rows where a quantity is missing.</p></details>}
        </>}
      </Stage>
    </ol>
  </article>;
}
