"use client";

import { Fragment, use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronLeft, ChevronRight, Fingerprint, LockKeyhole, RefreshCw } from "lucide-react";
import { useAIPageContext } from "@/components/ai-page-context";
import { useAuth } from "@/components/auth-provider";
import { describeAction, describeMetadata, targetLink, type AuditItem } from "@/components/settings/audit-text";
import { CodeBlock } from "@/components/ui/code";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { api } from "@/lib/api";
import { formatDate, formatDateTime, parseDate } from "@/lib/format";
import s from "@/components/settings/settings.module.css";

type Member = { user_id: string; full_name: string | null; email: string | null };
type Page = { items: AuditItem[]; total: number };
const size = 25;

const clock = (value: string) => parseDate(value).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
function dayName(value: string) {
  const date = parseDate(value), today = new Date();
  const days = Math.round((new Date(today.toDateString()).getTime() - new Date(date.toDateString()).getTime()) / 86400000);
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : formatDate(value);
}

export default function AuditPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = use(params);
  const { user } = useAuth();
  const [data, setData] = useState<Page | null>(null);
  const [people, setPeople] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string>();
  const [problem, setProblem] = useState<{ message: string; denied: boolean }>();
  const [loading, setLoading] = useState(true);
  useAIPageContext({ page_type: "audit", active_view: "events" });

  const load = useCallback(async () => {
    setLoading(true);
    const response = await api<Page>(`/api/v1/workspaces/${workspaceId}/audit?page=${page}&page_size=${size}`);
    setLoading(false);
    setProblem(response.error ? { message: response.error, denied: response.status === 403 } : undefined);
    if (response.data) setData(response.data);
  }, [page, workspaceId]);
  useEffect(() => {
    if (!user) return;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load, user]);
  useEffect(() => {
    if (!user) return;
    void api<Member[]>(`/api/v1/workspaces/${workspaceId}/members`).then((result) => {
      if (Array.isArray(result.data)) setPeople(Object.fromEntries(result.data.map((member) => [member.user_id, member.full_name || member.email || "Member"])));
    });
  }, [user, workspaceId]);

  const items = data?.items ?? [];
  // The same person repeating the same action takes one row. Its details still list every event.
  const groups = items.reduce<AuditItem[][]>((all, item) => {
    const last = all[all.length - 1]?.[0];
    if (last && last.action === item.action && last.actor_id === item.actor_id && !targetLink(workspaceId, item) && !targetLink(workspaceId, last) && dayName(last.created_at) === dayName(item.created_at)) all[all.length - 1].push(item);
    else all.push([item]);
    return all;
  }, []);
  const turn = (next: number) => { setOpen(undefined); setPage(next); };
  return <main className="page">
    <PageHeader title="Audit log" description="Changes, runs and AI access in this workspace, newest first."
      actions={!problem?.denied && <button type="button" className="btn" disabled={loading} onClick={() => void load()}><RefreshCw size={14} aria-hidden />Refresh</button>} />
    {problem?.denied ? <div className="card"><EmptyState icon={LockKeyhole} title="Only owners and admins can read the audit log" action={<Link className="btn" href={`/workspaces/${workspaceId}/settings#members`}>See who manages this workspace</Link>}>Ask one of them to check an event for you or to change your role.</EmptyState></div>
      : problem ? <ErrorState title="The audit log did not load" message={problem.message} onRetry={() => void load()} />
      : !data ? <div className="card"><SkeletonRows rows={10} label="Loading events" /></div>
      : !items.length ? <div className="card"><EmptyState icon={Fingerprint} title="No events yet">Uploads, pipeline changes, member changes and AI access are recorded here as they happen.</EmptyState></div>
      : <div className={`card ${s.audit}`} aria-busy={loading}>
        <ol>{groups.map((group, index) => {
          const item = group[0], first = group[group.length - 1];
          const day = dayName(item.created_at), note = group.length > 1 ? `${group.length} times${clock(first.created_at) === clock(item.created_at) ? "" : ` since ${clock(first.created_at)}`}` : describeMetadata(item.metadata), link = targetLink(workspaceId, item);
          const who = item.actor_id ? people[item.actor_id] ?? "Former member" : "PyLake";
          return <Fragment key={item.id}>
            {(index === 0 || dayName(groups[index - 1][0].created_at) !== day) && <li className={s.day}><h2>{day}</h2></li>}
            <li><div className={s.event}>
              <time dateTime={parseDate(item.created_at).toISOString()} title={formatDateTime(item.created_at)}>{clock(item.created_at)}</time>
              <span className={s.who}><span className="app-avatar" aria-hidden>{who.slice(0, 1).toUpperCase()}</span>{who}</span>
              <span className={s.what}><strong>{describeAction(item.action)}</strong>{note && <small>{note}</small>}</span>
              {link ? <Link className="btn btn-ghost btn-sm" href={link} aria-label={`Open: ${describeAction(item.action)}`}>Open<ArrowUpRight size={13} aria-hidden /></Link> : <span />}
              <button type="button" className="btn btn-icon btn-sm btn-ghost" aria-expanded={open === item.id} aria-label={`Details: ${describeAction(item.action)}`} onClick={() => setOpen(open === item.id ? undefined : item.id)}><ChevronRight size={14} aria-hidden /></button>
            </div>
              {open === item.id && <div className={s.raw}><CodeBlock language="json" title={group.length > 1 ? "Recorded events" : "Recorded event"} code={JSON.stringify(group.length > 1 ? group : item, null, 2)} /></div>}</li></Fragment>;
        })}</ol>
        <nav className="pager" aria-label="Audit log pages"><span>{(page - 1) * size + 1} to {Math.min(page * size, data.total)} of {data.total.toLocaleString()}</span><span className="toolbar">
          <button type="button" className="btn btn-sm" disabled={page === 1 || loading} onClick={() => turn(page - 1)}><ChevronLeft size={13} aria-hidden />Newer</button>
          <button type="button" className="btn btn-sm" disabled={page * size >= data.total || loading} onClick={() => turn(page + 1)}>Older<ChevronRight size={13} aria-hidden /></button></span></nav>
      </div>}
  </main>;
}
