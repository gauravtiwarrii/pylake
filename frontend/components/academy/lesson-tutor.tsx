"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { root } from "./types";

type Reply = { source: "ai" | "course_guide"; explanation: string; question: string };
const modes = {
  beginner: "Explain for a beginner",
  sql: "Explain the example SQL",
  hint: "Give me a hint",
  interview: "Practice an interview question",
  debug: "Help diagnose my lab run",
};

export function LessonTutor({ course, lesson }: { course: string; lesson: string }) {
  const [mode, setMode] = useState("beginner");
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<Reply>();
  const [error, setError] = useState("");
  async function ask() {
    setBusy(true);
    setReply(undefined);
    setError("");
    try {
      const result = await api<Reply>(root + "/courses/" + course + "/lessons/" + lesson + "/tutor", {
        method: "POST", body: JSON.stringify({ mode }),
      });
      setReply(result.data);
      setError(result.error ?? "");
    } finally { setBusy(false); }
  }
  return <details>
    <summary>Academy tutor</summary>
    <p>The tutor uses this lesson, the synthetic orders and your lab status. A course guide is available before workspace setup or when the AI provider is unavailable.</p>
    <div className="learn-actions">
      <label>Coaching topic <select disabled={busy} value={mode} onChange={e => { setMode(e.target.value); setReply(undefined); }}>
        {Object.entries(modes).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
      </select></label>
      <button disabled={busy} onClick={ask}>{busy ? "Preparing guidance…" : "Ask tutor"}</button>
    </div>
    <div aria-live="polite">{reply && <>
      <span className="learn-kicker">{reply.source === "ai" ? "AI tutor" : "Course guide"}</span>
      <p>{reply.explanation}</p><p><strong>Try this</strong> · {reply.question}</p>
    </>}</div>
    {error && <p role="alert">{error}</p>}
  </details>;
}
