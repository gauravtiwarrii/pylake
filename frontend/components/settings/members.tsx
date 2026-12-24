"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { UserMinus } from "lucide-react";
import { Badge, Notice, Spinner } from "@/components/ui/feedback";
import { useConfirm } from "@/components/ui/confirm";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import s from "./settings.module.css";

export type Member = { id: string; user_id: string; role: string; joined_at: string; email: string | null; full_name: string | null };

const roles = [
  { value: "VIEWER", label: "Viewer", can: "Reads data, runs queries and asks questions" },
  { value: "EDITOR", label: "Editor", can: "Also uploads data and changes tables, pipelines and rules" },
  { value: "ADMIN", label: "Admin", can: "Also manages members, settings and the audit log" },
];

export function Members({ workspaceId, members, me, canManage, reload }: { workspaceId: string; members: Member[]; me?: string; canManage: boolean; reload: () => Promise<void> }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("VIEWER");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const { confirm, dialog } = useConfirm();
  const router = useRouter();
  const path = `/api/v1/workspaces/${workspaceId}/members`;
  const name = (member: Member) => member.full_name || member.email || "Member";

  const add = async (event: FormEvent) => {
    event.preventDefault();
    setBusy("add"); setError("");
    const result = await api<Member>(path, { method: "POST", body: JSON.stringify({ email: email.trim(), role }) });
    if (result.error) setError(result.status === 404 ? "No PyLake account uses this email yet. Ask them to create one, then add them here." : result.error);
    else { setEmail(""); toast("Member added"); await reload(); }
    setBusy("");
  };
  const change = async (member: Member, next: string) => {
    setBusy(member.id); setError("");
    const result = await api<Member>(`${path}/${member.id}`, { method: "PATCH", body: JSON.stringify({ role: next }) });
    if (result.error) setError(result.error); else { toast(`${name(member)} is now ${next === "VIEWER" ? "a viewer" : next === "EDITOR" ? "an editor" : "an admin"}`); await reload(); }
    setBusy("");
  };
  const remove = async (member: Member) => {
    const self = member.user_id === me;
    if (!await confirm({ title: self ? "Leave this workspace?" : `Remove ${name(member)}?`, body: self ? "You lose access straight away. Another admin has to add you back." : "They lose access straight away. Their uploads, pipelines and queries stay in the workspace.", confirmLabel: self ? "Leave workspace" : "Remove member", danger: true })) return;
    setBusy(member.id); setError("");
    const result = await api(`${path}/${member.id}`, { method: "DELETE" });
    setBusy("");
    if (result.error) return setError(result.error);
    if (self) { router.push("/workspaces"); return; }
    toast("Member removed");
    await reload();
  };

  return <>
    {canManage && <form className={s.invite} onSubmit={add}>
      <label className="field"><span>Email</span><input className="input" type="email" required value={email} placeholder="name@company.com" autoComplete="off" onChange={(event) => { setEmail(event.target.value); setError(""); }} /></label>
      <label className="field"><span>Role</span><select className="input" value={role} onChange={(event) => setRole(event.target.value)}>{roles.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      <button type="submit" className="btn btn-primary" disabled={!!busy}>{busy === "add" && <Spinner />}Add member</button>
      <p className="field-hint">{roles.find((item) => item.value === role)!.can}.</p>
    </form>}
    {error && <div className="card-pad"><Notice tone="danger">{error}</Notice></div>}
    <ul className="list">{members.map((member) => <li key={member.id} className={s.member}>
      <span className="app-avatar" aria-hidden>{name(member).slice(0, 1).toUpperCase()}</span>
      <span className={s.person}><strong>{name(member)}{member.user_id === me && <span className="muted"> (you)</span>}</strong><small>{member.email}</small></span>
      <small className={s.joined}>Joined {formatDate(member.joined_at)}</small>
      {member.role === "OWNER" ? <Badge tone="info">Owner</Badge> : canManage ? <select className="input input-sm" aria-label={`Role for ${name(member)}`} disabled={!!busy} value={member.role} onChange={(event) => void change(member, event.target.value)}>{roles.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
        : <Badge>{roles.find((item) => item.value === member.role)?.label ?? member.role}</Badge>}
      {canManage && (member.role === "OWNER" ? <span /> : <button type="button" className="btn btn-icon btn-sm btn-ghost" aria-label={`Remove ${name(member)}`} title="Remove" disabled={!!busy} onClick={() => void remove(member)}><UserMinus size={14} aria-hidden /></button>)}
    </li>)}</ul>
    {dialog}
  </>;
}
