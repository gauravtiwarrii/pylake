"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpRight, Bug, Copy, FileSearch, GitBranch, History, ScanSearch, Sparkles, Square, SquarePen, SquareTerminal, Trash2, Wand2, Workflow, X, type LucideIcon } from "lucide-react";
import { api } from "@/lib/api";
import { formatNumber, plural, timeAgo } from "@/lib/format";
import { type AIPageContextValue, pageTypeFromPath } from "@/components/ai-page-context";
import { DraftCard } from "@/components/copilot/draft-card";
import { Markdown } from "@/components/copilot/markdown";
import { Suggestions } from "@/components/copilot/suggestions";
import { providerName, type Context, type Draft, type DraftKind, type Mode } from "@/components/copilot/types";
import { useChat } from "@/components/copilot/use-chat";
import { resourceOf, useResourceName } from "@/components/copilot/use-resource";
import s from "@/components/copilot/copilot.module.css";
import { useConfirm } from "@/components/ui/confirm";
import { Notice, SkeletonRows } from "@/components/ui/feedback";
import { Menu } from "@/components/ui/menu";
import { copyText } from "@/components/ui/toast";
import { useRole } from "@/components/workspace/use-role";

type Props = {
  suggestion?: { text: string; version: number };
  workspaceId: string;
  /** The side panel: one narrow column, with history behind a button. */
  compact?: boolean;
  pageContext?: AIPageContextValue;
};
type Named = { id: string; name: string };

const actions: { kind: DraftKind; label: string; hint: string; icon: LucideIcon; ask: string }[] = [
  { kind: "sql", label: "Generate SQL", hint: "Describe the rows you need", icon: SquareTerminal, ask: "Describe the result you want, such as revenue by region last month" },
  { kind: "explain", label: "Explain a query", hint: "What it reads, joins and returns", icon: FileSearch, ask: "Paste the query to explain" },
  { kind: "fix", label: "Fix a SQL error", hint: "Find the cause of a failed run", icon: Bug, ask: "Paste the query that fails" },
  { kind: "profile", label: "Analyze a dataset", hint: "Empty values, repeats and outliers", icon: ScanSearch, ask: "Choose a dataset above, then send" },
  { kind: "transformation", label: "Create a transformation", hint: "A cleaning step for one table", icon: GitBranch, ask: "Describe the cleanup, such as remove repeated orders" },
  { kind: "pipeline", label: "Draft a pipeline", hint: "Steps you can review and save", icon: Workflow, ask: "Describe the work, such as clean orders, then total them by region" },
];

function starters(context: Context) {
  switch (context.page_type) {
    case "sql": return ["Explain the current SQL", "How could this query run faster?"];
    case "pipelines": return ["Diagnose the latest pipeline failure", "Explain this pipeline's steps"];
    case "quality": return ["Explain these quality metrics", "Suggest safe cleaning checks"];
    case "lineage": case "impact": return ["Explain upstream and downstream dependencies", "What impact could a schema change have?"];
    case "catalog": return ["Explain this asset's schema", "Improve its catalog description"];
    case "audit": return ["Summarize recent workspace activity", "Explain these audit actions"];
    case "dashboard": return ["Summarize workspace health", "What should I review next?"];
    default: return context.dataset_id ? ["Summarize this dataset", "Suggest data-quality checks"] : ["Summarize this workspace", "Which tables are available?"];
  }
}

const subscribe = (onChange: () => void) => { window.addEventListener("popstate", onChange); return () => window.removeEventListener("popstate", onChange); };

