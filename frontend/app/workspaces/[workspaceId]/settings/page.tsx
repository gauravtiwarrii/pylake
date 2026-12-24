"use client";

import { FormEvent, use, useCallback, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useClerk } from "@clerk/nextjs";
import { Monitor, Moon, Sun } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Members, type Member } from "@/components/settings/members";
import { Workers } from "@/components/settings/workers";
import { useTheme, type ThemePreference } from "@/components/theme-provider";
import { useConfirm } from "@/components/ui/confirm";
import { ErrorState, Notice, SkeletonRows, Spinner } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { formatDate, plural } from "@/lib/format";
import s from "@/components/settings/settings.module.css";

type Workspace = { id: string; name: string; slug: string; description: string | null; owner_id: string; created_at: string };

function Section({ id, title, about, children }: { id: string; title: string; about: ReactNode; children: ReactNode }) {
  return <section id={id} className={s.section} aria-labelledby={id + "-title"}><header><h2 id={id + "-title"}>{title}</h2><p>{about}</p></header><div className="card">{children}</div></section>;
}

function General({ workspace, canManage, saved }: { workspace: Workspace; canManage: boolean; saved: (next: Workspace) => void }) {
  const [name, setName] = useState(workspace.name);
  const [slug, setSlug] = useState(workspace.slug);
  const [description, setDescription] = useState(workspace.description ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const changed = name !== workspace.name || slug !== workspace.slug || description !== (workspace.description ?? "");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true); setError("");
    const result = await api<Workspace>(`/api/v1/workspaces/${workspace.id}`, { method: "PATCH", body: JSON.stringify({ name, slug, description: description || null }) });
    setSaving(false);
    if (!result.data) return setError(result.error ?? "The workspace could not be saved.");
    saved(result.data);
    toast("Workspace saved");
  };
  return <form className={s.form} onSubmit={submit}>
    <label className="field"><span>Name</span><input className="input" required maxLength={200} disabled={!canManage} value={name} onChange={(event) => setName(event.target.value)} /></label>
    <label className="field"><span>Address</span><input className="input mono" required maxLength={200} disabled={!canManage} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" title="Lowercase letters, numbers and single hyphens" value={slug} aria-describedby="address-hint" onChange={(event) => setSlug(event.target.value.toLowerCase())} /><span className="field-hint" id="address-hint">Lowercase letters, numbers and hyphens. Must be unique.</span></label>
    <label className="field"><span>Description</span><textarea className="input" maxLength={1000} rows={3} disabled={!canManage} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
    {error && <Notice tone="danger">{error}</Notice>}
    {canManage && <div className="toolbar"><button type="submit" className="btn btn-primary" disabled={!changed || saving}>{saving && <Spinner />}Save changes</button>
      {changed && !saving && <button type="button" className="btn btn-ghost" onClick={() => { setName(workspace.name); setSlug(workspace.slug); setDescription(workspace.description ?? ""); setError(""); }}>Discard</button>}</div>}
  </form>;
}

const themes: { value: ThemePreference; label: string; icon: typeof Sun }[] = [{ value: "dark", label: "Dark", icon: Moon }, { value: "light", label: "Light", icon: Sun }, { value: "system", label: "Match system", icon: Monitor }];

export default function SettingsPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = use(params);
  const { user } = useAuth();
  const { openUserProfile } = useClerk();
  const { preference, setTheme } = useTheme();
  const { confirm, dialog } = useConfirm();
  const router = useRouter();
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [error, setError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    const [detail, people] = await Promise.all([api<Workspace>(`/api/v1/workspaces/${workspaceId}`), api<Member[]>(`/api/v1/workspaces/${workspaceId}/members`)]);
    setError(detail.error ?? people.error ?? "");
    if (detail.data) setWorkspace(detail.data);
    if (Array.isArray(people.data)) setMembers(people.data);
  }, [workspaceId]);
  useEffect(() => {
    if (!user) return;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load, user]);
  // Links such as settings#members arrive before the sections exist.
  const ready = !!workspace && !!members;
  useEffect(() => { if (ready && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView(); }, [ready]);

  if (error && !ready) return <main className="page"><ErrorState title="Settings did not load" message={error} onRetry={() => void load()} /></main>;
  if (!workspace || !members) return <main className="page"><PageHeader title="Settings" /><div className="card"><SkeletonRows rows={6} label="Loading settings" /></div></main>;
  const role = members.find((member) => member.user_id === user?.id)?.role ?? "";
  const canManage = role === "OWNER" || role === "ADMIN";

  const remove = async () => {
    if (!await confirm({ title: `Delete ${workspace.name}?`, danger: true, confirmLabel: "Delete workspace", typeToConfirm: workspace.slug,
      body: <>This removes the workspace for {members.length === 1 ? "you" : `all ${members.length} members`}: its datasets, lakehouse tables, pipelines, queries and history. It cannot be undone.</> })) return;
    setDeleting(true); setDeleteError("");
    const result = await api(`/api/v1/workspaces/${workspaceId}`, { method: "DELETE" });
    if (result.error) { setDeleting(false); setDeleteError(result.error); return; }
    toast("Workspace deleted");
    router.replace("/workspaces");
  };

  return <main className={`page ${s.settings}`}>
    <PageHeader title="Settings" />
    {!canManage && <div className={s.readonly}><Notice>You can see these settings. Owners and admins can change them.</Notice></div>}
    <Section id="general" title="General" about={`Created ${formatDate(workspace.created_at)}. The address identifies this workspace and does not affect its links.`}>
      <General key={workspace.name + workspace.slug} workspace={workspace} canManage={canManage} saved={(next) => { setWorkspace(next); window.dispatchEvent(new Event("pylake:workspaces")); }} /></Section>
    <Section id="members" title="Members" about={`${plural(members.length, "person", "people")} can open this workspace. The server checks a member's role on every request.`}>
      <Members workspaceId={workspaceId} members={members} me={user?.id} canManage={canManage} reload={load} /></Section>
    {canManage && <Section id="workers" title="Pipeline workers" about="Workers pick up queued runs. They serve every workspace on this server."><Workers workspaceId={workspaceId} /></Section>}
    <Section id="preferences" title="Your preferences" about="These apply to you, in this browser."><div className={s.form}>
      <fieldset className="choices"><legend>Appearance</legend>{themes.map((item) => <label key={item.value} className="choice"><input type="radio" name="theme" checked={preference === item.value} onChange={() => setTheme(item.value)} /><item.icon size={14} aria-hidden />{item.label}</label>)}</fieldset>
      <div className={s.account}><span><strong>{user?.full_name || user?.email}</strong><small>{user?.email}</small></span><button type="button" className="btn" onClick={() => openUserProfile()}>Account and security</button></div></div></Section>
    {role === "OWNER" && <Section id="delete" title="Delete workspace" about="Only the owner can do this."><div className={s.danger}>
      <p>Removes every dataset, table, pipeline and query in {workspace.name} for all members.</p>
      <button type="button" className="btn btn-danger" disabled={deleting} onClick={() => void remove()}>{deleting && <Spinner />}Delete workspace</button>
      {deleteError && <Notice tone="danger">{deleteError}</Notice>}</div></Section>}
    {dialog}
  </main>;
}
