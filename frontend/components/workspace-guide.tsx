"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export function WorkspaceGuide({ workspaceId, userId }: { workspaceId: string; userId: string }) {
  const key = `pylake-guide:${userId}:${workspaceId}`;
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(!localStorage.getItem(key)), 0);
    return () => clearTimeout(timer);
  }, [key]);
  if (!visible) return null;
  return <section className="my-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
    <div className="flex justify-between gap-3"><h3 className="font-semibold">Build your first workflow</h3>
      <button className="text-sm text-[var(--muted)]" onClick={() => { localStorage.setItem(key, "dismissed"); setVisible(false); }}>Dismiss</button></div>
    <ol className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
      {[["data","Import a dataset","Upload a source file and inspect its columns."],["sql","Query a Silver table","Materialize a table in Lakehouse, then explore it with SQL."],["pipelines","Create a pipeline","Connect a source to a transformation and review the run."]].map(([route,title,detail], i) =>
        <li key={route}><Link className="font-semibold text-[var(--accent)]" href={`/workspaces/${workspaceId}/${route}`}>{i + 1}. {title}</Link><p className="mt-1 text-[var(--muted)]">{detail}</p></li>)}
    </ol>
  </section>;
}
