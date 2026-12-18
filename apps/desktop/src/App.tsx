import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import packageInfo from "../package.json";

type Theme = "dark" | "light";
type Section = "Home" | "Workspaces" | "Data Explorer" | "Lakehouse" | "SQL Studio" | "Notebook Studio" | "Pipeline Studio" | "Data Quality" | "Visual Analytics" | "AI Copilot" | "Connections" | "Academy" | "Arena" | "Activity" | "System Monitor" | "Settings";
type Workspace = { id: string; name: string };
type Dataset = { id: string; name: string; source_format: string; schema_json: string };
type Result = { columns: { name: string; type: string }[]; rows: Record<string, unknown>[]; returned_rows: number; truncated: boolean };
type Tab = { id: number; name: string; sql: string };
type History = { id: string; sql_text: string; rows_returned: number; created_at: string };

const sections: Section[] = ["Home", "Workspaces", "Data Explorer", "Lakehouse", "SQL Studio", "Notebook Studio", "Pipeline Studio", "Data Quality", "Visual Analytics", "AI Copilot", "Connections", "Academy", "Arena", "Activity", "System Monitor", "Settings"];
const available = new Set<Section>(["Home", "Workspaces", "Data Explorer", "SQL Studio", "Settings"]);
const preference = (key: string, fallback: string) => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
function readTabs(): Tab[] {
  try {
    const value: unknown = JSON.parse(preference("pylake.desktop.sql.tabs", "[]"));
    if (Array.isArray(value) && value.length && value.length <= 20 && value.every(item => typeof item.id === "number" && typeof item.name === "string" && typeof item.sql === "string")) return value;
  } catch { /* use starter query */ }
  return [{ id: 1, name: "Query 1", sql: "SELECT * FROM orders LIMIT 100;" }];
}

function Table({ result }: { result: Result }) {
  const [scrollTop, setScrollTop] = useState(0);
  const rowHeight = 38;
  const start = Math.min(Math.max(0, result.rows.length - 1), Math.max(0, Math.floor(scrollTop / rowHeight) - 5));
  const end = Math.min(result.rows.length, start + 24);
  return <div className="table-wrap" role="region" aria-label="Query results" tabIndex={0} onScroll={event => setScrollTop(event.currentTarget.scrollTop)}><table><thead><tr>{result.columns.map(column => <th key={column.name} title={column.type}>{column.name}<small>{column.type}</small></th>)}</tr></thead><tbody><tr aria-hidden="true"><td colSpan={result.columns.length} style={{ height: start * rowHeight, padding: 0, border: 0 }} /></tr>{result.rows.slice(start, end).map((row, offset) => <tr key={start + offset}>{result.columns.map(column => <td key={column.name}>{row[column.name] == null ? <em>NULL</em> : String(row[column.name])}</td>)}</tr>)}<tr aria-hidden="true"><td colSpan={result.columns.length} style={{ height: (result.rows.length - end) * rowHeight, padding: 0, border: 0 }} /></tr></tbody></table></div>;
}

