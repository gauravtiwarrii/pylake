"use client";

import Link from "next/link";
import { ArrowUpRight, Copy } from "lucide-react";
import { Badge } from "@/components/ui/feedback";
import { copyText } from "@/components/ui/toast";
import s from "./impact.module.css";

export type Repair = {
  type: string;
  record_id: string;
  before: string;
  after: string;
  status: string;
  validated_read_only: boolean;
};

const parts = (sql: string) => sql.split(/(\s+|[(),;])/);
const bare = (word: string) => word.replace(/["`]/g, "").toLowerCase();

/** Marks words that are only on this side, ignoring quoting and layout changes made by the rewriter. */
function Marked({ sql, other }: { sql: string; other: string }) {
  const known = new Set(parts(other).map(bare));
  return <code>{parts(sql).map((word, index) => word.trim() && !known.has(bare(word)) ? <mark key={index}>{word}</mark> : word)}</code>;
}

export function RepairDiff({ repair, name = "Draft SQL repair", workspaceId }: { repair: Repair; name?: string; workspaceId?: string }) {
  return <article aria-label="Draft SQL repair" className={s.repair}>
    <header><h4>{name}</h4>{repair.validated_read_only && <Badge tone="success">Read-only checked</Badge>}<span className="muted">Draft only - not applied</span></header>
    <div>
      <figure data-side="before"><figcaption>Before</figcaption><pre tabIndex={0} aria-label="SQL before"><Marked sql={repair.before} other={repair.after} /></pre></figure>
      <figure data-side="after"><figcaption>After (draft)</figcaption><pre tabIndex={0} aria-label="SQL after"><Marked sql={repair.after} other={repair.before} /></pre></figure>
    </div>
    <footer className="toolbar"><button type="button" className="btn btn-sm" onClick={() => void copyText(repair.after, "Draft SQL copied")}><Copy size={13} aria-hidden />Copy draft SQL</button>
      {workspaceId && <Link className="btn btn-sm btn-ghost" href={`/workspaces/${workspaceId}/sql?sql=${encodeURIComponent(repair.after)}`}>Open in SQL Workspace<ArrowUpRight size={13} aria-hidden /></Link>}</footer>
  </article>;
}
