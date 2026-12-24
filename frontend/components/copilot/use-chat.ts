import { useCallback, useEffect, useRef, useState } from "react";
import { api, streamApi } from "@/lib/api";
import { apiPageType, type AIStatus, type Context, type Conversation, type Message, type Mode, type Usage } from "./types";

type StreamEvent = { conversation_id?: string; text?: string; message?: string };

/** Reads a server-sent event stream, calling `onEvent` once per complete event. */
async function readEvents(response: Response, onEvent: (event: string, payload: StreamEvent) => void) {
  if (!response.body) throw new Error("The AI stream is unavailable.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const handle = (block: string) => {
    let event = "", data = "";
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      if (line.startsWith("data:")) data += line.slice(5).trim();
    }
    if (event && data) onEvent(event, JSON.parse(data) as StreamEvent);
  };
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() ?? "";
    blocks.forEach(handle);
    if (done) break;
  }
  if (buffer.trim()) handle(buffer);
}

/** Conversation state for Copilot: history, streaming, stopping and retrying. */
export function useChat(workspaceId: string) {
  const base = `/api/v1/workspaces/${workspaceId}/ai`;
  const [status, setStatus] = useState<AIStatus | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState("");
  const controller = useRef<AbortController | null>(null);

  const loadConversations = useCallback(async () => {
    const result = await api<Conversation[]>(`${base}/conversations`);
    if (result.error) setError(result.error); else setConversations(result.data ?? []);
  }, [base]);
  const loadUsage = useCallback(async () => {
    const result = await api<Usage>(`${base}/usage`);
    if (result.data) setUsage(result.data);
  }, [base]);

  useEffect(() => {
    let active = true;
    void Promise.all([api<AIStatus>(`${base}/status`), api<Conversation[]>(`${base}/conversations`), api<Usage>(`${base}/usage`)]).then(([ready, past, used]) => {
      if (!active) return;
      setError(ready.error ?? past.error ?? "");
      setStatus(ready.data ?? null);
      setConversations(past.data ?? []);
      setUsage(used.data ?? null);
      setLoading(false);
    });
    return () => { active = false; };
  }, [base]);

  async function open(id: string) {
    if (sending) return;
    setConversationId(id);
    setMessages([]);
    setError("");
    setRetry("");
    setOpening(true);
    const result = await api<{ messages: Message[] }>(`${base}/conversations/${id}`);
    setOpening(false);
    if (result.error) setError(result.error); else setMessages(result.data?.messages ?? []);
  }
  function startNew() {
    if (sending) return;
    setConversationId("");
    setMessages([]);
    setError("");
    setRetry("");
  }
  async function remove(id: string) {
    const result = await api(`${base}/conversations/${id}`, { method: "DELETE" });
    if (result.error) { setError(result.error); return; }
    setConversations((items) => items.filter((item) => item.id !== id));
    if (conversationId === id) startNew();
  }

  async function send(prompt: string, context: Context, mode: Mode) {
    if (!prompt || sending) return;
    setError("");
    setRetry("");
    setSending(true);
    const abort = new AbortController();
    controller.current = abort;
    const local = `local-${Date.now()}`, answer = `${local}-assistant`;
    let conversation = conversationId;
    setMessages((items) => [...items, { id: `${local}-user`, role: "user", content: prompt }, { id: answer, role: "assistant", content: "" }]);
    try {
      const response = await streamApi(`${base}/chat`, {
        prompt, mode, conversation_id: conversationId || undefined, page_type: apiPageType(context.page_type), active_view: context.active_view,
        dataset_id: context.dataset_id, table_id: context.table_id, pipeline_id: context.pipeline_id, catalog_asset_id: context.catalog_asset_id, sql_text: context.sql_text,
      }, abort.signal);
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { detail?: unknown } | null;
        throw new Error(typeof body?.detail === "string" ? body.detail : "The request could not be completed.");
      }
      await readEvents(response, (event, payload) => {
        if (event === "meta" && payload.conversation_id) conversation = payload.conversation_id;
        if (event === "delta" && payload.text) setMessages((items) => items.map((item) => item.id === answer ? { ...item, content: item.content + payload.text } : item));
        if (event === "error") throw new Error(payload.message ?? "The AI response could not be completed.");
      });
    } catch (problem) {
      setError(abort.signal.aborted ? "Stopped. The partial answer was discarded." : problem instanceof Error ? problem.message : "The AI response could not be completed.");
      setRetry(prompt);
      setMessages((items) => items.filter((item) => item.id !== answer));
    } finally {
      if (controller.current === abort) controller.current = null;
      setSending(false);
    }
    if (conversation) setConversationId(conversation);
    await Promise.all([loadConversations(), loadUsage()]);
  }

  return { status, usage, conversations, conversationId, messages, loading, opening, sending, error, retry, setError, loadUsage, open, startNew, remove, send, stop: () => controller.current?.abort() };
}
