"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { StudioDialog } from "@/components/studio-dialog";
import { Notice } from "@/components/ui/feedback";
import type { SavedQuery } from "./types";

export function SaveQueryDialog({ base, sql, query, close, saved }: { base: string; sql: string; query: SavedQuery | null; close: () => void; saved: (query: SavedQuery) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(form: FormData) {
    setBusy(true);
    setError("");
    const body = JSON.stringify({ name: String(form.get("name")).trim(), description: String(form.get("description")).trim() || null, sql_text: sql });
    const result = await api<SavedQuery>(query ? `${base}/saved/${query.id}` : `${base}/saved`, { method: query ? "PATCH" : "POST", body });
    setBusy(false);
    if (result.data) saved(result.data); else setError(result.error ?? "The query was not saved.");
  }
  return <StudioDialog titleId="save-query" onClose={close} busy={busy} width={460}><form onSubmit={(event) => { event.preventDefault(); void save(new FormData(event.currentTarget)); }}>
    <div className="dialog-head"><h2 id="save-query">{query ? "Rename saved query" : "Save query"}</h2></div>
    <div className="dialog-body">
      <label className="field"><span>Name</span><input className="input" name="name" autoFocus required pattern=".*\S.*" maxLength={200} defaultValue={query?.name ?? ""} /></label>
      <label className="field"><span>Description</span><textarea className="input" name="description" rows={3} maxLength={1000} defaultValue={query?.description ?? ""} /><span className="field-hint">Optional. Saved queries are visible only to you.</span></label>
      {error && <Notice tone="danger">{error}</Notice>}
    </div>
    <div className="dialog-foot"><button type="button" className="btn" disabled={busy} onClick={close}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save query"}</button></div>
  </form></StudioDialog>;
}
