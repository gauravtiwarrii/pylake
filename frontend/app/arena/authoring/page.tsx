"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import styles from "./authoring.module.css";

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
    if (own.error || queue.error) { setError(own.error ?? queue.error ?? "Could not load authoring."); return; }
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

  const showDraft = (draft: Draft, isReview = false) => {
    if (dirty && !window.confirm("Discard unsaved mission changes?")) return;
    setSelected(draft); setReviewing(isReview);
    setSource(JSON.stringify(draft.definition, null, 2));
    setVersions(null); setError(""); setNotice("");
  };

  const useTemplate = () => {
    if (dirty && !window.confirm("Discard unsaved mission changes?")) return;
    setSelected(null); setReviewing(false); setVersions(null);
    setSource(JSON.stringify(template, null, 2)); setError(""); setNotice("");
  };

  const parse = () => {
    try {
      const value: unknown = JSON.parse(source);
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Definition must be a JSON object.");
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
    setNotice(action === "publish" ? `Version ${"version" in (response.data ?? {}) ? (response.data as { version: number }).version : ""} published.` : `Mission ${action.replace("-", " ")} completed.`);
    await refresh();
  };

  const loadVersions = async () => {
    if (!selected) return;
    const response = await api<VersionHistory>(`/api/v1/arena/authoring/versions/${encodeURIComponent(selected.slug)}`);
    if (response.data) { setVersions(response.data); setError(""); }
    else setError(response.error ?? "Could not load published versions.");
  };

  const selectVersion = async (version: number) => {
    if (!versions || busy || !window.confirm(`Select version ${version} for new attempts? Existing attempts keep their original version.`)) return;
    setBusy(true); setError("");
    const response = await api<{ selected_version: number }>(`/api/v1/arena/authoring/versions/${encodeURIComponent(versions.slug)}/select`, {
      method: "POST", body: JSON.stringify({ version, expected_version: versions.selected_version }),
    });
    setBusy(false);
    if (response.error) { await loadVersions(); setError(response.error); return; }
    setNotice(`Version ${version} selected for new attempts.`);
    await loadVersions();
  };

  return <main className={styles.page}>
    <header><Link href="/arena">← Engineering Arena</Link><h1>Mission authoring</h1><p>Draft, review and publish versioned SQL missions. Definitions and protected cases are visible only to authorized authors.</p></header>
    {!loaded ? <p role="status">Loading authoring access…</p> : denied ? <p role="alert">You do not have Arena author access.</p> : <div className={styles.layout}>
      <aside className={styles.sidebar}>
        <button onClick={useTemplate} disabled={busy}>New mission draft</button>
        <h2>Your missions</h2>
        {drafts.length ? drafts.map(draft => <button key={draft.id} onClick={() => showDraft(draft)} className={selected?.id === draft.id ? styles.active : ""}><strong>{draft.slug}</strong><span>{draft.status} · revision {draft.revision}</span></button>) : <p>No drafts yet.</p>}
        <h2>Awaiting your review</h2>
        {reviews.length ? reviews.map(draft => <button key={draft.id} onClick={() => showDraft(draft, true)}><strong>{draft.slug}</strong><span>By {draft.author_clerk_id} · revision {draft.revision}</span></button>) : <p>No reviews pending.</p>}
      </aside>
      <section className={styles.editor}>
        <div className={styles.heading}><div><h2>{selected?.slug ?? "New mission"}</h2><p>{selected ? `${reviewing ? "Independent review" : selected.status} · revision ${selected.revision}` : "Complete the definition JSON to create a draft."}</p></div>{dirty && <span>Unsaved changes</span>}</div>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {notice && <p role="status" className={styles.notice}>{notice}</p>}
        <label htmlFor="mission-definition">Mission definition JSON</label>
        <textarea id="mission-definition" spellCheck={false} value={source} readOnly={reviewing || (selected !== null && selected.status !== "DRAFT")} onChange={event => setSource(event.target.value)} />
        <div className={styles.actions}>
          {!selected && <button disabled={busy} onClick={() => void execute("create")}>Create draft</button>}
          {selected?.status === "DRAFT" && !reviewing && <><button disabled={busy || !dirty} onClick={() => void execute("save")}>Save revision</button><button disabled={busy || Boolean(dirty)} onClick={() => void execute("request-review")}>Request review</button></>}
          {reviewing && selected?.status === "IN_REVIEW" && <><button disabled={busy} onClick={() => void execute("approve")}>Approve after validation</button><button disabled={busy} onClick={() => void execute("reject")}>Reject to draft</button></>}
          {!reviewing && selected?.status === "APPROVED" && <button disabled={busy} onClick={() => void execute("publish")}>Publish reviewed version</button>}
          {selected && !reviewing && <button disabled={busy} onClick={() => void loadVersions()}>Published versions</button>}
        </div>
        {versions && <section className={styles.versions}><h3>Published versions · active v{versions.selected_version}</h3><p>Select an earlier version to change new attempts. Historical attempts and evidence retain their versions.</p>{versions.versions.map(item => <div key={item.version}><span>v{item.version} · {item.evaluator_version} · {item.fingerprint.slice(0, 12)}</span><button disabled={busy || item.version === versions.selected_version} onClick={() => void selectVersion(item.version)}>{item.version === versions.selected_version ? "Active" : "Select"}</button></div>)}</section>}
      </section>
    </div>}
  </main>;
}
