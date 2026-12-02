"use client";

import { AutopilotLink } from "@/components/autopilot/AutopilotLink";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CheckCheck, ChevronLeft, ChevronRight, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/components/auth-provider";
import { useAIPageContext } from "@/components/ai-page-context";
import { TrustPassport } from "@/components/trust/TrustPassport";
import { ExplorerHeader, InspectorEmpty, PanelTitle } from "@/components/workspace/explorer";
import s from "@/components/workspace/workspace.module.css";

type Asset = { asset_id:string; name:string; asset_type:string; overall_score:number|null; computed_at:string|null };
type Summary = {items: Asset[]; total:number};
type PageProps = {params:Promise<{workspaceId:string}>; searchParams:Promise<{asset_id?:string}>};
const pageSize=20;

export default function QualityPage({params,searchParams}:PageProps) {
  const {workspaceId}=use(params), {asset_id:assetId}=use(searchParams);
  const {user}=useAuth();
  const [search,setSearch]=useState("");
  const [page,setPage]=useState(0);
  const [summary,setSummary]=useState<Summary|null>(null);
  const [error,setError]=useState("");
  const [canEdit,setCanEdit]=useState(false);
  const [revision,refresh]=useState(0);
  const base=`/api/v1/workspaces/${workspaceId}`;
  useAIPageContext({page_type:"quality",catalog_asset_id:assetId});
  useEffect(()=>{
    if (!user) return;
    let active=true;
    api<{role:string;user_id:string}[]>(base+"/members").then(response=>{
      if(active) setCanEdit(["OWNER","ADMIN","EDITOR"].includes(response.data?.find(m=>m.user_id===user.id)?.role || ""));
    });
    return ()=>{active=false;};
  },[base,user]);
  useEffect(()=>{
    if (!user) return;
    let active=true;
    const timer=window.setTimeout(()=>{
      setSummary(null); setError("");
      const query=new URLSearchParams({limit:String(pageSize),offset:String(page*pageSize),search});
      api<Summary>(base+"/trust/summary?"+query).then(response=>{
        if(active) {setSummary(response.data ?? null);setError(response.error || "");}
      });
    },120);
    return ()=>{active=false;window.clearTimeout(timer);};
  },[base,user,page,search,revision]);
  return <main className={s.desk}><ExplorerHeader icon={ShieldCheck} title="Data quality" description="Inspect measured trust, rule results and freshness for workspace assets.">
    <Link className={s.action} href={`/workspaces/${workspaceId}/catalog`}>Data catalog <ArrowUpRight size={14}/></Link>
  </ExplorerHeader>
  <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(240px,.72fr)_minmax(0,1.6fr)]">
    <section className={s.panel+" self-start"}><PanelTitle title="Asset health"/>
      <div className="border-b border-[var(--border)] p-3"><input className={s.search+" w-full"} aria-label="Find quality assets" placeholder="Find an asset…" value={search} onChange={e=>{setPage(0);setSearch(e.target.value);}} /></div>
      {error ? <p className={s.alert} role="alert">{error}<button onClick={()=>refresh(n=>n+1)}>Retry</button></p> : !summary ? <div className={s.skeleton} role="status" aria-label="Loading quality scores"/> : !summary.items.length ? <InspectorEmpty title="No matching assets">{search ? "Try another asset name." : <Link href={`/workspaces/${workspaceId}/data`}>Import a dataset to start measuring quality.</Link>}</InspectorEmpty> : <>
      {summary.items.map(asset=><Link key={asset.asset_id} href={`/workspaces/${workspaceId}/quality?asset_id=${asset.asset_id}`} scroll={false} aria-current={assetId===asset.asset_id?"true":undefined} className={s.row+" aria-current:bg-[var(--accent-soft)]"}><span><strong>{asset.name}</strong><small>{asset.asset_type.toLowerCase()} · {asset.computed_at ? new Date(asset.computed_at).toLocaleDateString():"No snapshot"}</small></span><span className={s.detail}>{asset.overall_score==null?"Unmeasured":Math.round(asset.overall_score)+" / 100"}</span></Link>)}
      <div className={s.row}><span className={s.detail}>{page*pageSize+1}–{Math.min((page+1)*pageSize,summary.total)} of {summary.total}</span><span className="flex gap-1"><button className={s.smallButton} disabled={page===0} aria-label="Previous assets" onClick={()=>setPage(page-1)}><ChevronLeft size={14}/></button><button className={s.smallButton} disabled={(page+1)*pageSize>=summary.total} aria-label="Next assets" onClick={()=>setPage(page+1)}><ChevronRight size={14}/></button></span></div></>}
    </section>
    <section className={s.panel+" p-4"}>{assetId ? <><div className="mb-4 flex items-center gap-2 text-sm font-medium"><CheckCheck size={16}/>{summary?.items.find(a=>a.asset_id===assetId)?.name ?? "Asset trust passport"}</div><AutopilotLink workspaceId={workspaceId} label="Plan quality checks" objective="Propose quality checks using this asset and its profile." context={{ catalog_asset_id: assetId }} /><TrustPassport key={workspaceId+assetId} workspaceId={workspaceId} assetId={assetId} canEdit={canEdit} onComputed={()=>refresh(n=>n+1)}/></> : <InspectorEmpty title="Inspect a trust passport">Choose an asset to see its measured dimensions, historical scores and validation rules.</InspectorEmpty>}</section>
  </div></main>;
}
