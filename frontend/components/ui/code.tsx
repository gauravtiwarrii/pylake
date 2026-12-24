"use client";

import { Copy } from "lucide-react";
import type { ReactNode } from "react";
import { highlight } from "./highlight";
import { copyText } from "./toast";

export function CodeBlock({ code, language = "sql", actions, title }: { code: string; language?: string; actions?: ReactNode; title?: string }) {
  return <div className="code-block">
    <header><span>{title ?? language.toUpperCase()}</span><span className="toolbar" style={{ gap: 2 }}>{actions}
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copyText(code, "Code copied")}><Copy size={12} aria-hidden />Copy</button></span></header>
    <pre tabIndex={0} aria-label={title ?? `${language} code`}><code>{highlight(code, language)}</code></pre>
  </div>;
}
