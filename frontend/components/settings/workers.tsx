"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CircleOff, Moon, Radio } from "lucide-react";
import { Badge, Notice, SkeletonRows } from "@/components/ui/feedback";
import { api } from "@/lib/api";
import { plural, timeAgo } from "@/lib/format";
import s from "./settings.module.css";

type Worker = { worker_id: string; last_seen_at: string; status: string; active_job_id: string | null };

/** Runs need a worker. This answers the first question when a run stays queued. */
export function Workers({ workspaceId }: { workspaceId: string }) {
  const [workers, setWorkers] = useState<Worker[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    const load = async () => {
      const result = await api<{ workers: Worker[] }>(`/api/v1/workspaces/${workspaceId}/workers/health`);
      if (!live) return;
      setError(result.error ?? "");
      if (result.data) setWorkers(result.data.workers);
    };
    void load();
    const timer = window.setInterval(() => void load(), 15000);
    return () => { live = false; window.clearInterval(timer); };
  }, [workspaceId]);
  if (error && !workers) return <div className="card-pad"><Notice tone="danger">{error}</Notice></div>;
  if (!workers) return <SkeletonRows rows={1} label="Checking workers" />;
  const online = workers.filter((worker) => worker.status !== "STALE"), gone = workers.length - online.length;
  return <>
    {!online.length && <div className="card-pad"><Notice tone="warning"><strong>No worker is connected.</strong> Pipeline runs wait in the queue until one starts. <Link className="link" href="/docs/pipeline-lab#diagnose-a-queued-run">Why runs stay queued</Link></Notice></div>}
    {online.length > 0 && <ul className="list">{online.map((worker) => <li key={worker.worker_id} className={s.worker}>{worker.status === "SLEEPING" ? <Badge tone="neutral" icon={Moon}>Sleeping</Badge> : <Badge tone={worker.active_job_id ? "live" : "success"} icon={Radio}>{worker.active_job_id ? "Running a job" : "Online"}</Badge>}<code className="truncate-1">{worker.worker_id}</code><small>Seen {timeAgo(worker.last_seen_at)}</small></li>)}</ul>}
    {online.length > 0 && online.every((worker) => worker.status === "SLEEPING") && <p className={s.gone}>Nothing has run for a while, so the worker checks less often. A new run can take up to 15 minutes to start. Runs that are already scheduled still start on time.</p>}
    {gone > 0 && <p className={s.gone}><CircleOff size={13} aria-hidden />{plural(gone, "earlier worker")} no longer connected. The last one was seen {timeAgo(workers.filter((worker) => worker.status === "STALE")[0].last_seen_at)}.</p>}
  </>;
}