export function AICopilotChat({ workspaceId, compact = false, pageContext, suggestion }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const search = new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search, () => ""));
  const chat = useChat(workspaceId);
  const { canEdit } = useRole(workspaceId);
  const { confirm, dialog } = useConfirm();
  const [prompt, setPrompt] = useState("");
  const [mode, setMode] = useState<Mode>("detailed");
  const [intent, setIntent] = useState<DraftKind | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [attached, setAttached] = useState("");
  const [choices, setChoices] = useState<{ tables: Named[]; datasets: Named[] } | null>(null);
  const [pinned, setPinned] = useState(true);
  const thread = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const fieldId = useId();
  const base = `/api/v1/workspaces/${workspaceId}`;

  useEffect(() => {
    if (!suggestion?.text) return;
    const timer = setTimeout(() => { setPrompt(suggestion.text); setIntent(null); setShowHistory(false); input.current?.focus(); }, 0);
    return () => clearTimeout(timer);
  }, [suggestion]);

  // What Copilot is told about: the open page first, then links into the full page, then a choice made here.
  const linked = { dataset_id: search.get("dataset_id") || undefined, table_id: search.get("table_id") || undefined, pipeline_id: search.get("pipeline_id") || undefined, sql_text: search.get("sql_text") || undefined };
  const linkedPage = linked.dataset_id ? "dataset" : linked.table_id ? "lakehouse" : linked.pipeline_id ? "pipelines" : linked.sql_text ? "sql" : undefined;
  const page: Context = {
    page_type: pageContext?.page_type && pageContext.page_type !== "ai" ? pageContext.page_type : linkedPage ?? pageContext?.page_type ?? pageTypeFromPath(pathname),
    active_view: pageContext?.active_view,
    dataset_id: pageContext?.dataset_id || linked.dataset_id,
    table_id: pageContext?.table_id || linked.table_id,
    pipeline_id: pageContext?.pipeline_id || linked.pipeline_id,
    catalog_asset_id: pageContext?.catalog_asset_id || search.get("catalog_asset_id") || undefined,
    sql_text: pageContext?.sql_text || linked.sql_text,
    sql_error: pageContext?.sql_error,
  };
  const fromPage = resourceOf(page);
  const [attachedKind, attachedId] = attached.split(":");
  const context: Context = fromPage || !attached ? page
    : attachedKind === "table" ? { ...page, page_type: "lakehouse", table_id: attachedId } : { ...page, page_type: "dataset", dataset_id: attachedId };
  const resource = fromPage ?? resourceOf(context);
  const resourceName = useResourceName(workspaceId, fromPage?.kind, fromPage?.id);

  const needsChoices = !fromPage;
  useEffect(() => {
    if (!needsChoices) return;
    let active = true;
    void Promise.all([api<Named[]>(`${base}/lakehouse/tables`), api<{ items: (Named & { ingestion_status: string })[] }>(`${base}/datasets?page=1&page_size=100`)]).then(([tables, datasets]) => {
      if (active) setChoices({ tables: tables.data ?? [], datasets: (datasets.data?.items ?? []).filter((item) => item.ingestion_status === "COMPLETED") });
    });
    return () => { active = false; };
  }, [base, needsChoices]);

  useEffect(() => { if (pinned) thread.current?.scrollTo({ top: thread.current.scrollHeight }); }, [chat.messages, drafts, pinned]);

  const openSql = useCallback((sql: string) => {
    if (pathname.endsWith("/sql")) window.dispatchEvent(new CustomEvent("pylake:sql", { detail: { sql } }));
    else router.push(`/workspaces/${workspaceId}/sql?sql=${encodeURIComponent(sql)}`);
  }, [pathname, router, workspaceId]);
  const codeActions = useCallback((code: string, language: string): ReactNode => ["sql", "duckdb"].includes(language)
    ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => openSql(code)}><ArrowUpRight size={12} aria-hidden />Open in editor</button> : null, [openSql]);

  const hasSql = !!context.sql_text?.trim();
  const missing = intent === "profile" && !context.dataset_id ? "Choose a dataset to analyze."
    : intent === "transformation" && !context.dataset_id && !context.table_id ? "Choose the table or dataset to clean." : "";
  const drafting = drafts.some((draft) => !draft.value && !draft.error);
  const optional = intent === "profile" || ((intent === "explain" || intent === "fix") && hasSql);
  const canSend = !!chat.status?.configured && !chat.sending && !drafting && !missing && (optional || !!prompt.trim());

  async function runDraft(kind: DraftKind, ask: string, id = crypto.randomUUID()) {
    const sql = hasSql ? context.sql_text : ask;
    const request: Record<DraftKind, [string, object | undefined]> = {
      sql: ["ai/sql/generate", { prompt: ask, sql_text: context.sql_text }],
      explain: ["ai/sql/explain", { sql }],
      fix: ["ai/sql/debug", { sql, error: (hasSql ? ask || context.sql_error : undefined)?.slice(0, 4000) }],
      profile: [`ai/datasets/${context.dataset_id}/analyze`, undefined],
      transformation: ["ai/transformations/generate", { prompt: ask, dataset_id: context.dataset_id, table_id: context.table_id }],
      pipeline: ["ai/pipelines/generate", { prompt: ask, dataset_id: context.dataset_id }],
    };
    const [path, body] = request[kind];
    const draft: Draft = { id, after: chat.messages.length, kind, ask, datasetId: context.dataset_id, tableId: context.table_id };
    setDrafts((items) => items.some((item) => item.id === id) ? items.map((item) => item.id === id ? draft : item) : [...items, draft]);
    setPinned(true);
    const result = await api<Record<string, unknown>>(`${base}/${path}`, { method: "POST", ...(body ? { body: JSON.stringify(body) } : {}) });
    setDrafts((items) => items.map((item) => item.id === id ? { ...draft, value: result.data, error: result.data ? undefined : result.error ?? "No draft was returned." } : item));
    void chat.loadUsage();
  }
  function choose(kind: DraftKind) {
    // Nothing more to ask when the open page already supplies everything.
    if ((kind === "profile" && context.dataset_id) || (kind === "explain" && hasSql) || (kind === "fix" && hasSql && context.sql_error)) { void runDraft(kind, ""); return; }
    setIntent(kind);
    input.current?.focus();
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSend) return;
    const text = prompt.trim();
    setPrompt("");
    setPinned(true);
    if (intent) { const kind = intent; setIntent(null); void runDraft(kind, text.slice(0, 4000)); }
    else void chat.send(text, context, mode);
  }
  function reset() { chat.startNew(); setDrafts([]); setIntent(null); setShowHistory(false); input.current?.focus(); }
  async function removeConversation(id: string, title: string) {
    if (await confirm({ title: "Delete this conversation?", body: <><strong>{title}</strong> and its messages will be removed for good.</>, confirmLabel: "Delete conversation", danger: true })) await chat.remove(id);
  }

  const available = chat.status?.configured;
  const empty = chat.messages.length === 0 && drafts.length === 0;
  const chosen = actions.find((item) => item.kind === intent);
  const draftsAt = (index: number) => drafts.filter((draft) => Math.min(draft.after, chat.messages.length) === index).map((draft) => <div key={draft.id} className={s.turn}>
    {draft.ask && <p className={s.ask}>{draft.ask}</p>}
    <DraftCard draft={draft} workspaceId={workspaceId} canEdit={canEdit} onOpenSql={openSql} codeActions={codeActions} onDismiss={() => setDrafts((items) => items.filter((item) => item.id !== draft.id))} onRetry={() => void runDraft(draft.kind, draft.ask, draft.id)} />
  </div>);

  const history = <nav className={s.history} aria-label="Conversations">
    <div className="toolbar"><button type="button" className="btn" style={{ flex: 1 }} onClick={reset} disabled={chat.sending}><SquarePen size={14} aria-hidden />New conversation</button>
      {showHistory && <button type="button" className="btn btn-icon btn-ghost" aria-label="Back to the conversation" title="Back to the conversation" onClick={() => setShowHistory(false)}><X size={16} aria-hidden /></button>}</div>
    {chat.loading ? <SkeletonRows rows={4} label="Loading conversations" /> : chat.conversations.length
      ? <ul>{chat.conversations.map((item) => <li key={item.id} data-current={chat.conversationId === item.id || undefined}>
        <button type="button" aria-current={chat.conversationId === item.id || undefined} disabled={chat.sending} onClick={() => { setDrafts([]); setShowHistory(false); setPinned(true); void chat.open(item.id); }}><span>{item.title}</span><small>{timeAgo(item.updated_at)}</small></button>
        <button type="button" className="btn btn-icon btn-sm btn-ghost" aria-label={`Delete ${item.title}`} disabled={chat.sending} onClick={() => void removeConversation(item.id, item.title)}><Trash2 size={13} aria-hidden /></button></li>)}</ul>
      : <p>Conversations you start are kept here. Only you can see them.</p>}
    {available && <footer>{providerName(chat.status!.provider)}, {chat.status!.model}{chat.usage && <span>{plural(chat.usage.requests, "request")} in 30 days{chat.usage.tokens_reported ? `, ${formatNumber(chat.usage.input_tokens + chat.usage.output_tokens)} tokens` : ""}</span>}</footer>}
  </nav>;

  return <div className={s.copilot} data-compact={compact || undefined} data-history={showHistory || undefined}>
    {(!compact || showHistory) && history}
    <section className={s.main} aria-label="Conversation">
      <header className={s.context}>
        <span className={s.sees} id={`${fieldId}-context`}>Looking at</span>
        {fromPage ? <span className="badge" title={`This ${fromPage.kind} is open on the page`}>{resourceName || `this ${fromPage.kind}`}</span>
          : <select className="input input-sm" aria-labelledby={`${fieldId}-context`} data-needed={!!missing || undefined} value={attached} onChange={(event) => setAttached(event.target.value)}>
            <option value="">{pathname.endsWith("/ai") ? "The whole workspace" : "This page"}</option>
            {!!choices?.tables.length && <optgroup label="Lakehouse tables">{choices.tables.map((item) => <option key={item.id} value={`table:${item.id}`}>{item.name}</option>)}</optgroup>}
            {!!choices?.datasets.length && <optgroup label="Datasets">{choices.datasets.map((item) => <option key={item.id} value={`dataset:${item.id}`}>{item.name}</option>)}</optgroup>}
          </select>}
        {hasSql && <span className="badge">Current query</span>}
        {context.sql_error && <span className="badge" data-tone="danger">Last error</span>}
        <span className="toolbar">
          <button type="button" className={`btn btn-icon btn-sm btn-ghost ${s.toggle}`} aria-label="Conversation history" title="Conversation history" aria-expanded={showHistory} onClick={() => setShowHistory(!showHistory)}><History size={15} aria-hidden /></button>
          <button type="button" className="btn btn-icon btn-sm btn-ghost" aria-label="New conversation" title="New conversation" disabled={chat.sending || empty} onClick={reset}><SquarePen size={15} aria-hidden /></button>
        </span>
      </header>
      <div ref={thread} className={s.thread} tabIndex={0} role="group" aria-label="Messages" onScroll={(event) => { const at = event.currentTarget; setPinned(at.scrollHeight - at.scrollTop - at.clientHeight < 80); }}><div data-empty={(empty && !chat.loading && !chat.opening) || undefined}>
        {chat.loading ? <SkeletonRows rows={3} label="Loading Copilot" /> : <>
          {!available && <Notice tone="warning"><strong>No AI provider is connected.</strong> Someone who runs this PyLake server sets <code>AI_PROVIDER</code>, <code>AI_MODEL</code> and the provider’s key. Suggestions based on workspace records still work.</Notice>}
          {empty && !chat.opening && <div className={s.welcome}>
            <Sparkles size={22} aria-hidden />
            {compact ? <h2>What do you want to understand?</h2> : <h1>What do you want to understand?</h1>}
            <p>Copilot answers from your workspace’s schemas, metrics and lineage. It prepares drafts, and you decide what to apply.</p>
            {available && <>
              <ul className={s.actions}>{actions.map((item) => <li key={item.kind}><button type="button" aria-pressed={intent === item.kind} disabled={drafting} onClick={() => choose(item.kind)}><item.icon size={16} aria-hidden /><span>{item.label}<small>{item.hint}</small></span></button></li>)}</ul>
              <ul className={s.starters} aria-label="Example questions">{starters(context).map((text) => <li key={text}><button type="button" onClick={() => { setIntent(null); setPrompt(text); input.current?.focus(); }}>{text}</button></li>)}</ul>
            </>}
            <Suggestions workspaceId={workspaceId} context={context} canEdit={canEdit} />
          </div>}
          {chat.opening && <SkeletonRows rows={4} label="Opening conversation" />}
          {chat.messages.map((message, index) => <div key={message.id} style={{ display: "contents" }}>{draftsAt(index)}
            {message.role === "user" ? <div className={s.turn}><p className={s.ask}><span className="sr-status">You: </span>{message.content}</p></div>
              : <article className={s.answer} aria-label="Copilot answer">
                {message.content ? <Markdown text={message.content} codeActions={codeActions} /> : <p className={s.working} role="status"><span className={s.pulse} aria-hidden="true"><i /><i /><i /></span>Reading your workspace</p>}
                {message.content && !(chat.sending && index === chat.messages.length - 1) && <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copyText(message.content, "Answer copied")}><Copy size={12} aria-hidden />Copy answer</button>}
              </article>}</div>)}
          {draftsAt(chat.messages.length)}
          {chat.error && <Notice tone="danger" action={chat.retry && !chat.sending ? <button type="button" className="btn btn-sm" onClick={() => void chat.send(chat.retry, context, mode)}>Try again</button> : undefined}>{chat.error}</Notice>}
        </>}
      </div></div>
      {!pinned && !empty && <button type="button" className={`btn btn-sm ${s.jump}`} onClick={() => setPinned(true)}><ArrowDown size={13} aria-hidden />Latest</button>}
      <form className={s.composer} onSubmit={submit}>
        <div>
          {chosen && <p className={s.intent}><chosen.icon size={13} aria-hidden />{chosen.label}{missing && <span role="status">{missing}</span>}<button type="button" className="btn btn-icon btn-sm btn-ghost" aria-label={`Cancel ${chosen.label.toLowerCase()}`} onClick={() => setIntent(null)}><X size={13} aria-hidden /></button></p>}
          <textarea ref={input} data-ring="parent" value={prompt} onChange={(event) => setPrompt(event.target.value)} maxLength={intent ? 4000 : 8000} rows={compact ? 2 : 3} aria-label="Message PyLake AI Copilot" disabled={!chat.loading && !available}
            placeholder={chosen ? (hasSql && intent === "fix" ? "Paste the error message, if there is one" : chosen.ask) : !chat.loading && !available ? "Copilot needs an AI provider" : "Ask about your data, queries or pipelines"}
            onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } if (event.key === "Escape" && intent) { event.stopPropagation(); setIntent(null); } }} />
          <div className={s.bar}>
            {available && !empty && <Menu label="Create a draft" side="top" align="left" className="btn btn-ghost btn-sm" trigger={<><Wand2 size={14} aria-hidden />Draft</>} items={actions.map((item) => ({ label: item.label, icon: item.icon, disabled: drafting || chat.sending, onSelect: () => choose(item.kind) }))} />}
            {!intent && <label className={s.mode}><span className="sr-status">Answer style</span><select value={mode} onChange={(event) => setMode(event.target.value as Mode)}><option value="simple">Simple answers</option><option value="detailed">Detailed answers</option><option value="technical">Technical answers</option></select></label>}
            {chat.sending ? <button type="button" className="btn btn-icon btn-sm" aria-label="Stop" title="Stop" onClick={chat.stop}><Square size={12} fill="currentColor" aria-hidden /></button>
              : <button type="submit" className="btn btn-icon btn-sm btn-primary" aria-label="Send" title="Send" disabled={!canSend}><ArrowUp size={15} aria-hidden /></button>}
          </div>
        </div>
        {available && <p>Your message, this conversation and limited workspace metadata go to your AI provider ({providerName(chat.status!.provider)}). Leave out passwords and keys, and check drafts before you use them.</p>}
      </form>
    </section>
    {dialog}
  </div>;
}
