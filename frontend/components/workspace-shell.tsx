"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Boxes, Check, ChevronDown, ChevronRight, ChevronsUpDown, Menu, Moon, PanelLeftClose, PanelLeftOpen, PanelRightOpen, Search, Sparkles, Sun, Trophy, X } from "lucide-react";
import { useClerk, useUser } from "@clerk/nextjs";
import { useTheme } from "./theme-provider";
import { PyLakeIcon, PyLakeLogo } from "./pylake-brand";
import { AIPageContextProvider, useCurrentAIPageContext } from "./ai-page-context";
import { sections, directoryItem } from "./workspace-navigation";
import { api } from "@/lib/api";
import type { Command } from "./command-palette";

const Palette=dynamic(()=>import("./command-palette").then(m=>m.CommandPalette));
const Chat=dynamic(()=>import("./ai-copilot-chat").then(m=>m.AICopilotChat),{loading:()=> <p role="status" className="p-4">Opening Copilot…</p>});
type Workspace={id:string;name:string;slug:string};

function Shell({children}:{children:ReactNode}){
  const pathname=usePathname();
  const router=useRouter();
  const {user}=useUser();
  const {signOut}=useClerk();
  const {theme,setTheme}=useTheme();
  const workspaceId=pathname.split("/")[2];
  const page=pathname.split("/")[3]??"";
  const base=workspaceId?"/workspaces/"+workspaceId:"/workspaces";
  const context=useCurrentAIPageContext(pathname);
  const [workspaces,setWorkspaces]=useState<Workspace[]>([]);
  const [collapsed,setCollapsed]=useState(false);
  const [commands,setCommands]=useState(false);
  const [panel,setPanel]=useState(false);
  const [suggestion,setSuggestion]=useState<{text:string;version:number}>({text:"",version:0});
  const [panelWidth,setPanelWidth]=useState(440);
  const [notice,setNotice]=useState("");
  const [offline,setOffline]=useState(false);
  const drawer=useRef<HTMLDialogElement>(null);
  const account=useRef<HTMLDetailsElement>(null);
  const current=workspaces.find(w=>w.id===workspaceId);
  const active=workspaceId?sections.flatMap(s=>s.items).find(i=>i.path===page)??directoryItem:directoryItem;
  const url=(part:string)=>base+(part?"/"+part:"");
  const loadWorkspaces=useCallback(async()=>{
    const result=await api<Workspace[]>("/api/v1/workspaces");
    if(result.data)setWorkspaces(result.data);
  },[]);
  useEffect(()=>{
    const timer=setTimeout(()=>{void loadWorkspaces();setCollapsed(localStorage.getItem("pylake-sidebar")==="collapsed");setOffline(!navigator.onLine);},0);
    const connectivity=()=>setOffline(!navigator.onLine);
    const shortcut=(e:KeyboardEvent)=>{
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){e.preventDefault();setCommands(v=>!v);drawer.current?.close();}
      if(e.key==="Escape"){setPanel(false);document.querySelectorAll<HTMLDetailsElement>(".obs-shell details[open]").forEach(d=>d.open=false);}
    };
    const dismiss=(e:PointerEvent)=>{document.querySelectorAll<HTMLDetailsElement>(".obs-shell details[open]").forEach(d=>{if(!d.contains(e.target as Node))d.open=false;});};
    const open=(e:Event)=>{setPanel(true);const text=(e as CustomEvent<{prompt?:string}>).detail?.prompt;if(text)setSuggestion(s=>({text,version:s.version+1}));};
    window.addEventListener("keydown",shortcut);document.addEventListener("pointerdown",dismiss);window.addEventListener("pylake:copilot",open);
    window.addEventListener("online",connectivity);window.addEventListener("offline",connectivity);window.addEventListener("pylake:workspaces",loadWorkspaces);
    return ()=>{clearTimeout(timer);window.removeEventListener("keydown",shortcut);document.removeEventListener("pointerdown",dismiss);window.removeEventListener("pylake:copilot",open);window.removeEventListener("online",connectivity);window.removeEventListener("offline",connectivity);window.removeEventListener("pylake:workspaces",loadWorkspaces);};
  },[loadWorkspaces]);
  const toggle=()=>setCollapsed(v=>{localStorage.setItem("pylake-sidebar",v?"expanded":"collapsed");return !v;});
  const closeMenus=()=>{drawer.current?.close();document.querySelectorAll<HTMLDetailsElement>(".obs-shell details[open]").forEach(d=>d.open=false);};
  const commandItems:Command[]=[
    ...(workspaceId?sections.flatMap(s=>s.items.map(i=>({label:i.label,group:s.name,run:()=>router.push(url(i.path))}))):[]),
    ...workspaces.map(w=>({label:w.name,group:"Switch workspace",run:()=>router.push("/workspaces/"+w.id)})),
    {label:"Engineering Arena",group:"Engineering",run:()=>router.push("/arena")},
    {label:"Manage workspaces",group:"Workspace",run:()=>router.push("/workspaces")},
    {label:"Switch to "+(theme==="dark"?"light":"dark")+" appearance",group:"Preference",run:()=>setTheme(theme==="dark"?"light":"dark")},
    ...(workspaceId?[{label:"Open contextual Copilot",group:"Action",run:()=>setPanel(true)}]:[])
  ];
  function sidebar(compact:boolean,mobile=false){return <>
    <div className="obs-brand"><Link aria-label="PyLake workspaces" href="/workspaces" onClick={closeMenus}>{compact?<PyLakeIcon size={30}/>:<PyLakeLogo size={32} theme={theme}/>}</Link>
      {!compact&&<button className="obs-icon" aria-label={mobile?"Close navigation":"Collapse sidebar"} onClick={mobile?closeMenus:toggle}>{mobile?<X size={17}/>:<PanelLeftClose size={16}/>}</button>}</div>
    {workspaceId&&<details className="obs-switch"><summary title="Switch workspace" aria-label="Switch workspace"><span className="obs-workspace-glyph"><Boxes size={17}/></span>{!compact&&<><span>{current?.name??"Workspace"}</span><ChevronsUpDown size={13}/></>}</summary><div className="obs-menu">{workspaces.map(w=><Link onClick={closeMenus} key={w.id} href={"/workspaces/"+w.id}>{w.name}{w.id===workspaceId&&<Check size={14}/>}</Link>)}<Link onClick={closeMenus} href="/workspaces">Manage workspaces</Link><Link href="/academy" onClick={closeMenus}>PyLake Academy</Link><Link href="/docs" onClick={closeMenus}>Documentation</Link></div></details>}
    <nav aria-label={mobile?"Mobile workspace navigation":"Workspace navigation"}>{workspaceId?sections.map(section=><div key={section.name} className="obs-navgroup">{!compact&&<p>{section.name}</p>}{section.items.map(item=><Link key={item.path} href={url(item.path)} onClick={closeMenus} aria-current={page===item.path?"page":undefined} title={item.label} aria-label={item.label}><item.icon size={16} strokeWidth={1.7}/>{!compact&&item.label}</Link>)}</div>):<Link href="/workspaces" aria-current="page" aria-label="Workspaces"><Boxes size={16}/>{!compact&&"Workspaces"}</Link>}</nav>
    {workspaceId&&<Link className="obs-navgroup" style={{display:"flex",alignItems:"center",gap:10,padding:"8px 12px",fontSize:13,color:"var(--secondary)"}} href="/arena" onClick={closeMenus}><Trophy size={16} strokeWidth={1.7}/>{!compact&&"Engineering Arena"}</Link>}
    <div className="obs-rail-foot">{compact?<button aria-label="Expand sidebar" className="obs-icon" onClick={toggle}><PanelLeftOpen size={17}/></button>:<button onClick={()=>{closeMenus();setCommands(true);}}><Search size={15}/>Command center <kbd>⌘ K</kbd></button>}</div>
  </>;}
  return <div className="obs-shell" data-compact={collapsed}>
    <a className="obs-skip" href="#workspace-content">Skip to content</a>
    <aside className="obs-rail">{sidebar(collapsed)}</aside>
    <dialog ref={drawer} className="obs-drawer" aria-label="Workspace menu" onClick={e=>{if(e.target===e.currentTarget)drawer.current?.close();}}><div>{sidebar(false,true)}</div></dialog>
    <div className="obs-work"><header className="obs-bar">
      <button className="obs-icon obs-hamburger" aria-label="Open navigation" onClick={()=>drawer.current?.showModal()}><Menu size={19}/></button>
      <nav className="obs-crumb" aria-label="Breadcrumb"><Link href="/workspaces" title="All workspaces"><Boxes size={16}/></Link><ChevronRight size={13}/>{workspaceId&&<><Link className="obs-crumb-workspace" href={base}>{current?.name??"Workspace"}</Link><ChevronRight className="obs-crumb-workspace" size={13}/></>}<strong>{active.label}</strong></nav>
      <div className="obs-tools"><button className="obs-search" aria-label="Search workspace commands" onClick={()=>setCommands(true)}><Search size={16}/><span>Search</span><kbd>⌘ K</kbd></button>
        {workspaceId&&<button className="obs-copilot-button" aria-expanded={panel} aria-label="Open AI Copilot" onClick={()=>setPanel(!panel)}><Sparkles size={15}/><span>Copilot</span></button>}
        <button className="obs-icon" aria-label="Toggle theme" title="Toggle appearance" onClick={()=>setTheme(theme==="dark"?"light":"dark")}>{theme==="dark"?<Sun size={16}/>:<Moon size={16}/>}</button>
        <details ref={account} className="obs-account"><summary aria-label="Account menu" title="Account menu"><span>{user?.fullName?.trim().slice(0,1).toUpperCase()||"U"}</span><ChevronDown size={12}/></summary><div className="obs-menu"><strong>{user?.fullName}</strong><small>{user?.primaryEmailAddress?.emailAddress}</small><Link href="/workspaces" onClick={closeMenus}>Manage workspaces</Link>{workspaceId&&<Link href={url("settings")} onClick={closeMenus}>Workspace settings</Link>}<button onClick={async()=>{try { await signOut({redirectUrl:"/login"}); } catch { setNotice("Sign out failed. Please try again."); }}}>Sign out</button></div></details>
      </div></header>
      {(offline||notice)&&<div role="status" className="obs-notice">{offline?"You’re offline. Reconnect to refresh workspace data.":notice}</div>}
      <div id="workspace-content" tabIndex={-1} className="obs-content" data-view={page || "overview"}>{children}</div>
    </div>
    {commands&&<Palette workspaceId={workspaceId} commands={commandItems} close={()=>setCommands(false)}/>}
    {panel&&workspaceId&&<aside aria-label="Contextual AI Copilot" className="obs-copilot" style={{"--panel-width":panelWidth+"px"} as CSSProperties}><div className="obs-panel-head"><Sparkles size={16}/><strong>Copilot</strong><span>{active.label}</span><Link href={url("ai")} aria-label="Open full Copilot" onClick={()=>setPanel(false)}><PanelRightOpen size={16}/></Link><button aria-label="Close AI Copilot" onClick={()=>setPanel(false)}><X size={17}/></button></div>
      <label className="obs-resize">Panel width<input type="range" min={340} max={760} step={10} value={panelWidth} onChange={e=>setPanelWidth(Number(e.target.value))}/></label>
      <Chat workspaceId={workspaceId} compact pageContext={context} suggestion={suggestion}/></aside>}
  </div>;
}

export default function WorkspaceShell({children}:{children:ReactNode}){
  return <AIPageContextProvider><Shell>{children}</Shell></AIPageContextProvider>;
}
