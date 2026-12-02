"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { Activity, ArrowUpRight, BookOpen, Braces, Database, HardDrive, Layers3, LayoutDashboard, Sparkles, Upload, Workflow } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/components/auth-provider";
import { useAIPageContext } from "@/components/ai-page-context";
import { ExplorerHeader, InspectorEmpty, LayerMap, PanelTitle, formatBytes, type Layer } from "@/components/workspace/explorer";
import { RunActivity, type DailyRuns } from "@/components/workspace/run-activity";
import s from "@/components/workspace/workspace.module.css";

type Workspace = { name: string; description: string | null };
type Member = { id: string; user_id: string; role: string; email?: string; full_name?: string };
type Run = { id: string; pipeline_id: string; name: string; status: string; created_at: string; duration_ms: number | null };
type Metrics = { total_runs: number; average_duration_ms: number; status_distribution: Record<string,number> };
type ActivityReport = { days: DailyRuns[]; recent: Run[] };
type Trust = { asset_id: string; name: string; overall_score: number | null };

async function overview(id: string) {
  const base = `/api/v1/workspaces/${id}`;
  const [workspace,datasets,tables,usage,metrics,activity,members,trust] = await Promise.all([
    api<Workspace>(base), api<{total:number}>(base+"/datasets?page_size=1"),
    api<{current_layer:Layer}[]>(base+"/lakehouse/tables"), api<{total_bytes:number;total_objects:number}>(base+"/lakehouse/storage/usage"),
    api<Metrics>(base+"/pipelines/metrics"),api<ActivityReport>(base+"/activity?days=14"),
    api<Member[]>(base+"/members"),api<{items:Trust[];total:number}>(base+"/trust/summary?limit=3"),
  ]);
  return {workspace,datasets,tables,usage,metrics,activity,members,trust};
}

