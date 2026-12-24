"use client";

import { use, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUp } from "lucide-react";
import { useAIPageContext } from "@/components/ai-page-context";
import { AskAnswerCard, answerKinds } from "@/components/ask/AskAnswerCard";
import type { AskAnswer, AskHistoryItem } from "@/components/ask/types";
import s from "@/components/ask/ask.module.css";
import { Notice, SkeletonRows, Spinner } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { api } from "@/lib/api";
import { timeAgo } from "@/lib/format";

type Dataset = { id: string; name: string; ingestion_status: string };
type LakehouseTable = { id: string; name: string; current_layer?: string };

export default function AskLakehousePage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = use(params);
  const base = `/api/v1/workspaces/${workspaceId}`;
  const [question, setQuestion] = useState("");
  const [scope, setScope] = useState("");
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [tables, setTables] = useState<LakehouseTable[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [history, setHistory] = useState<AskHistoryItem[]>([]);
  const [answer, setAnswer] = useState<AskAnswer | null>(null);
  const [loading, setLoading] = useState(true);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const [kind, id] = scope.split(":");
  const tableId = kind === "table" ? id : undefined, datasetId = kind === "dataset" ? id : undefined;

  useAIPageContext({ page_type: "ask", active_view: answer?.answer_type ?? "question", dataset_id: datasetId, table_id: tableId });

  const loadHistory = useCallback(async () => {
    const response = await api<AskHistoryItem[]>(`${base}/ask/history`);
    if (response.data) setHistory(response.data);
  }, [base]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      api<{ items: string[] }>(`${base}/ask/suggestions?page_type=ask`), api<{ items: Dataset[] }>(`${base}/datasets?page=1&page_size=100`),
      api<LakehouseTable[]>(`${base}/lakehouse/tables`), api<AskHistoryItem[]>(`${base}/ask/history`),
    ]).then(([prompts, files, lake, past]) => {
      if (!active) return;
      setError([...new Set([prompts.error, files.error, lake.error, past.error].filter(Boolean))].join(" "));
      setSuggestions(prompts.data?.items ?? []);
      setDatasets(files.data?.items ?? []);
      setTables(lake.data ?? []);
      setHistory(past.data ?? []);
      setLoading(false);
    });
    return () => { active = false; };
  }, [base]);

  async function ask(text: string) {
    const clean = text.trim();
    if (clean.length < 2 || asking) return;
    setAsking(true);
    setError("");
    setAnswer(null);
    const response = await api<AskAnswer>(`${base}/ask`, { method: "POST", body: JSON.stringify({ question: clean, dataset_id: datasetId ?? null, table_id: tableId ?? null, execute: true }) });
    setAsking(false);
    if (response.data) { setAnswer(response.data); void loadHistory(); }
    else setError(response.error ?? "No answer came back. Please try again.");
  }
  const submit = (event: FormEvent) => { event.preventDefault(); void ask(question); };

  function refine(candidate: { kind: "table" | "column"; name: string; table?: string }) {
    const match = candidate.kind === "table" ? tables.find((table) => table.name.toLowerCase() === candidate.name.toLowerCase()) : undefined;
    if (match) setScope(`table:${match.id}`);
    else setQuestion((current) => candidate.kind === "table" ? `${current} in ${candidate.name}` : `${current} using ${candidate.name}${candidate.table ? ` from ${candidate.table}` : ""}`);
    input.current?.focus();
  }

  // Suggestions name a table that exists here. Without one, table questions are left out.
  const example = tables.find((table) => table.id === tableId)?.name ?? tables[0]?.name;
  // Asking the same thing again moves it to the top instead of filling the list.
  const recent = history.filter((item, index) => history.findIndex((other) => other.question.trim().toLowerCase() === item.question.trim().toLowerCase()) === index);
  const prompts = suggestions.filter((prompt) => example || !prompt.includes("<table>")).map((prompt) => prompt.replaceAll("<table>", example ?? ""));

  return <main className="page">
    <PageHeader title="Ask Lakehouse" description="Ask in plain language. PyLake looks through workspace records or runs a read-only query, and shows the sources behind every answer." />
    <div className={s.layout}>
      <div className={s.main}>
        <form className={s.composer} onSubmit={submit}>
          <textarea ref={input} data-ring="parent" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={4000} rows={2} aria-label="What would you like to know?" placeholder="Which region has the highest total price?"
            onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void ask(question); } }} />
          <div>
            <label>Look in<select className="input input-sm" value={scope} onChange={(event) => setScope(event.target.value)}>
              <option value="">The best match</option>
              {tables.length > 0 && <optgroup label="Lakehouse tables">{tables.map((table) => <option key={table.id} value={`table:${table.id}`}>{table.name}</option>)}</optgroup>}
              {datasets.length > 0 && <optgroup label="Datasets">{datasets.map((dataset) => <option key={dataset.id} value={`dataset:${dataset.id}`} disabled={dataset.ingestion_status !== "COMPLETED"}>{dataset.name}{dataset.ingestion_status !== "COMPLETED" ? " (not ready)" : ""}</option>)}</optgroup>}
            </select></label>
            <button type="submit" className="btn btn-primary" disabled={asking || loading || question.trim().length < 2}>{asking ? <Spinner /> : <ArrowUp size={15} aria-hidden />}Ask</button>
          </div>
        </form>
        {!asking && !answer && (loading ? <SkeletonRows rows={2} label="Loading suggestions" /> : prompts.length > 0 && <section className={s.suggestions} aria-label="Suggested questions">
          <h2>Try one of these</h2>
          <ul>{prompts.map((prompt) => <li key={prompt}><button type="button" onClick={() => { setQuestion(prompt); void ask(prompt); }}>{prompt}</button></li>)}</ul>
        </section>)}
        {error && <Notice tone="danger" action={question.trim() && !loading ? <button type="button" className="btn btn-sm" onClick={() => void ask(question)}>Try again</button> : undefined}>{error}</Notice>}
        <div aria-live="polite">
          {asking && <div className={s.working}><p><Spinner />Finding the right records</p><span className="skeleton" style={{ width: "62%", height: 18 }} /><span className="skeleton" style={{ width: "88%" }} /><span className="skeleton" style={{ height: 150 }} /></div>}
          {!asking && answer && <AskAnswerCard answer={answer} workspaceId={workspaceId} onRefine={refine} />}
        </div>
      </div>
      <aside aria-label="Recent questions" className={s.recent}>
        <h2>Recent questions</h2>
        {loading ? <SkeletonRows rows={4} label="Loading recent questions" /> : history.length
          ? <ul>{recent.map((item) => <li key={item.id}><button type="button" title="Use this question" onClick={() => { setQuestion(item.question); input.current?.focus(); }}><span>{item.question}</span><small>{answerKinds[item.answer_type]?.label ?? item.answer_type}, {timeAgo(item.created_at)}</small></button></li>)}</ul>
          : <p>Your last 30 questions appear here. Only you can see them.</p>}
      </aside>
    </div>
  </main>;
}
