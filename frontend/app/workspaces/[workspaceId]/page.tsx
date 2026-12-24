"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import {
  ArrowRight, Check, CircleAlert, Database, GraduationCap, ListChecks, Sparkles, SquareTerminal, TriangleAlert, Upload, Workflow, type LucideIcon,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatBytes, formatDuration, plural, timeAgo } from "@/lib/format";
import { useAuth } from "@/components/auth-provider";
import { useAIPageContext } from "@/components/ai-page-context";
import { DepthProfile, type Layer } from "@/components/workspace/depth-profile";
import { RunActivity, type DailyRuns } from "@/components/workspace/run-activity";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, ErrorState, Notice, SkeletonRows, StatusBadge } from "@/components/ui/feedback";
import { courses, intro, root as academy, type Catalog, type Progress } from "@/components/academy/types";
import s from "@/components/workspace/workspace.module.css";

type Workspace = { name: string; description: string | null };
type Member = { id: string; user_id: string; role: string };
type Run = { id: string; pipeline_id: string; name: string; status: string; created_at: string; duration_ms: number | null };
type Metrics = { total_runs: number; average_duration_ms: number; status_distribution: Record<string, number> };
type ActivityReport = { days: DailyRuns[]; recent: Run[] };
type Trust = { asset_id: string; name: string; asset_type: string; overall_score: number | null };
type Dataset = { id: string; name: string; original_filename: string; ingestion_status: string; ingestion_error: string | null; row_count: number | null; created_at: string };
type Query = { id: string; query_name: string | null; sql_text: string; execution_status: string; execution_duration_ms: number | null; created_at: string };
type Usage = { total_bytes: number; total_objects: number; by_layer?: Partial<Record<Layer, { bytes: number; objects: number }>> };
type Table = { id: string; name: string; current_layer: Layer };

async function overview(id: string) {
  const base = `/api/v1/workspaces/${id}`;
  const [workspace, datasets, tables, storage, metrics, activity, members, quality, queries] = await Promise.all([
    api<Workspace>(base), api<{ total: number; items: Dataset[] }>(base + "/datasets?page_size=20"),
    api<Table[]>(base + "/lakehouse/tables"), api<Usage>(base + "/lakehouse/storage/usage"),
    api<Metrics>(base + "/pipelines/metrics"), api<ActivityReport>(base + "/activity?days=14"),
    api<Member[]>(base + "/members"), api<{ items: Trust[]; total: number }>(base + "/trust/summary?limit=5"),
    api<Query[]>(base + "/sql/history"),
  ]);
  return { workspace, datasets, tables, storage, metrics, activity, members, quality, queries };
}
type Report = Awaited<ReturnType<typeof overview>>;
type Learning = { title: string; href: string; done: number; total: number } | null;
type Issue = { key: string; icon: LucideIcon; tone: "danger" | "warning"; title: string; detail: string; href: string; action: string };

function findIssues(report: Report, base: string): Issue[] {
  const issues: Issue[] = [];
  const latest = new Map<string, Run>();
  for (const run of report.activity.data?.recent ?? []) if (!latest.has(run.pipeline_id)) latest.set(run.pipeline_id, run);
  for (const run of latest.values()) {
    if (run.status === "FAILED") issues.push({ key: run.id, icon: Workflow, tone: "danger", title: `${run.name} failed on its last run`, detail: timeAgo(run.created_at), href: `${base}/pipelines?pipeline=${run.pipeline_id}`, action: "Open run" });
  }
  for (const dataset of report.datasets.data?.items ?? []) {
    if (dataset.ingestion_status === "FAILED") issues.push({ key: dataset.id, icon: Database, tone: "danger", title: `${dataset.original_filename} could not be read`, detail: dataset.ingestion_error ?? timeAgo(dataset.created_at), href: `${base}/data?dataset_id=${dataset.id}`, action: "Inspect" });
  }
  for (const asset of report.quality.data?.items ?? []) {
    if (asset.overall_score !== null && asset.overall_score < 70) issues.push({ key: asset.asset_id, icon: ListChecks, tone: "warning", title: `${asset.name} scores ${Math.round(asset.overall_score)} for quality`, detail: "Below 70 of 100", href: `${base}/quality?asset_id=${asset.asset_id}`, action: "Review" });
  }
  return issues.slice(0, 5);
}