export default function WorkspaceOverviewPage({params}:{params:Promise<{workspaceId:string}>}) {
  const { workspaceId } = use(params);
  const { user } = useAuth();
  const [revision,refresh] = useState(0);
  const [result,setResult] = useState<Awaited<ReturnType<typeof overview>> | null>(null);
  const [workerStatus,setWorkerStatus] = useState("Checking access…");
  const base = `/workspaces/${workspaceId}`;
  useAIPageContext({page_type:"dashboard"});
  useEffect(()=>{
    let active=true;
    if (user) void overview(workspaceId).then(async report=>{
      if (!active) return;
      setResult(report);
      const role=report.members.data?.find(m=>m.user_id===user.id)?.role;
      if (role !== "OWNER" && role !== "ADMIN") { setWorkerStatus("Admin access required"); return; }
      const workers=await api<{workers:{status:string}[]}>(`/api/v1/workspaces/${workspaceId}/workers/health`);
      if (active) setWorkerStatus(workers.error ? "Unavailable" : workers.data?.workers.length ? workers.data.workers.filter(w=>w.status==="ONLINE").length+" online" : "No registered workers");
    });
    return ()=>{active=false;};
  },[workspaceId,user,revision]);
  const counts: Partial<Record<Layer,number>>={};
  if (result?.tables.data) {
    for (const key of ["BRONZE","SILVER","GOLD"] as const) counts[key]=0;
    result.tables.data.forEach(t=>{counts[t.current_layer]=(counts[t.current_layer]||0)+1;});
  }
  const metrics=result?.metrics.data, storage=result?.usage.data, activity=result?.activity.data;
  const role=result?.members.data?.find(m=>m.user_id===user?.id)?.role;
  const canWrite=role==="OWNER" || role==="ADMIN" || role==="EDITOR";
  const problems=result && Object.entries(result).filter(([,response])=>response.error);
  const retry=<button onClick={()=>refresh(n=>n+1)}>Try again</button>;
  return <main className={s.desk}>
    <ExplorerHeader title={result?.workspace.data?.name ?? "Workspace overview"} description={result?.workspace.data?.description || "Data assets, pipeline activity and workspace health."} icon={LayoutDashboard}>
      {canWrite && <Link className={s.action} href={base+"/data?upload=1"}><Upload size={14}/>Upload dataset</Link>}
      <Link className={s.primary} href={base+"/sql"}><Braces size={14}/>New query</Link>
    </ExplorerHeader>
    {!result ? <div className={s.skeleton} role="status" aria-label="Loading workspace overview"/> : result.workspace.error ? <div role="alert" className={s.alert}>{result.workspace.error}{retry}</div> : <>
    {problems && problems.length>0 && <div role="alert" className={s.alert}><span>Some workspace information is unavailable ({problems.map(([name])=>name).join(", ")}).</span>{retry}</div>}
    <section className={s.metrics} aria-label="Workspace metrics">
      {[
        {name:"Datasets",value:result.datasets.data?.total,detail:"Source files",path:"data",icon:Database},
        {name:"Lakehouse tables",value:result.tables.data?.length,detail:"Across three layers",path:"lakehouse",icon:Layers3},
        {name:"Pipeline runs",value:metrics?.total_runs,detail:metrics ? (metrics.status_distribution.SUCCEEDED ?? 0)+" successful" : "Unavailable",path:"pipelines",icon:Workflow},
        {name:"Storage used",value:storage && formatBytes(storage.total_bytes),detail:storage ? storage.total_objects+" stored objects":"Unavailable",path:"lakehouse",icon:HardDrive},
      ].map(({name,value,detail,path,icon:Icon})=><Link key={name} href={base+"/"+path} className={s.metric}><span><Icon size={14}/>{name}</span><strong>{value?.toLocaleString() ?? "—"}</strong><small>{detail}</small></Link>)}
    </section>
    <div className={s.dashboard}><div className={s.column}>
      <section className={s.panel}><PanelTitle title="Pipeline activity" href={base+"/pipelines"} linkText="Pipeline studio"/>
        {activity ? <RunActivity days={activity.days}/> : <p className={s.row}>Activity is unavailable.</p>}
        {activity?.recent.map(run=><Link key={run.id} href={base+"/pipelines?pipeline_id="+run.pipeline_id} className={s.row}>
          <span><strong>{run.name}</strong><small>{new Date(run.created_at).toLocaleString()}</small></span>
          <span className="text-right text-xs">{run.status.toLowerCase()}<small>{run.duration_ms == null ? "—" : run.duration_ms.toLocaleString()+" ms"}</small></span>
        </Link>)}
      </section>
      <section className={s.panel}><PanelTitle title="Data quality" href={base+"/quality"} linkText="Quality center"/>
        {result.trust.data?.items.length ? result.trust.data.items.map(asset=><Link key={asset.asset_id} className={s.row} href={base+"/quality?asset_id="+asset.asset_id}><strong>{asset.name}</strong><span className={s.detail}>{asset.overall_score==null?"Unmeasured":Math.round(asset.overall_score)+" / 100"}</span></Link>)
          : <InspectorEmpty title="No quality scores yet"><Link href={base+"/quality"}>Open the quality center</Link> to inspect an asset and compute its first snapshot.</InspectorEmpty>}
      </section>
      <section className={s.panel}><PanelTitle title="Workspace members"/>
        {result.members.data?.slice(0,6).map(member=><div key={member.id} className={s.row}><span><strong>{member.full_name || member.email || "Workspace member"}{member.user_id===user?.id?" (you)":""}</strong>{member.full_name && member.email && <small>{member.email}</small>}</span><span className={s.detail}>{member.role.toLowerCase()}</span></div>)}
      </section>
    </div><div className={s.column}>
      <section className={s.panel}><PanelTitle title="Medallion layers" href={base+"/lakehouse"}/><LayerMap counts={counts} base={base}/></section>
      <section className={s.panel}><PanelTitle title="Platform status"/>
        <div className={s.row}><span>Workspace API</span><span>Connected</span></div><div className={s.row}><span>Worker health</span><span>{workerStatus}</span></div><div className={s.row}><span>Average run time</span><span>{metrics?.total_runs ? metrics.average_duration_ms.toLocaleString()+" ms" : "—"}</span></div>
      </section>
      <section className={s.panel}><PanelTitle title="Workspace tools"/>
        <button className={s.row+" w-full"} onClick={()=>window.dispatchEvent(new CustomEvent("pylake:copilot",{detail:{prompt:"Summarize the health of this workspace and recommend the next checks."}}))}><span className="flex items-center gap-2"><Sparkles size={15}/>Ask Copilot about workspace health</span><ArrowUpRight size={14}/></button>
        <Link href="/workspaces#guide" className={s.row}><span className="flex items-center gap-2"><BookOpen size={15}/>Getting started</span><ArrowUpRight size={14}/></Link>
        <Link href={base+"/audit"} className={s.row} hidden={role!=="OWNER" && role!=="ADMIN"}><span className="flex items-center gap-2"><Activity size={15}/>Audit log</span><ArrowUpRight size={14}/></Link>
      </section>
    </div></div></>}
  </main>;
}
