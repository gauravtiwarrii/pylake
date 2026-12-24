"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { LockKeyhole, Plus } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm";
import { EmptyState, Notice, SkeletonRows, Spinner, StatusBadge } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { formatDate } from "@/lib/format";
import s from "../arena.module.css";

type Draft = {
  id: string;
  slug: string;
  definition: Record<string, unknown>;
  revision: number;
  status: "DRAFT" | "IN_REVIEW" | "APPROVED" | "PUBLISHED";
  author_clerk_id: string;
  reviewer_clerk_id: string | null;
};
type Version = { version: number; fingerprint: string; evaluator_version: string; created_at: string };
type VersionHistory = { slug: string; selected_version: number; versions: Version[] };

const template = {
  slug: "", title: "", category: "", difficulty: "Easy", difficulty_rank: 1,
  estimated_minutes: 15, xp_reward: 100, summary: "", business_context: "",
  problem_statement: "", requirements: [""], acceptance_criteria: [""],
  resource_constraints: "Read-only SQL over the supplied synthetic table.",
  table: "source_rows", columns: [{ name: "id", type: "VARCHAR", description: "" }],
  rows: [["example"]], expected_columns: ["id"], expected_rows: [["example"]],
  required_columns: ["id"], hint_levels: ["", "", "", "", ""],
  reference_sql: "SELECT id FROM source_rows ORDER BY id",
  protected_cases: [
    { rows: [["case-a"]], expected_columns: ["id"], expected_rows: [["case-a"]] },
    { rows: [["case-b"]], expected_columns: ["id"], expected_rows: [["case-b"]] },
  ],
};

