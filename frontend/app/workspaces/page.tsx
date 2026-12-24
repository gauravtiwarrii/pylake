"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { Boxes, ChevronRight, GraduationCap, Plus, Trophy, X } from "lucide-react";
import { useUser } from "@clerk/nextjs";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { StudioDialog } from "@/components/studio-dialog";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, ErrorState, Notice, SkeletonRows, Spinner } from "@/components/ui/feedback";
import s from "@/components/workspace/workspace.module.css";

type Workspace = { id: string; name: string; slug: string; description: string | null; owner_id: string; created_at?: string };

const toSlug = (value: string) => value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

function CreateWorkspace({ close, created }: { close: () => void; created: (workspace: Workspace) => void }) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setSaving(true);
    const result = await api<Workspace>("/api/v1/workspaces", { method: "POST", body: JSON.stringify({ name, slug, description: description || null }) });
    setSaving(false);
    if (result.data) created(result.data);
    else setError(result.error ?? "The workspace could not be created.");
  };
  return <StudioDialog titleId="create-workspace" onClose={close} busy={saving}>
    <form onSubmit={submit}>
      <div className="dialog-head"><h2 id="create-workspace">Create a workspace</h2><button type="button" className="btn btn-icon btn-sm btn-ghost" onClick={close} aria-label="Close"><X size={16} aria-hidden /></button></div>
      <div className="dialog-body">
        {error && <Notice tone="danger">{error}</Notice>}
        <label className="field"><span>Name</span><input className="input" autoFocus required maxLength={200} value={name} placeholder="Retail Analytics"
          onChange={(event) => { setName(event.target.value); if (!slugEdited) setSlug(toSlug(event.target.value)); }} /></label>
        <label className="field"><span>Address</span><input className="input mono" required maxLength={200} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" title="Lowercase letters, numbers and single hyphens" value={slug} aria-describedby="slug-hint"
          onChange={(event) => { setSlugEdited(true); setSlug(event.target.value.toLowerCase()); }} /><span className="field-hint" id="slug-hint">Lowercase letters, numbers and hyphens. Must be unique.</span></label>
        <label className="field"><span>Description <span className="field-hint">optional</span></span><textarea className="input" maxLength={1000} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
      </div>
      <div className="dialog-foot"><button type="button" className="btn" onClick={close} disabled={saving}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving && <Spinner />}Create workspace</button></div>
    </form>
  </StudioDialog>;
}

export default function WorkspacesPage() {
  const { user } = useUser();
  const router = useRouter();
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const result = await api<Workspace[]>("/api/v1/workspaces");
    setError(result.error ?? "");
    if (result.data) setWorkspaces(result.data);
  }, []);
  useEffect(() => {
    if (!user) return;
    const timer = window.setTimeout(() => {
      void load();
      if (new URLSearchParams(window.location.search).get("new")) setCreating(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [user, load]);
  const close = () => { setCreating(false); if (window.location.search) window.history.replaceState(null, "", "/workspaces"); };

  return <main className="page" style={{ maxWidth: 1040 }}>
    <PageHeader title="Workspaces" description="Each workspace has its own data, pipelines, queries and members."
      actions={!!workspaces?.length && <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={15} aria-hidden />New workspace</button>} />
    <section className="card" aria-label="Your workspaces">
      {error ? <ErrorState title="Your workspaces did not load" message={error} onRetry={load} />
        : !workspaces ? <SkeletonRows rows={3} label="Loading workspaces" />
        : workspaces.length === 0 ? <EmptyState icon={Boxes} title="Create your first workspace" action={<button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={15} aria-hidden />New workspace</button>}>A workspace keeps one team or project together: source files, lakehouse tables, SQL and pipelines.</EmptyState>
        : <div className={s.directory}>{workspaces.map((workspace) => <Link key={workspace.id} href={`/workspaces/${workspace.id}`} className={s.space}>
          <span className={s.monogram} aria-hidden>{workspace.name.slice(0, 1).toUpperCase()}</span>
          <div style={{ minWidth: 0 }}><h2 className="truncate-1">{workspace.name}</h2><p className="truncate-1">{workspace.description || workspace.slug}</p></div>
          {workspace.created_at ? <time dateTime={workspace.created_at}>Created {formatDate(workspace.created_at)}</time> : <span />}<ChevronRight size={16} aria-hidden /></Link>)}</div>}
    </section>
    <section className="section" aria-label="Learn and practice"><div className="card list">
      <Link className="row" href="/academy" style={{ minHeight: 56 }}><GraduationCap size={18} aria-hidden style={{ color: "var(--muted)" }} /><span style={{ flex: 1 }}><strong style={{ fontWeight: 500 }}>Academy</strong><span className="muted" style={{ display: "block" }}>Courses with labs that run in a real workspace</span></span><ChevronRight size={16} aria-hidden /></Link>
      <Link className="row" href="/arena" style={{ minHeight: 56 }}><Trophy size={18} aria-hidden style={{ color: "var(--muted)" }} /><span style={{ flex: 1 }}><strong style={{ fontWeight: 500 }}>Engineering Arena</strong><span className="muted" style={{ display: "block" }}>Graded data engineering missions</span></span><ChevronRight size={16} aria-hidden /></Link>
    </div></section>
    {creating && <CreateWorkspace close={close} created={(workspace) => { window.dispatchEvent(new Event("pylake:workspaces")); router.push(`/workspaces/${workspace.id}`); }} />}
  </main>;
}
