"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import type * as Monaco from "monaco-editor/editor/editor.api";
import { Suspense, use, useCallback, useEffect, useRef, useState } from "react";
import { AlignLeft, Copy, ListChecks, Maximize2, Minimize2, MoreHorizontal, PanelLeft, Play, Plus, Save, SquareTerminal, X } from "lucide-react";
import { api } from "@/lib/api";
import { formatDuration, plural } from "@/lib/format";
import { useAuth } from "@/components/auth-provider";
import { useAIPageContext } from "@/components/ai-page-context";
import { AutopilotLink } from "@/components/autopilot/AutopilotLink";
import { SaveQueryDialog } from "@/components/sql/save-query-dialog";
import { SqlExplorer, type ExplorerPanel } from "@/components/sql/sql-explorer";
import { SqlResults } from "@/components/sql/sql-results";
import { newTab, previewSql, quoteIdentifier, type HistoryItem, type QueryTab, type SavedQuery, type SqlAnalysis, type SqlResult, type SqlTable } from "@/components/sql/types";
import s from "@/components/sql/sql.module.css";
import { useTheme } from "@/components/theme-provider";
import { useConfirm } from "@/components/ui/confirm";
import { ErrorState, SkeletonRows, Spinner } from "@/components/ui/feedback";
import { Menu } from "@/components/ui/menu";
import { Splitter, usePaneSize } from "@/components/ui/split";
import { copyText, toast } from "@/components/ui/toast";

const Editor = dynamic(() => import("@/components/sql/monaco-sql"), { ssr: false });

export default function SqlWorkspacePage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = use(params);
  return <Suspense fallback={<SkeletonRows label="Opening SQL Workspace" />}><SqlStudio key={workspaceId} workspaceId={workspaceId} /></Suspense>;
}

/** Unsaved drafts survive navigation and reloads, but only in this browser tab. */
function restoreTabs(key: string): QueryTab[] {
  try {
    const drafts = JSON.parse(sessionStorage.getItem(key) ?? "[]") as { sql?: unknown; savedId?: unknown }[];
    return drafts.filter((draft) => typeof draft?.sql === "string").slice(0, 20).map((draft, index) => newTab(index + 1, draft.sql as string, typeof draft.savedId === "string" ? draft.savedId : null));
  } catch { return []; }
}