export default function ArenaAuthoringPage() {
  const { confirm, dialog } = useConfirm();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [reviews, setReviews] = useState<Draft[]>([]);
  const [selected, setSelected] = useState<Draft | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [source, setSource] = useState(JSON.stringify(template, null, 2));
  const [versions, setVersions] = useState<VersionHistory | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [denied, setDenied] = useState(false);
  const dirty = !reviewing && source !== JSON.stringify(selected?.definition ?? template, null, 2);

  const refresh = useCallback(async () => {
    const [own, queue] = await Promise.all([
      api<{ drafts: Draft[] }>("/api/v1/arena/authoring/drafts"),
      api<{ drafts: Draft[] }>("/api/v1/arena/authoring/reviews"),
    ]);
    setLoaded(true);
    if (own.status === 403 || queue.status === 403) { setDenied(true); return; }
    if (own.error || queue.error) { setError(own.error ?? queue.error ?? "Your missions did not load."); return; }
    setError("");
    setDrafts(own.data?.drafts ?? []);
    setReviews(queue.data?.drafts ?? []);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);
  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);

  const mayLeave = async () => !dirty || await confirm({ title: "Discard unsaved changes?", body: "Your edits to this mission have not been saved.", confirmLabel: "Discard", cancelLabel: "Keep editing", danger: true });
  const showDraft = async (draft: Draft, isReview = false) => {
    if (!await mayLeave()) return;
    setSelected(draft); setReviewing(isReview);
    setSource(JSON.stringify(draft.definition, null, 2));
    setVersions(null); setError(""); setNotice("");
  };

  const startNew = async () => {
    if (!await mayLeave()) return;
    setSelected(null); setReviewing(false); setVersions(null);
    setSource(JSON.stringify(template, null, 2)); setError(""); setNotice("");
  };

  const parse = () => {
    try {
      const value: unknown = JSON.parse(source);
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("the definition must be one JSON object.");
      return value as Record<string, unknown>;
    } catch (cause) {
      setError(cause instanceof Error ? `Invalid JSON: ${cause.message}` : "Invalid JSON.");
      return null;
    }
  };

  const execute = async (action: "create" | "save" | "request-review" | "publish" | "approve" | "reject") => {
    const definition = action === "create" || action === "save" ? parse() : null;
    if ((action === "create" || action === "save") && !definition) return;
    if (action !== "create" && !selected) return;
    setBusy(true); setError(""); setNotice("");
    const base = "/api/v1/arena/authoring/drafts";
    const path = action === "create" ? base : action === "save" ? `${base}/${selected!.id}`
      : action === "approve" || action === "reject" ? `${base}/${selected!.id}/review`
      : `${base}/${selected!.id}/${action}`;
    const body = action === "create" ? { definition }
      : action === "save" ? { revision: selected!.revision, definition }
      : action === "approve" || action === "reject" ? { revision: selected!.revision, approved: action === "approve" }
      : { revision: selected!.revision };
    const response = await api<Draft | { draft: Draft; slug: string; version: number }>(path, {
      method: action === "save" ? "PATCH" : "POST", body: JSON.stringify(body),
    });
    setBusy(false);
    if (response.error) { setError(response.error); return; }
    const result = response.data && "draft" in response.data ? response.data.draft : response.data;
    if (result) { setSelected(result); setSource(JSON.stringify(result.definition, null, 2)); }
    if (action === "approve" || action === "reject") { setSelected(null); setReviewing(false); }
    setNotice(action === "publish" ? `Version ${"version" in (response.data ?? {}) ? (response.data as { version: number }).version : ""} published.` : ({ create: "Draft created.", save: "Revision saved.", "request-review": "Sent for review.", approve: "Mission approved.", reject: "Returned to its author as a draft." })[action]);
    await refresh();
  };

  const loadVersions = async () => {
    if (!selected) return;
    const response = await api<VersionHistory>(`/api/v1/arena/authoring/versions/${encodeURIComponent(selected.slug)}`);
    if (response.data) { setVersions(response.data); setError(""); }
    else setError(response.error ?? "Published versions did not load.");
  };

  const selectVersion = async (version: number) => {
    if (!versions || busy || !await confirm({ title: `Use version ${version}?`, body: "New attempts will use it. Attempts already under way keep the version they started with.", confirmLabel: `Use version ${version}` })) return;
    setBusy(true); setError("");
    const response = await api<{ selected_version: number }>(`/api/v1/arena/authoring/versions/${encodeURIComponent(versions.slug)}/select`, {
      method: "POST", body: JSON.stringify({ version, expected_version: versions.selected_version }),
    });
    setBusy(false);
    if (response.error) { await loadVersions(); setError(response.error); return; }
    setNotice(`New attempts now use version ${version}.`);
    await loadVersions();
  };

  const editable = !reviewing && (!selected || selected.status === "DRAFT");
  const stage = !selected ? "Fill in the definition, then create a draft. Nothing is public until it is reviewed and published."
    : reviewing ? "Someone else wrote this. Approving runs its reference solution first." : { DRAFT: "Save your changes, then ask another author to review it.", IN_REVIEW: "Waiting for another author. You cannot review your own mission.", APPROVED: "Reviewed and ready to publish.", PUBLISHED: "Live in the Arena. Published versions never change." }[selected.status];
  const row = (draft: Draft, isReview: boolean) => <button key={draft.id} type="button" className="row" aria-current={selected?.id === draft.id ? "true" : undefined} onClick={() => void showDraft(draft, isReview)}><span><strong>{draft.slug || "Untitled mission"}</strong><small>Revision {draft.revision}</small></span><StatusBadge status={draft.status} /></button>;

  return <main className="page">
    <PageHeader title="Mission authoring" description="Write, review and publish missions. Definitions and protected cases are visible only to authors."
      actions={loaded && !denied && <button type="button" className="btn" onClick={() => void startNew()} disabled={busy}><Plus size={15} aria-hidden />New mission</button>} />
    {!loaded ? <SkeletonRows rows={5} label="Checking your access" /> : denied ? <div className="card" role="alert"><EmptyState icon={LockKeyhole} title="You do not have Arena author access" action={<Link href="/arena" className="btn">Back to missions</Link>}>Authoring is limited to people an administrator has approved.</EmptyState></div> : <div className="browse">
      <aside className="card browse-list" aria-label="Missions"><div className="browse-items">
        <h2 className={s.groupLabel}>Your missions</h2>{drafts.length ? <div className="list">{drafts.map((draft) => row(draft, false))}</div> : <p className="card-pad muted">No drafts yet.</p>}
        <h2 className={s.groupLabel}>Waiting for your review</h2>{reviews.length ? <div className="list">{reviews.map((draft) => row(draft, true))}</div> : <p className="card-pad muted">Nothing to review.</p>}
      </div></aside>
      <section className={s.author} aria-label="Mission definition">
        <header><div><h2>{selected?.slug || "New mission"}</h2><p>{stage}</p></div><span className="toolbar">{dirty && <span className="muted">Unsaved changes</span>}{selected && <StatusBadge status={selected.status} />}</span></header>
        {error && <Notice tone="danger">{error}</Notice>}
        {notice && <Notice tone="success" live>{notice}</Notice>}
        <label className="field"><span>Mission definition JSON</span><textarea className="input mono" spellCheck={false} value={source} readOnly={!editable} onChange={(event) => setSource(event.target.value)} /></label>
        <div className="toolbar">
          {!selected && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void execute("create")}>Create draft</button>}
          {selected?.status === "DRAFT" && !reviewing && <><button type="button" className="btn btn-primary" disabled={busy || !dirty} onClick={() => void execute("save")}>Save revision</button><button type="button" className="btn" disabled={busy || dirty} onClick={() => void execute("request-review")}>Request review</button></>}
          {reviewing && selected?.status === "IN_REVIEW" && <><button type="button" className="btn btn-primary" disabled={busy} onClick={() => void execute("approve")}>Validate and approve</button><button type="button" className="btn btn-danger" disabled={busy} onClick={() => void execute("reject")}>Return to draft</button></>}
          {!reviewing && selected?.status === "APPROVED" && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void execute("publish")}>Publish reviewed version</button>}
          {selected && !reviewing && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void loadVersions()}>Published versions</button>}
          {busy && <Spinner />}
        </div>
        {versions && <section className="card" aria-labelledby="versions-title"><div className="card-head"><h3 id="versions-title">Published versions</h3><span className="muted">New attempts use version {versions.selected_version}</span></div>
          {versions.versions.length ? <ul className="list">{versions.versions.map((item) => <li key={item.version} className="row"><span className={s.grow}><strong>Version {item.version}</strong><small>{item.evaluator_version}, evidence {item.fingerprint.slice(0, 12)}, {formatDate(item.created_at)}</small></span><button type="button" className="btn btn-sm" disabled={busy || item.version === versions.selected_version} onClick={() => void selectVersion(item.version)}>{item.version === versions.selected_version ? "Active" : "Use this version"}</button></li>)}</ul> : <p className="card-pad muted">Nothing published yet.</p>}</section>}
      </section>
    </div>}
    {dialog}
  </main>;
}