function FirstSteps({ report, base, canWrite }: { report: Report; base: string; canWrite: boolean }) {
  const tables = report.tables.data ?? [];
  const steps = [
    { title: "Upload a file", text: "CSV, JSON, Parquet or Excel. The original is kept in Bronze.", done: !!report.datasets.data?.total, href: base + "/data?upload=1", action: "Upload" },
    { title: "Clean it into Silver", text: "Fix types, drop duplicates and publish a versioned table.", done: tables.some((table) => table.current_layer !== "BRONZE"), href: base + "/lakehouse", action: "Open lakehouse" },
    { title: "Query it with SQL", text: "Silver and Gold tables are ready to query right away.", done: !!report.queries.data?.length, href: base + "/sql", action: "Write a query" },
    { title: "Automate it", text: "Chain the steps into a pipeline you can run and schedule.", done: !!report.metrics.data?.total_runs, href: base + "/pipelines?new=1", action: "Create pipeline" },
  ];
  const next = steps.findIndex((step) => !step.done);
  if (next === -1) return null;
  return <section className="card" style={{ marginBottom: 20 }} aria-labelledby="first-steps">
    <div className="card-head"><h2 id="first-steps">Set up this workspace</h2><span className="section-note">{steps.filter((step) => step.done).length} of {steps.length} done</span></div>
    <ol className={s.steps}>{steps.map((step, index) => <li key={step.title} className={s.step} data-done={step.done} data-next={index === next}>
      <h3><span className={s.marker} aria-hidden>{step.done ? <Check size={12} /> : index + 1}</span>{step.title}{step.done && <span className="sr-status">Done</span>}</h3>
      <p>{step.text}</p>
      {index === next && canWrite && <div className={s.btnRow}><Link className="btn btn-primary btn-sm" href={step.href}>{step.action}<ArrowRight size={13} aria-hidden /></Link></div>}
    </li>)}</ol>
  </section>;
}