export function App() {
  const [theme, setTheme] = useState<Theme>(() => preference("pylake.desktop.theme", "dark") === "light" ? "light" : "dark");
  const [collapsed, setCollapsed] = useState(false);
  const [section, setSection] = useState<Section>("Home");
  const [ready, setReady] = useState(false);
  const [engineError, setEngineError] = useState("");
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspaceId, setWorkspaceId] = useState(() => preference("pylake.desktop.workspace", ""));
  const [newName, setNewName] = useState("");
  const [renameName, setRenameName] = useState("");
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [datasetId, setDatasetId] = useState("");
  const [preview, setPreview] = useState<Result | null>(null);
  const [tabs, setTabs] = useState<Tab[]>(readTabs);
  const [tabId, setTabId] = useState(() => readTabs()[0].id);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [lastExecutedSql, setLastExecutedSql] = useState("");
  const [history, setHistory] = useState<History[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const workspace = workspaces.find(item => item.id === workspaceId);
  const tab = tabs.find(item => item.id === tabId)!;

  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem("pylake.desktop.theme", theme); } catch { /* optional */ } }, [theme]);
  useEffect(() => { try { localStorage.setItem("pylake.desktop.workspace", workspaceId); } catch { /* optional */ } }, [workspaceId]);
  useEffect(() => { try { localStorage.setItem("pylake.desktop.sql.tabs", JSON.stringify(tabs)); } catch { /* optional */ } }, [tabs]);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setPaletteOpen(true); }
      if (event.key === "Escape") { setPaletteOpen(false); setAboutOpen(false); }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);
  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const status = await invoke<{ ready: boolean; error?: string }>("engine_status");
        if (active) { setReady(status.ready); setEngineError(status.error ?? ""); }
      } catch { if (active) setEngineError("Open this interface in PyLake Desktop to use local data."); }
    };
    void check();
    const timer = window.setInterval(check, 1500);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  const loadWorkspaces = useCallback(async () => {
    if (!ready) return;
    try {
      const items = await invoke<Workspace[]>("list_workspaces");
      setWorkspaces(items);
      setWorkspaceId(current => items.some(item => item.id === current) ? current : items[0]?.id ?? "");
      setError("");
    } catch (failure) { setError(message(failure)); }
  }, [ready]);
  useEffect(() => { void loadWorkspaces(); }, [loadWorkspaces]);

  const loadDatasets = useCallback(async () => {
    if (!ready || !workspaceId) { setDatasets([]); return; }
    try {
      const items = await invoke<Dataset[]>("list_datasets", { workspaceId });
      setDatasets(items);
      setDatasetId(current => items.some(item => item.id === current) ? current : items[0]?.id ?? "");
      setError("");
    } catch (failure) { setError(message(failure)); }
  }, [ready, workspaceId]);
  useEffect(() => { void loadDatasets(); setPreview(null); setResult(null); }, [loadDatasets]);
  useEffect(() => {
    if (!ready || !workspaceId) { setHistory([]); return; }
    void invoke<History[]>("query_history", { workspaceId }).then(setHistory).catch(() => setHistory([]));
  }, [ready, workspaceId]);

  const act = async (label: string, action: () => Promise<void>) => {
    setBusy(label); setError("");
    try { await action(); } catch (failure) { setError(message(failure)); }
    finally { setBusy(""); }
  };
  const create = () => act("Creating workspace", async () => {
    const created = await invoke<Workspace>("create_workspace", { name: newName.trim() });
    setNewName(""); await loadWorkspaces(); setWorkspaceId(created.id); setSection("Data Explorer");
  });
  const rename = () => act("Renaming workspace", async () => {
    await invoke("rename_workspace", { workspaceId, name: renameName.trim() });
    setRenameName(""); await loadWorkspaces();
  });
  const importFile = () => act("Importing dataset", async () => {
    await invoke("import_dataset", { workspaceId }); await loadDatasets();
  });
  const inspect = (id: string) => act("Loading preview", async () => {
    setDatasetId(id); setPreview(await invoke<Result>("preview_dataset", { workspaceId, datasetId: id }));
  });
  const run = () => act("Running query", async () => {
    const value = await invoke<Result>("run_sql", { workspaceId, sql: tab.sql });
    setResult(value); setLastExecutedSql(tab.sql);
    setHistory(await invoke<History[]>("query_history", { workspaceId }));
  });
  const exportResult = (format: "csv" | "parquet") => act("Exporting results", async () => {
    await invoke("export_results", { workspaceId, sql: lastExecutedSql, format });
  });
  const setSql = (sql: string) => setTabs(current => current.map(item => item.id === tabId ? { ...item, sql } : item));
  const addTab = () => { const id = Date.now(); setTabs(current => [...current, { id, name: `Query ${current.length + 1}`, sql: "" }]); setTabId(id); };
  const selected = datasets.find(item => item.id === datasetId);
  const schema = selected ? JSON.parse(selected.schema_json) as { columns: { name: string; type: string; nullable: boolean }[]; row_count: number } : null;

  return <div className="desktop"><a className="skip" href="#main">Skip to content</a>
    {paletteOpen && <div className="palette-backdrop" onClick={() => setPaletteOpen(false)}><div className="palette" role="dialog" aria-modal="true" aria-label="Command palette" onClick={event => event.stopPropagation()}><input autoFocus aria-label="Search commands" placeholder="Go to…" value={paletteQuery} onChange={event => setPaletteQuery(event.target.value)}/><div>{sections.filter(item => item.toLowerCase().includes(paletteQuery.toLowerCase())).map(item => <button key={item} onClick={() => { setSection(item); setPaletteOpen(false); setPaletteQuery(""); }}>{item}</button>)}</div></div></div>}
    {aboutOpen && <div className="palette-backdrop" onClick={() => setAboutOpen(false)}><div className="about-dialog" role="dialog" aria-modal="true" aria-labelledby="about-title" onClick={event => event.stopPropagation()}><p className="eyebrow">WINDOWS DEVELOPER PREVIEW</p><h2 id="about-title">About PyLake Desktop</h2><p>Version {packageInfo.version} · Windows x64</p><p>The local Python engine is bundled with this application. Data stays in local workspaces unless you explicitly export it.</p><p>CSV and Parquet import, dataset inspection, and read-only DuckDB SQL are available in this alpha. Other sections are planned.</p><button onClick={() => setAboutOpen(false)}>Close</button></div></div>}
    <aside className={collapsed ? "sidebar collapsed" : "sidebar"} aria-label="Main navigation">
      <div className="brand"><svg viewBox="0 0 40 40" width="32" height="32" aria-hidden="true"><path d="M20 2 37 13 20 38 3 13Z" fill="#5F548B"/><path d="m20 2 5 11H3Z" fill="#D4CFFC"/><path d="m20 2 17 11H25Z" fill="#9082C3"/><path d="m3 13 12 2 5 23Z" fill="#8276BB"/><path d="m15 15 10-2-5 25Z" fill="#B5A7F3"/><path d="m25 13 12 0-17 25Z" fill="#51456F"/></svg>{!collapsed && <strong>PyLake <span>Desktop</span></strong>}</div>
      <nav>{sections.map(item => <button key={item} type="button" className={section === item ? "active" : ""} onClick={() => { setSection(item); setError(""); }} title={collapsed ? item : undefined} aria-current={section === item ? "page" : undefined}><span className="nav-dot" aria-hidden="true"/>{!collapsed && item}</button>)}</nav>
      <button className="collapse" type="button" onClick={() => setCollapsed(value => !value)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>{collapsed ? "»" : "« Collapse"}</button>
    </aside>
    <div className="frame"><header className="titlebar"><span><span className={ready ? "status-dot" : "status-dot offline"}/>{ready ? "LOCAL ENGINE READY" : engineError || "STARTING LOCAL ENGINE"}</span><span className="title">{section}</span><button className="version" type="button" onClick={() => setAboutOpen(true)} aria-label="About PyLake Desktop">v{packageInfo.version} · About</button></header>
      <main id="main" tabIndex={-1}>
        {error && <div className="error" role="alert">{error}</div>}
        {busy && <div className="loading" role="status">{busy}…</div>}
        {section === "Home" && <><p className="eyebrow">YOUR DATA WORKSPACE</p><h1>Build close to your data.</h1><p className="lead">A private workspace for local datasets and SQL. Your data stays on this device.</p><div className="mode-card"><strong>{ready ? "Local engine ready" : "Local engine starting"}</strong><p>{ready ? `${workspaces.length} workspace${workspaces.length === 1 ? "" : "s"} available` : engineError || "Preparing local storage…"}</p></div><div className="cards"><article><h2>Workspaces</h2><p>Create or reopen a local workspace.</p><button onClick={() => setSection("Workspaces")}>Open workspaces</button></article><article><h2>SQL Studio</h2><p>Query imported data with DuckDB.</p><button onClick={() => setSection("SQL Studio")}>Open SQL Studio</button></article></div></>}
        {section === "Workspaces" && <><p className="eyebrow">LOCAL STORAGE</p><h1>Workspaces</h1><p className="lead">Workspaces are saved on this device and reopen after restart.</p><form className="create-row" onSubmit={event => { event.preventDefault(); void create(); }}><input aria-label="New workspace name" placeholder="Workspace name" maxLength={200} value={newName} onChange={event => setNewName(event.target.value)}/><button disabled={!ready || !!busy || !newName.trim()}>Create workspace</button></form><div className="list">{workspaces.length ? workspaces.map(item => <button key={item.id} className={workspaceId === item.id ? "selected" : ""} onClick={() => { setWorkspaceId(item.id); setSection("Data Explorer"); }}>{item.name}<span>Open →</span></button>) : <p>No workspaces yet. Create one to begin.</p>}</div>{workspace && <form className="create-row" onSubmit={event => { event.preventDefault(); void rename(); }}><input aria-label="Rename selected workspace" placeholder={`Rename ${workspace.name}`} maxLength={200} value={renameName} onChange={event => setRenameName(event.target.value)}/><button disabled={!ready || !!busy || !renameName.trim()}>Rename selected</button></form>}</>}
        {section === "Data Explorer" && <><p className="eyebrow">LOCAL DATA</p><h1>Data Explorer</h1><div className="toolbar"><select aria-label="Workspace" value={workspaceId} onChange={event => setWorkspaceId(event.target.value)}><option value="">Choose workspace</option>{workspaces.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select><button disabled={!ready || !workspaceId || !!busy} onClick={() => void importFile()}>Import CSV or Parquet…</button></div>{!workspaceId ? <p className="empty">Create a workspace to import data.</p> : datasets.length ? <div className="explorer"><div className="dataset-list" aria-label="Datasets">{datasets.map(item => <button key={item.id} className={datasetId === item.id ? "selected" : ""} onClick={() => void inspect(item.id)}>{item.name}<small>{item.source_format.toUpperCase()}</small></button>)}</div><div className="dataset-detail">{selected && <><h2>{selected.name}</h2><p>{schema?.row_count ?? 0} rows · {schema?.columns.length ?? 0} columns</p><h3>Schema</h3><ul className="schema">{schema?.columns.map(column => <li key={column.name}><span>{column.name}</span><code>{column.type}</code></li>)}</ul><h3>Preview</h3>{preview ? <Table result={preview}/> : <button disabled={!!busy} onClick={() => void inspect(selected.id)}>Load preview</button>}</>}</div></div> : <p className="empty">No datasets yet. Import a CSV or Parquet file to begin.</p>}</>}
        {section === "SQL Studio" && <><p className="eyebrow">DUCKDB</p><h1>SQL Studio</h1>
          <div className="toolbar"><select aria-label="Workspace" value={workspaceId} onChange={event => setWorkspaceId(event.target.value)}><option value="">Choose workspace</option>{workspaces.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select><button disabled={!ready || !workspaceId || !!busy || !tab.sql.trim()} onClick={() => void run()}>Run query <kbd>Ctrl+Enter</kbd></button></div>
          <div className="sql-layout"><div className="editor-panel"><div className="tabs" role="tablist" aria-label="SQL tabs">{tabs.map(item => <button key={item.id} role="tab" aria-selected={item.id === tabId} className={item.id === tabId ? "selected" : ""} onClick={() => setTabId(item.id)}>{item.name}</button>)}<button title="New SQL tab" aria-label="New SQL tab" onClick={addTab}>＋</button></div><textarea spellCheck={false} aria-label="SQL query" value={tab.sql} onChange={event => setSql(event.target.value)} onKeyDown={event => { if (event.ctrlKey && event.key === "Enter") { event.preventDefault(); if (ready && workspaceId && tab.sql.trim()) void run(); } }}/><div className="editor-foot">Read-only SQL · {workspace?.name ?? "No workspace selected"}</div></div><aside className="schema-panel"><h3>Datasets</h3>{datasets.length ? datasets.map(item => <div key={item.id}>{item.name}</div>) : <p>No datasets in this workspace.</p>}</aside></div>
          <section className="results"><h2>Results</h2>{result ? <><p>{result.returned_rows} rows{result.truncated ? " · truncated" : ""}</p><div className="toolbar"><button disabled={!!busy || result.truncated} onClick={() => void exportResult("csv")}>Export CSV…</button><button disabled={!!busy || result.truncated} onClick={() => void exportResult("parquet")}>Export Parquet…</button></div><Table result={result}/></> : <p className="empty">Run a query to see actual results.</p>}</section>
          <section className="results"><h2>Query history</h2>{history.length ? <div className="history">{history.map(item => <button key={item.id} onClick={() => setSql(item.sql_text)}><code>{item.sql_text}</code><small>{item.rows_returned} rows · {item.created_at}</small></button>)}</div> : <p className="empty">No queries run in this workspace yet.</p>}</section>
        </>}
        {section === "Settings" && <><p className="eyebrow">PREFERENCES</p><h1>Appearance</h1><p className="lead">Theme preference is saved on this device.</p><div className="setting"><div><strong>Theme</strong><p>Choose the desktop interface color scheme.</p></div><select aria-label="Theme" value={theme} onChange={event => setTheme(event.target.value as Theme)}><option value="dark">Dark</option><option value="light">Light</option></select></div></>}
        {!available.has(section) && <><p className="eyebrow">{section.toUpperCase()}</p><h1>{section}</h1><div className="unavailable" role="status"><strong>Unavailable in this preview</strong><p>{section} will be enabled after its local implementation and tests are complete.</p></div></>}
      </main></div></div>;
}
