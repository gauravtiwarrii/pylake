import type { ReactNode } from "react";

const SQL_WORDS = "select|from|where|group|by|order|having|limit|offset|join|left|right|inner|outer|full|cross|on|as|and|or|not|null|is|in|like|ilike|between|case|when|then|else|end|distinct|union|all|except|intersect|with|over|partition|asc|desc|true|false|cast|using|exists|interval|create|table|view|values|qualify|rows|range|preceding|following|current|row";
const PY_WORDS = "def|return|import|from|as|if|elif|else|for|while|in|not|and|or|is|None|True|False|class|with|try|except|finally|raise|lambda|yield|assert|pass|break|continue|global|async|await";
const pattern = (words: string, comment: string) =>
  new RegExp(`(${comment}[^\\n]*|/\\*[\\s\\S]*?\\*/)|('(?:[^']|'')*'|"(?:[^"\\\\]|\\\\.)*")|\\b(\\d+(?:\\.\\d+)?)\\b|\\b(${words})\\b|\\b([A-Za-z_][\\w]*)(?=\\()`, "gi");

/** Lightweight tokeniser for display-only code. Unknown languages render as plain text. */
export function highlight(code: string, language = "sql"): ReactNode[] {
  const kind = language.toLowerCase();
  const matcher = ["sql", "duckdb"].includes(kind) ? pattern(SQL_WORDS, "--") : ["python", "py"].includes(kind) ? pattern(PY_WORDS, "#") : null;
  if (!matcher) return [code];
  const out: ReactNode[] = [];
  let last = 0;
  for (const match of code.matchAll(matcher)) {
    const at = match.index;
    if (at > last) out.push(code.slice(last, at));
    const type = match[1] ? "c" : match[2] ? "s" : match[3] ? "n" : match[4] ? "k" : "f";
    out.push(<span key={at} className={"tok-" + type}>{match[0]}</span>);
    last = at + match[0].length;
  }
  out.push(code.slice(last));
  return out;
}