export default function WorkspaceOverviewPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = use(params);
  const { user } = useAuth();
  const [revision, refresh] = useState(0);
  const [report, setReport] = useState<Report | null>(null);
  const [workers, setWorkers] = useState<string | null>(null);
  const [learning, setLearning] = useState<Learning>(null);
  const base = `/workspaces/${workspaceId}`;
  useAIPageContext({ page_type: "dashboard" });

  useEffect(() => {
    if (!user) return;
    let live = true;
    void overview(workspaceId).then(async (next) => {
      if (!live) return;
      setReport(next);
      const role = next.members.data?.find((member) => member.user_id === user.id)?.role;
      if (role !== "OWNER" && role !== "ADMIN") return;
      const result = await api<{ workers: { status: string }[] }>(`/api/v1/workspaces/${workspaceId}/workers/health`);
      if (!live) return;
      const online = result.data?.workers.filter((worker) => worker.status === "ONLINE").length ?? 0;
      const sleeping = result.data?.workers.some((worker) => worker.status === "SLEEPING");
      setWorkers(result.error ? "Unavailable" : online ? `${online} online` : sleeping ? "Sleeping" : "None online");
    });
    void Promise.all([api<Progress[]>(academy + "/me"), api<Catalog>(academy + "/catalog")]).then(([progress, catalog]) => {
      if (!live || !progress.data || !catalog.data) return;
      const open = progress.data.find((item) => !item.credential);
      const course = catalog.data.courses.find((item) => item.slug === open?.course);
      if (!open || !course) return;
      const next = course.lesson_index.find((lesson) => !open.lessons[lesson.slug]);
      setLearning({
        title: course.title, done: Object.keys(open.lessons).length, total: course.lesson_count,
        href: courses + course.slug + (next ? "/lessons/" + next.slug : open.lab_passed ? "/assessment" : "/lab"),
      });
    });
    return () => { live = false; };
  }, [workspaceId, user, revision]);

  const role = report?.members.data?.find((member) => member.user_id === user?.id)?.role;
  const canWrite = role === "OWNER" || role === "ADMIN" || role === "EDITOR";
  const failed = report ? Object.entries(report).filter(([, response]) => response.error).map(([name]) => name) : [];
  const retry = () => { setReport(null); refresh((value) => value + 1); };

  if (!report) return <main className="page"><PageHeader title="Overview" /><div className="card"><SkeletonRows rows={7} label="Loading workspace overview" /></div></main>;
  if (report.workspace.error) return <main className="page"><ErrorState title="This workspace did not open" message={report.workspace.error} onRetry={retry} /></main>;

  const metrics = report.metrics.data, storage = report.storage.data, activity = report.activity.data;
  const finished = metrics ? (metrics.status_distribution.SUCCEEDED ?? 0) + (metrics.status_distribution.FAILED ?? 0) : 0;
  const issues = findIssues(report, base);
  const datasets = report.datasets.data?.items.slice(0, 5) ?? [];
  const queries = report.queries.data?.slice(0, 5) ?? [];
  const blank = report.datasets.data?.total === 0 && !queries.length && !metrics?.total_runs;

  return <main className="page">
    <PageHeader title={report.workspace.data?.name ?? "Overview"} description={report.workspace.data?.description || undefined} actions={<>
      <button type="button" className="btn btn-ai" onClick={() => window.dispatchEvent(new CustomEvent("pylake:copilot", { detail: { prompt: "Summarize the health of this workspace and recommend the next checks." } }))}><Sparkles size={15} aria-hidden />Summarize health</button>
      {canWrite && <Link className="btn" href={base + "/data?upload=1"}><Upload size={15} aria-hidden />Upload dataset</Link>}
      <Link className="btn btn-primary" href={base + "/sql"}><SquareTerminal size={15} aria-hidden />New query</Link>
    </>} />

    {failed.length > 0 && <div style={{ marginBottom: 16 }}><Notice tone="danger" action={<button type="button" className="btn btn-sm" onClick={retry}>Try again</button>}>Some information did not load: {failed.join(", ")}.</Notice></div>}
    <FirstSteps report={report} base={base} canWrite={canWrite} />

    {!blank && <nav className={s.vitals} aria-label="Workspace figures">
      <Link className={s.vital} href={base + "/data"}><span>Datasets</span><strong>{report.datasets.data?.total.toLocaleString() ?? "–"}</strong><small>Source files</small></Link>
      <Link className={s.vital} href={base + "/lakehouse"}><span>Stored</span><strong>{storage ? formatBytes(storage.total_bytes) : "–"}</strong><small>{storage ? plural(storage.total_objects, "object") : "Unavailable"}</small></Link>
      <Link className={s.vital} href={base + "/pipelines"}><span>Pipeline success</span><strong>{finished ? Math.round((100 * (metrics?.status_distribution.SUCCEEDED ?? 0)) / finished) + "%" : "–"}</strong><small>{finished ? `${metrics?.status_distribution.SUCCEEDED ?? 0} of ${plural(finished, "finished run")}` : "No finished runs"}</small></Link>
      <Link className={s.vital} href={base + "/pipelines"}><span>Average run</span><strong>{metrics?.total_runs ? formatDuration(metrics.average_duration_ms) : "–"}</strong><small>{workers ? `Workers: ${workers.toLowerCase()}` : plural(metrics?.total_runs ?? 0, "run")}</small></Link>
    </nav>}

    <div className={s.columns}>
      <div className={s.column}>
        {issues.length > 0 && <section className="card" aria-labelledby="attention"><div className="card-head"><h2 id="attention">Needs attention</h2><span className="badge" data-tone="danger">{issues.length}</span></div>
          <div className="list">{issues.map((issue) => <Link key={issue.key} className="row" href={issue.href}>
            {issue.tone === "danger" ? <CircleAlert size={16} aria-hidden style={{ color: "var(--danger)", flex: "none" }} /> : <TriangleAlert size={16} aria-hidden style={{ color: "var(--warning)", flex: "none" }} />}
            <span style={{ minWidth: 0, flex: 1 }}><strong style={{ fontWeight: 500 }}>{issue.title}</strong><span className="muted truncate-1" style={{ display: "block" }}>{issue.detail}</span></span>
            <span className="link">{issue.action}</span></Link>)}</div>
        </section>}

        <section className="card" aria-labelledby="lakehouse-section"><div className="card-head"><h2 id="lakehouse-section">Lakehouse</h2><Link className="link section-note" href={base + "/lakehouse"}>Open lakehouse</Link></div>
          <DepthProfile tables={report.tables.data ?? []} usage={storage?.by_layer} base={base} /></section>

        {!blank && <section className="card" aria-labelledby="runs"><div className="card-head"><h2 id="runs">Pipeline runs</h2><Link className="link section-note" href={base + "/pipelines"}>All pipelines</Link></div>
          {activity ? <RunActivity days={activity.days} /> : <p className="card-pad muted">Run history is unavailable.</p>}
          {!!activity?.recent.length && <div className="list" style={{ borderTop: "1px solid var(--border)" }}>{activity.recent.slice(0, 5).map((run) => <Link key={run.id} className="row" href={`${base}/pipelines?pipeline=${run.pipeline_id}`}>
            <StatusBadge status={run.status} /><span className="truncate-1" style={{ flex: 1 }}>{run.name}</span><span className="muted">{formatDuration(run.duration_ms)}</span><time className="muted" dateTime={run.created_at}>{timeAgo(run.created_at)}</time></Link>)}</div>}
        </section>}
      </div>

      <div className={s.column}>
        {!blank && <><section className="card" aria-labelledby="recent-queries"><div className="card-head"><h2 id="recent-queries">Recent queries</h2><Link className="link section-note" href={base + "/sql"}>SQL Workspace</Link></div>
          {queries.length ? <div className="list">{queries.map((query) => <Link key={query.id} className="row" href={`${base}/sql?history=${query.id}`}>
            <span style={{ minWidth: 0, flex: 1 }}><code className="mono truncate-1" style={{ display: "block" }}>{query.query_name && query.query_name !== "ask" ? query.query_name : query.sql_text.replace(/\s+/g, " ")}</code>
              <span className="muted" style={{ fontSize: "0.75rem" }}>{query.execution_status === "SUCCESS" ? formatDuration(query.execution_duration_ms) : "Failed"} · {timeAgo(query.created_at)}{query.query_name === "ask" && " · from Ask Lakehouse"}</span></span>
            {query.execution_status !== "SUCCESS" && <CircleAlert size={14} aria-hidden style={{ color: "var(--danger)", flex: "none" }} />}</Link>)}</div>
            : <EmptyState headingLevel={3} title="No queries yet">Queries you run will be listed here.</EmptyState>}
        </section>

        <section className="card" aria-labelledby="recent-data"><div className="card-head"><h2 id="recent-data">Recent datasets</h2><Link className="link section-note" href={base + "/data"}>Data Explorer</Link></div>
          {datasets.length ? <div className="list">{datasets.map((dataset) => <Link key={dataset.id} className="row" href={`${base}/data?dataset_id=${dataset.id}`}>
            <span className="truncate-1" style={{ flex: 1 }}>{dataset.original_filename}</span>{dataset.ingestion_status === "COMPLETED" ? <span className="muted">{dataset.row_count === null ? "–" : plural(dataset.row_count, "row")}</span> : <StatusBadge status={dataset.ingestion_status} />}</Link>)}</div>
            : <EmptyState headingLevel={3} title="No datasets yet">Upload a file to begin.</EmptyState>}
        </section>

        <section className="card" aria-labelledby="quality"><div className="card-head"><h2 id="quality">Data quality</h2><Link className="link section-note" href={base + "/quality"}>Quality center</Link></div>
          {report.quality.data?.items.some((asset) => asset.overall_score !== null) ? <div className="list">{report.quality.data.items.filter((asset) => asset.overall_score !== null).map((asset) => <Link key={asset.asset_id} className="row" href={`${base}/quality?asset_id=${asset.asset_id}`}>
            <span className="truncate-1" style={{ flex: 1 }}>{asset.name} <span className="muted">{asset.asset_type.toLowerCase()}</span></span>
            <span className="progress" style={{ width: 64 }} aria-hidden><i style={{ width: `${asset.overall_score}%` }} /></span><strong style={{ fontWeight: 500, minWidth: 26, textAlign: "right" }}>{Math.round(asset.overall_score ?? 0)}</strong></Link>)}</div>
            : <EmptyState headingLevel={3} title="Nothing measured yet">Open the quality center to compute a first score.</EmptyState>}
        </section></>}

        <section className="card" aria-labelledby="learning"><div className="card-head"><h2 id="learning">{learning ? "Continue learning" : "Learn the workflow"}</h2><Link className="link section-note" href="/academy">Academy</Link></div>
          <Link className="row" href={learning?.href ?? courses + intro}><GraduationCap size={17} aria-hidden style={{ color: "var(--muted)", flex: "none" }} />
            <span style={{ flex: 1, minWidth: 0 }}>{learning?.title ?? "Introduction to Data Engineering"}<span className="muted" style={{ display: "block" }}>{learning ? `${learning.done} of ${plural(learning.total, "lesson")} complete` : "Follow one order from source to lakehouse"}</span></span><ArrowRight size={15} aria-hidden /></Link>
        </section>
      </div>
    </div>
  </main>;
}
