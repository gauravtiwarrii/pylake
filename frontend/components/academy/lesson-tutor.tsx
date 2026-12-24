"use client";

import { useState } from "react";
import { BookOpen, Sparkles } from "lucide-react";
import { Badge, Notice, Spinner } from "@/components/ui/feedback";
import { api } from "@/lib/api";
import { root } from "./types";
import s from "./academy.module.css";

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
      const result = await api<Reply>(`${root}/courses/${course}/lessons/${lesson}/tutor`, { method: "POST", body: JSON.stringify({ mode }) });
      setReply(result.data);
      setError(result.error ?? "");
    } finally { setBusy(false); }
  }
  return <section className={`card ${s.tool}`} aria-labelledby="tutor">
    <h2 id="tutor"><Sparkles size={14} aria-hidden />Academy tutor</h2>
    <p>Uses this lesson, the practice orders and your lab status. It does not solve the exercise for you.</p>
    <select className="input" aria-label="Coaching topic" disabled={busy} value={mode} onChange={(event) => { setMode(event.target.value); setReply(undefined); }}>{Object.entries(modes).map(([key, title]) => <option key={key} value={key}>{title}</option>)}</select>
    <button type="button" className="btn btn-ai btn-sm" disabled={busy} onClick={() => void ask()}>{busy && <Spinner size={13} />}{busy ? "Preparing guidance" : "Ask tutor"}</button>
    <div aria-live="polite">{reply && <div className={s.reply}>
      <Badge tone={reply.source === "ai" ? "ai" : "neutral"} icon={reply.source === "ai" ? Sparkles : BookOpen}>{reply.source === "ai" ? "AI tutor" : "Course guide"}</Badge>
      <p>{reply.explanation}</p><p><strong>Try this:</strong> {reply.question}</p></div>}</div>
    {error && <Notice tone="danger">{error}</Notice>}
  </section>;
}
