import type { AIPageContextValue } from "@/components/ai-page-context";

export type Conversation = { id: string; title: string; updated_at: string };
export type Message = { id: string; role: "user" | "assistant"; content: string };
export type Mode = "simple" | "detailed" | "technical";
export type Context = Omit<AIPageContextValue, "pathname">;
export type AIStatus = { configured: boolean; provider: string; model: string };
export type Usage = { requests: number; input_tokens: number; output_tokens: number; tokens_reported: boolean };

export type DraftKind = "sql" | "explain" | "fix" | "profile" | "transformation" | "pipeline";
export type Draft = {
  id: string;
  /** How many messages came before it, so it keeps its place in the conversation. */
  after: number;
  kind: DraftKind;
  ask: string;
  value?: Record<string, unknown>;
  error?: string;
  datasetId?: string;
  tableId?: string;
};

/** The API has no page types for Ask and Impact, so they are sent as the nearest one it knows. */
export function apiPageType(page: Context["page_type"]) {
  return page === "ask" ? "workspace" : page === "impact" ? "lineage" : page;
}

const providers: Record<string, string> = { openai: "OpenAI", openai_compatible: "OpenAI-compatible API", anthropic: "Anthropic", gemini: "Gemini", google: "Google", groq: "Groq", ollama: "Ollama", azure_openai: "Azure OpenAI" };
export const providerName = (key: string) => providers[key.toLowerCase()] ?? key;
