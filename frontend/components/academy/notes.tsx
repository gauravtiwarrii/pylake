"use client";

import { useState } from "react";
import { Notice } from "@/components/ui/feedback";
import { toast } from "@/components/ui/toast";
import { useAction } from "./use-learning";
import s from "./academy.module.css";

export function NotesCard({ lesson, saved, base, reload }: { lesson: string; saved?: { text: string; bookmarked: boolean }; base: string; reload: () => Promise<void> }) {
  const [text, setText] = useState(saved?.text ?? "");
  const [bookmarked, setBookmarked] = useState(saved?.bookmarked ?? false);
  const { run, pending, error } = useAction(reload);
  const changed = text !== (saved?.text ?? "") || bookmarked !== (saved?.bookmarked ?? false);
  return <section className={`card ${s.tool}`} aria-labelledby="notes"><h2 id="notes">Notes</h2>
    <textarea className="input" aria-label="Private lesson notes" placeholder="Only you can see these" maxLength={3000} rows={4} value={text} onChange={(event) => setText(event.target.value)} />
    <label className="check"><input type="checkbox" checked={bookmarked} onChange={(event) => setBookmarked(event.target.checked)} />Bookmark lesson</label>
    {error && <Notice tone="danger">{error}</Notice>}
    <button type="button" className="btn btn-sm" disabled={pending || !changed} onClick={async () => { if (await run(`${base}/lessons/${lesson}/note`, { method: "PUT", data: { text, bookmarked } })) toast("Notes saved"); }}>Save notes</button>
  </section>;
}
