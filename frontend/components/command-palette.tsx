"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Command as CommandIcon, CornerDownLeft, Search } from "lucide-react";
import { api } from "@/lib/api";

export type Command = { label:string; group:string; run:()=>void };
type Resource = {id:string; name:string};

export function CommandPalette({commands,workspaceId,close}:{commands:Command[];workspaceId?:string;close:()=>void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [query,setQuery] = useState("");
  const [index,setIndex] = useState(0);
  const [resources,setResources] = useState<Command[]>([]);
  const [datasets,setDatasets] = useState<Command[]>([]);
  const [failure,setFailure] = useState("");
  const base = "/api/v1/workspaces/" + workspaceId;
  useEffect(() => { const el=dialog.current; el?.showModal();return ()=>el?.close(); },[]);
  useEffect(() => {
    if (!workspaceId) return;
    const ctrl = new AbortController();
    Promise.all([api<Resource[]>(base+"/pipelines",{signal:ctrl.signal}), api<Resource[]>(base+"/sql/saved",{signal:ctrl.signal})]).then(([pipes,saved])=>{
      if (ctrl.signal.aborted) return;
      setResources([
        ...(pipes.data??[]).map(p=>({label:p.name,group:"Pipeline",run:()=>router.push(`/workspaces/${workspaceId}/pipelines?pipeline=${p.id}`)})),
        ...(saved.data??[]).map(q=>({label:q.name,group:"Saved SQL",run:()=>router.push(`/workspaces/${workspaceId}/sql?saved=${q.id}`)}))
      ]);
      if(pipes.error || saved.error) setFailure("Some workspace resources could not be loaded.");
    });
    return ()=>ctrl.abort();
  },[workspaceId,base,router]);
  useEffect(()=>{
    if (!workspaceId) return;
    const ctrl=new AbortController();
    const timer=setTimeout(async()=>{
      const result=await api<{items:Resource[]}>(base+"/datasets?page_size=20&search="+encodeURIComponent(query.trim()),{signal:ctrl.signal});
      if(ctrl.signal.aborted)return;
      setDatasets((result.data?.items??[]).map(d=>({label:d.name,group:"Dataset",run:()=>router.push(`/workspaces/${workspaceId}/data?dataset_id=${d.id}`)})));
      if(result.error)setFailure("Dataset search is unavailable.");
    },140);
    return ()=>{clearTimeout(timer);ctrl.abort();};
  },[workspaceId,base,query,router]);
  const matches=useMemo(()=>[...commands,...datasets,...resources].filter(c=>(c.label+" "+c.group).toLowerCase().includes(query.trim().toLowerCase())),[commands,datasets,resources,query]);
  const current=Math.max(0,Math.min(index,matches.length-1));
  useEffect(()=>{document.getElementById("command-option-"+current)?.scrollIntoView({block:"nearest"});},[current]);
  const select=(item?:Command)=>{if(item){close();item.run();}};
  return <dialog className="obs-dialog" ref={dialog} onCancel={close} onClick={e=>{if(e.target===dialog.current)close();}} aria-label="Command center">
    <div className="obs-command-head"><Search size={20}/><input autoFocus aria-label="Search workspace commands and resources" role="combobox" aria-expanded="true" aria-controls="command-results" aria-activedescendant={matches.length?"command-option-"+current:undefined} value={query} placeholder="Search pages, data and commands…" onChange={e=>{setQuery(e.target.value);setIndex(0);}} onKeyDown={e=>{
      if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();setIndex((current+(e.key==="ArrowDown"?1:-1)+matches.length)%Math.max(1,matches.length));}
      if(e.key==="Enter"){e.preventDefault();select(matches[current]);}
    }}/><button onClick={close} aria-label="Close commands"><kbd>Esc</kbd></button></div>
    <div id="command-results" role="listbox" aria-label="Search results" className="obs-command-results">
      {matches.map((item,i)=><button key={item.group+"-"+item.label+"-"+i} type="button" tabIndex={-1} role="option" id={"command-option-"+i} aria-selected={current===i} onMouseEnter={()=>setIndex(i)} onClick={()=>select(item)}><span>{item.label}</span><small>{item.group}</small></button>)}
      {!matches.length && <p role="status">No results for “{query}”. Try another resource or page name.</p>}
    </div><footer><CommandIcon size={13}/>Command center <span>{failure || "↑ ↓ to navigate"}</span><CornerDownLeft size={13}/> Open</footer>
  </dialog>;
}