function SqlStudio({ workspaceId }: { workspaceId: string }) {
  const { user } = useAuth();
  const { theme } = useTheme();
  const location = useSearchParams().toString();
  const base = `/api/v1/workspaces/${workspaceId}/sql`;
  const [tabs, setTabs] = useState<QueryTab[]>(() => [newTab(1)]);
  const [activeId, setActiveId] = useState(1);
  const nextId = useRef(2);
  const [tables, setTables] = useState<SqlTable[] | null>(null);
  const [saved, setSaved] = useState<SavedQuery[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [canSave, setCanSave] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [panel, setPanel] = useState<ExplorerPanel>("tables");
  const [saving, setSaving] = useState<{ query: SavedQuery | null; sql: string } | null>(null);
  const [showExplorer, setShowExplorer] = useState(false);
  const [focused, setFocused] = useState(false);
  const [resultsOnly, setResultsOnly] = useState(false);
  const [plain, setPlain] = useState(false);
  const [ready, setReady] = useState(false);
  const [selection, setSelection] = useState("");
  const explorer = usePaneSize("sql-explorer", 268, 200, 460);
  const output = usePaneSize("sql-output", 340, 120, 760);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const editor = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
  const monacoApi = useRef<typeof Monaco | null>(null);
  const [session] = useState(() => crypto.randomUUID());
  const applied = useRef<string | null>(null);
  const { confirm, dialog } = useConfirm();
  const tab = tabs.find((item) => item.id === activeId) ?? tabs[0];
  const { sql } = tab;
  const savedQuery = saved.find((item) => item.id === tab.savedId) ?? null;
  const titleOf = (item: QueryTab) => saved.find((query) => query.id === item.savedId)?.name ?? `Query ${item.id}`;
  const draftKey = `pylake-sql:${user?.id}:${workspaceId}`;

  const [contextSql, setContextSql] = useState("");
  useEffect(() => { const timer = window.setTimeout(() => setContextSql(sql), 250); return () => window.clearTimeout(timer); }, [sql]);
  useAIPageContext({ page_type: "sql", active_view: "editor", sql_text: contextSql, sql_error: tab.error || undefined });

  const patch = useCallback((id: number, changes: Partial<QueryTab>) => setTabs((items) => items.map((item) => item.id === id ? { ...item, ...changes } : item)), []);
  const pathOf = (id: number) => `inmemory://queries/${session}/${id}.sql`;
  /** The editor's own text: state can be a keystroke behind it. */
  const currentText = () => (!plain && ready && editor.current ? editor.current.getValue() : sql);
  /** Monaco owns the text while someone types, so outside changes are written into its model. */
  const replaceText = (id: number, text: string) => {
    patch(id, { sql: text });
    const model = monacoApi.current?.editor.getModels().find((item) => item.uri.toString() === pathOf(id));
    if (!model || model.getValue() === text) return;
    if (editor.current?.getModel() === model) editor.current.executeEdits("pylake-replace", [{ range: model.getFullModelRange(), text }]);
    else model.setValue(text);
  };
  const edit = (value: string) => patch(tab.id, { sql: value, analysis: null, analysisError: "" });
  /** Opens SQL without discarding what is being written: an untouched blank tab is reused. */
  const openTab = useCallback((text: string, savedId: string | null = null) => {
    const id = nextId.current++;
    setTabs((items) => [...items.filter((item) => item.sql.trim() || item.running), newTab(id, text, savedId)]);
    setActiveId(id);
    setResultsOnly(false);
    setShowExplorer(false);
    return id;
  }, []);

  useEffect(() => {
    const receive = (event: Event) => { const text = (event as CustomEvent<{ sql?: string }>).detail?.sql; if (text) { openTab(text); toast("Opened in a new tab. Review it before you run it."); } };
    window.addEventListener("pylake:sql", receive);
    return () => window.removeEventListener("pylake:sql", receive);
  }, [openTab]);

  const loadLists = useCallback(async () => {
    const [past, kept] = await Promise.all([api<HistoryItem[]>(`${base}/history?page=1&page_size=100`), api<SavedQuery[]>(`${base}/saved`)]);
    if (past.data) setHistory(past.data);
    if (kept.data) setSaved(kept.data);
    return { history: past.data ?? [], saved: kept.data ?? [] };
  }, [base]);

  const load = useCallback(async () => {
    const [catalog, lists, members] = await Promise.all([api<{ items: SqlTable[] }>(`${base}/catalog`), loadLists(), api<{ user_id: string; role: string }[]>(`/api/v1/workspaces/${workspaceId}/members`)]);
    setLoadError(catalog.error ?? "");
    const found = catalog.data?.items ?? [];
    setTables(found);
    setCanSave(["OWNER", "ADMIN", "EDITOR"].includes(members.data?.find((member) => member.user_id === user?.id)?.role ?? ""));
    if (applied.current === location) return;
    const starting = applied.current === null;
    applied.current = location;
    if (starting) {
      const drafts = restoreTabs(draftKey);
      if (drafts.length) { setTabs(drafts); setActiveId(drafts[drafts.length - 1].id); nextId.current = drafts.length + 1; }
    }
    const query = new URLSearchParams(location);
    const linked = lists.saved.find((item) => item.id === query.get("saved"));
    const past = lists.history.find((item) => item.id === query.get("history"));
    const wanted = query.get("table");
    const table = found.find((item) => item.display_name === wanted || item.name === wanted);
    const text = linked?.sql_text ?? past?.sql_text ?? (table ? previewSql(table.name) : null) ?? query.get("sql") ?? query.get("sql_text");
    if (text !== null) openTab(text, linked?.id ?? null);
    else if (wanted) toast(`${wanted} cannot be queried yet. Clean it into Silver first.`, "info");
    else if (query.get("history")) toast("That query is no longer in your history.", "info");
  }, [base, draftKey, loadLists, location, openTab, user?.id, workspaceId]);
  useEffect(() => { if (!user) return; const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load, user]);
  useEffect(() => {
    if (applied.current === null) return;
    const timer = window.setTimeout(() => { try { sessionStorage.setItem(draftKey, JSON.stringify(tabs.filter((item) => item.sql.trim()).map(({ sql, savedId }) => ({ sql, savedId })))); } catch { /* Drafts are a convenience. */ } }, 300);
    return () => window.clearTimeout(timer);
  }, [tabs, draftKey]);
  useEffect(() => { if (tables && ready) void import("@/components/sql/monaco-sql").then((module) => module.setSqlTables(tables)); }, [tables, ready]);
  useEffect(() => {
    if (!focused) return;
    const leave = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector("dialog[open]")) setFocused(false); };
    window.addEventListener("keydown", leave);
    return () => window.removeEventListener("keydown", leave);
  }, [focused]);

  async function run(from: QueryTab = tab, only = selection) {
    const text = only.trim() ? only : from === tab ? currentText() : from.sql;
    if (!text.trim() || from.running) return;
    patch(from.id, { running: true, error: "", result: null, ran: text, pane: "results" });
    const response = await api<SqlResult>(`${base}/execute`, { method: "POST", body: JSON.stringify({ sql: text, query_name: saved.find((item) => item.id === from.savedId)?.name ?? null }) });
    patch(from.id, { running: false, result: response.data ?? null, error: response.data ? "" : response.error ?? "The SQL service returned no result." });
    void loadLists();
  }
  async function analyze() {
    const sql = currentText();
    if (!sql.trim() || tab.analyzing) return;
    const { id } = tab;
    patch(id, { analyzing: true, analysisError: "", analysis: null, pane: "analysis" });
    const response = await api<SqlAnalysis>(`${base}/analyze`, { method: "POST", body: JSON.stringify({ sql }) });
    setTabs((items) => items.map((item) => item.id !== id ? item : item.sql !== sql ? { ...item, analyzing: false } : { ...item, analyzing: false, analysis: response.data ?? null, analysisError: response.error ?? "" }));
  }
  async function format() {
    const sql = currentText();
    if (!sql.trim() || tab.formatting) return;
    const { id } = tab;
    patch(id, { formatting: true });
    const response = await api<{ sql: string }>(`${base}/format`, { method: "POST", body: JSON.stringify({ sql }) });
    patch(id, { formatting: false });
    if (!response.data) { toast(response.error ?? "The query was not formatted.", "danger"); return; }
    // Typing continues while the request runs; never overwrite newer text.
    if (latest.current.find((item) => item.id === id)?.sql === sql) replaceText(id, response.data.sql);
  }
  async function save() {
    const sql = currentText();
    if (!canSave || !sql.trim()) return;
    if (!savedQuery) { setSaving({ query: null, sql }); return; }
    if (savedQuery.sql_text === sql) return;
    const result = await api<SavedQuery>(`${base}/saved/${savedQuery.id}`, { method: "PATCH", body: JSON.stringify({ name: savedQuery.name, description: savedQuery.description, sql_text: sql }) });
    if (result.error) { toast(result.error, "danger"); return; }
    toast(`${savedQuery.name} saved`);
    await loadLists();
  }
  async function remove(kind: "saved" | "history", id: string, label: string) {
    const ok = await confirm({ title: kind === "saved" ? "Delete this saved query?" : "Delete this run from history?", body: kind === "saved" ? <><strong>{label}</strong> will be removed. Open tabs keep their text.</> : "Only the history entry is removed. Your data is not affected.", confirmLabel: "Delete", danger: true });
    if (!ok) return;
    const result = await api(`${base}/${kind}/${id}`, { method: "DELETE" });
    if (result.error) { toast(result.error, "danger"); return; }
    if (kind === "saved") setTabs((items) => items.map((item) => item.savedId === id ? { ...item, savedId: null } : item));
    await loadLists();
  }
  async function closeTab(item: QueryTab) {
    const kept = saved.find((query) => query.id === item.savedId);
    if (item.sql.trim() && kept?.sql_text !== item.sql && !await confirm({ title: `Close ${titleOf(item)}?`, body: "Its changes have not been saved. Queries you have run stay in your history.", confirmLabel: "Close tab", danger: true })) return;
    const index = tabs.findIndex((entry) => entry.id === item.id);
    const rest = tabs.filter((entry) => entry.id !== item.id);
    if (!rest.length) rest.push(newTab(nextId.current++));
    setTabs(rest);
    if (item.id === activeId) setActiveId(rest[Math.min(index, rest.length - 1)].id);
  }
  function insert(table: SqlTable, column?: string) {
    const text = /^[a-z_][a-z0-9_]*$/.test(column ?? table.name) ? column ?? table.name : quoteIdentifier(column ?? table.name);
    setShowExplorer(false);
    if (!plain && ready && editor.current) {
      const range = editor.current.getSelection();
      if (range) editor.current.executeEdits("pylake-insert", [{ range, text, forceMoveMarkers: true }]);
      editor.current.focus();
      return;
    }
    const input = textarea.current;
    if (!input) return;
    const start = input.selectionStart;
    edit(sql.slice(0, start) + text + sql.slice(input.selectionEnd));
    input.focus();
    requestAnimationFrame(() => input.setSelectionRange(start + text.length, start + text.length));
  }

  const latest = useRef(tabs);
  useEffect(() => { latest.current = tabs; }, [tabs]);
  useEffect(() => () => { monacoApi.current?.editor.getModels().filter((model) => model.uri.toString().includes(session)).forEach((model) => model.dispose()); }, [session]);
  // Monaco keeps the commands registered at mount, so they call through to the current render.
  const commands = useRef({ run, save, format });
  useEffect(() => { commands.current = { run, save, format }; });
  const changed = !!savedQuery && savedQuery.sql_text !== sql;

  return <main className={`page page-fill ${s.studio}`} data-focused={focused || undefined}>
    <h1 className="sr-only">SQL Workspace</h1>
    <div className={s.body}>
      <aside className={s.side} data-open={showExplorer} style={{ width: explorer.size }} aria-label="Tables and queries">
        {loadError ? <ErrorState title="Tables did not load" message={loadError} onRetry={() => void load()} /> : <SqlExplorer panel={panel} onPanel={setPanel} loading={!tables} tables={tables ?? []} saved={saved} history={history} activeSavedId={tab.savedId} canSave={canSave}
          onInsert={insert} onPreview={(table) => { const text = previewSql(table.name); const id = openTab(text); void run(newTab(id, text), ""); }}
          onOpenSaved={(query) => { const open = tabs.find((item) => item.savedId === query.id); if (open) { setActiveId(open.id); setShowExplorer(false); } else openTab(query.sql_text, query.id); }}
          onRename={(query) => setSaving({ query, sql: query.sql_text })} onOpenHistory={(item) => openTab(item.sql_text)} onDelete={(kind, id, label) => void remove(kind, id, label)} />}
      </aside>
      <Splitter pane={explorer} label="Resize table list" />
      <div className={s.main}>
        <div className={s.tabs}>
          <button type="button" className={`btn btn-icon btn-sm btn-ghost ${s.toggle}`} aria-expanded={showExplorer} aria-label="Tables and queries" onClick={() => setShowExplorer(!showExplorer)}><PanelLeft size={15} aria-hidden /></button>
          <div className={s.strip} role="group" aria-label="Open queries">{tabs.map((item) => { const kept = saved.find((query) => query.id === item.savedId); return <div key={item.id} className={s.tab} data-active={item.id === tab.id || undefined}>
            <button type="button" aria-pressed={item.id === tab.id} onClick={() => { setActiveId(item.id); setSelection(""); }}>{item.running ? <Spinner size={12} /> : <SquareTerminal size={13} aria-hidden />}<span>{titleOf(item)}</span>{kept && kept.sql_text !== item.sql && <i title="Unsaved changes" aria-label="Unsaved changes" />}</button>
            <button type="button" aria-label={`Close ${titleOf(item)}`} onClick={() => void closeTab(item)}><X size={12} aria-hidden /></button></div>; })}</div>
          <button type="button" className="btn btn-icon btn-sm btn-ghost" aria-label="New query" title="New query" onClick={() => openTab("")}><Plus size={15} aria-hidden /></button>
          <button type="button" className="btn btn-icon btn-sm btn-ghost" style={{ marginLeft: "auto" }} aria-pressed={focused} aria-label={focused ? "Leave full screen" : "Full screen"} title={focused ? "Leave full screen (Esc)" : "Full screen"} onClick={() => setFocused(!focused)}>{focused ? <Minimize2 size={14} aria-hidden /> : <Maximize2 size={14} aria-hidden />}</button>
        </div>
        <div className={s.bar}>
          <button type="button" className="btn btn-primary btn-sm" disabled={tab.running || !sql.trim()} onClick={() => void run()} title="Run (Ctrl+Enter)">{tab.running ? <Spinner size={13} /> : <Play size={13} fill="currentColor" aria-hidden />}{tab.running ? "Running" : selection.trim() ? "Run selection" : "Run"}</button>
          <span className="divider" />
          <button type="button" className="btn btn-sm btn-ghost" disabled={tab.analyzing || !sql.trim()} onClick={() => void analyze()}><ListChecks size={14} aria-hidden />Analyze</button>
          <button type="button" className="btn btn-sm btn-ghost" disabled={tab.formatting || !sql.trim()} onClick={() => void format()}><AlignLeft size={14} aria-hidden />Format</button>
          {canSave && <button type="button" className="btn btn-sm btn-ghost" disabled={!sql.trim() || (!!savedQuery && !changed)} onClick={() => void save()} title="Save (Ctrl+S)"><Save size={14} aria-hidden />{savedQuery && !changed ? "Saved" : "Save"}</button>}
          <span className={s.gap} />
          <AutopilotLink className="btn btn-sm btn-ai" workspaceId={workspaceId} label="Turn into a pipeline step" objective="Convert this read-only query into a pipeline step." sql={sql} />
          <Menu label="More query actions" trigger={<MoreHorizontal size={16} aria-hidden />} className="btn btn-icon btn-sm btn-ghost" items={[
            { label: "Copy SQL", icon: Copy, disabled: !sql.trim(), onSelect: () => void copyText(sql, "SQL copied") },
            ...(canSave ? [{ label: "Save as new query", icon: Save, disabled: !sql.trim(), onSelect: () => setSaving({ query: null, sql }) }] : []),
            { kind: "separator" }, { label: "Plain text editor", checked: plain, onSelect: () => { setPlain(!plain); setReady(false); setSelection(""); } },
          ]} />
        </div>
        {!resultsOnly && <div className={s.editor}>
          {(plain || !ready) && <textarea ref={textarea} aria-label="SQL editor" spellCheck={false} value={sql} placeholder="SELECT * FROM …" onChange={(event) => edit(event.target.value)}
            onSelect={(event) => setSelection(event.currentTarget.value.slice(event.currentTarget.selectionStart, event.currentTarget.selectionEnd))}
            onKeyDown={(event) => { if (!event.ctrlKey && !event.metaKey) return; if (event.key === "Enter") { event.preventDefault(); void run(); } if (event.key.toLowerCase() === "s") { event.preventDefault(); void save(); } }} />}
          {!plain && <div className={s.monaco} style={{ visibility: ready ? "visible" : "hidden" }}><Editor height="100%" language="sql" path={pathOf(tab.id)} theme={theme === "dark" ? "pylake-dark" : "pylake-light"} defaultValue={sql} loading={null}
            onChange={(value) => edit(value ?? "")}
            onMount={(mounted, monaco) => {
              editor.current = mounted;
              monacoApi.current = monaco;
              setReady(true);
              void document.fonts.ready.then(() => monaco.editor.remeasureFonts());
              mounted.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => void commands.current.run());
              mounted.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => void commands.current.save());
              mounted.addCommand(monaco.KeyMod.Shift | monaco.KeyMod.Alt | monaco.KeyCode.KeyF, () => void commands.current.format());
              mounted.onDidChangeCursorSelection(() => { const range = mounted.getSelection(); setSelection(range && !range.isEmpty() ? mounted.getModel()?.getValueInRange(range) ?? "" : ""); });
              mounted.onDidDispose(() => { if (editor.current === mounted) editor.current = null; setReady(false); });
            }}
            options={{ ariaLabel: "SQL editor", acceptSuggestionOnEnter: "smart", minimap: { enabled: false }, fontSize: 13, lineHeight: 21, fontFamily: "var(--font-code)", fontLigatures: false, lineNumbersMinChars: 3, lineDecorationsWidth: 8, folding: false, scrollBeyondLastLine: false, automaticLayout: true, tabSize: 2, padding: { top: 12, bottom: 12 }, renderLineHighlight: "line", overviewRulerLanes: 0, fixedOverflowWidgets: true, bracketPairColorization: { enabled: false }, suggest: { showWords: false }, placeholder: "SELECT * FROM …", scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 } }} /></div>}
        </div>}
        {!resultsOnly && <Splitter pane={output} label="Resize results" orientation="horizontal" reverse />}
        <div className={s.pane} style={resultsOnly ? { flex: 1 } : { height: output.size }}>
          <SqlResults tab={tab} name={titleOf(tab)} expanded={resultsOnly} onExpand={() => setResultsOnly(!resultsOnly)} onPane={(pane) => patch(tab.id, { pane })}
            onFix={() => window.dispatchEvent(new CustomEvent("pylake:copilot", { detail: { prompt: `Fix this error in my current query: ${tab.error || tab.analysis?.error || tab.analysisError}` } }))} />
        </div>
        <footer className={s.status}><span role="status">{tab.running ? "Running" : tab.error ? "Last run failed" : tab.result ? `${plural(tab.result.returned_rows, "row")} in ${formatDuration(tab.result.duration_ms)}` : "Ready"}</span><span>Read only. DuckDB, up to 1,000 rows per run</span></footer>
      </div>
    </div>
    {saving && <SaveQueryDialog base={base} sql={saving.sql} query={saving.query} close={() => setSaving(null)} saved={(query) => {
      if (!saving.query) patch(tab.id, { savedId: query.id });
      setSaving(null);
      toast(saving.query ? "Saved query updated" : `${query.name} saved`);
      void loadLists();
    }} />}
    {dialog}
  </main>;
}
