"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Copy, Download } from "lucide-react";
import { Badge, Notice, Spinner } from "@/components/ui/feedback";
import { copyText } from "@/components/ui/toast";
import { downloadFile } from "@/lib/api";
import { formatDate, plural } from "@/lib/format";
import { courses, intro, root, type Course, type Progress } from "./types";
import { useAction } from "./use-learning";
import s from "./academy.module.css";

type Shared = { course: Course; progress?: Progress; base: string; reload: () => Promise<void> };

function Certificate({ course, credential, reload }: { course: Course; credential: NonNullable<Progress["credential"]>; reload: () => Promise<void> }) {
  const [downloading, setDownloading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [wanted, setWanted] = useState<boolean>();
  const { run, pending, error } = useAction(reload);
  const address = "/verify/certificate/" + credential.id;
  return <section className={`card ${s.certificate}`} aria-labelledby="certificate">
    <header><h2 id="certificate">Your course certificate</h2>{credential.revoked ? <Badge tone="danger">Revoked</Badge> : <Badge tone={credential.public ? "success" : "neutral"}>{credential.public ? "Public" : "Private"}</Badge>}</header>
    <p className={s.awarded}>{course.title}</p>
    <p className="muted">Credential <code>{credential.id}</code></p>
    {!credential.revoked && <div className="toolbar"><button type="button" className="btn btn-primary" disabled={downloading} onClick={async () => {
      setDownloading(true); setFailed(false);
      try { await downloadFile(`${root}/certificates/${credential.id}/pdf`, `pylake-${credential.id}.pdf`); } catch { setFailed(true); } finally { setDownloading(false); }
    }}>{downloading ? <Spinner /> : <Download size={14} aria-hidden />}Download certificate PDF</button>
      {credential.public && <button type="button" className="btn" onClick={() => void copyText(window.location.origin + address, "Verification link copied")}><Copy size={14} aria-hidden />Copy verification link</button>}</div>}
    {failed && <Notice tone="danger">Could not download your certificate. Sign in again if your session expired and retry.</Notice>}
    <label className="check"><input type="checkbox" disabled={pending} checked={wanted ?? credential.public} onChange={async (event) => { const next = event.target.checked; setWanted(next); await run(`${root}/certificates/${credential.id}`, { method: "PATCH", data: { public: next } }); setWanted(undefined); }} />Allow public verification of my name, course and issue date</label>
    {error && <Notice tone="danger">{error}</Notice>}
    {credential.public && <p><Link className="link" href={address}>Public verification page</Link></p>}
    {course.slug === intro && <p><Link className="link" href={courses + "reconciling-order-counts"}>Next course: Reconciling Order Counts</Link></p>}
  </section>;
}

export function Assessment({ course, progress, base, reload }: Shared) {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [key, setKey] = useState("");
  const [again, setAgain] = useState(false);
  const { run, pending, error } = useAction(reload);
  const left = progress ? course.lessons.filter((lesson) => !progress.lessons[lesson.slug]) : [];
  const locked = !progress?.lab_passed || left.length > 0;
  const unanswered = course.assessment.length - Object.keys(answers).length;
  const latest = progress?.attempts[0];
  const asked = (ids: string[]) => ids.map((id) => course.assessment.find((item) => item.id === id)?.question ?? id);
  return <article className={s.article}>
    <header><p className="muted">Final assessment</p><h1>Demonstrate your understanding</h1><p className={s.lead}>{plural(course.assessment.length, "question")}. Score at least {course.passing_percent}% to earn the certificate.</p></header>
    {progress?.credential && <Certificate course={course} credential={progress.credential} reload={reload} />}
    {progress && locked && !progress.credential && <Notice tone="info"><strong>Finish the course first.</strong> {left.length > 0 && <>{plural(left.length, "lesson")} left, starting with <Link className="link" href={`${courses}${course.slug}/lessons/${left[0].slug}`}>{left[0].title}</Link>. </>}{!progress.lab_passed && <>The <Link className="link" href={courses + course.slug + "/lab"}>lab output</Link> still needs to be verified.</>}</Notice>}
    {progress && !locked && course.assessment.length > 0 && <>
      {latest && <section aria-labelledby="latest"><h2 id="latest">Latest result</h2><p className={s.score}><strong>{latest.score}%</strong><span>{latest.score >= course.passing_percent ? "Passed" : `Below the ${course.passing_percent}% needed`}, {formatDate(latest.date)}</span></p>
        {latest.missed.length > 0 && <><p>Review these before another attempt:</p><ul>{asked(latest.missed).map((question) => <li key={question}>{question}</li>)}</ul></>}</section>}
      {progress.credential && !again ? <p><button type="button" className="btn" onClick={() => setAgain(true)}>Take the assessment again</button></p> : <section aria-labelledby="questions"><h2 id="questions">{latest ? "Try again" : "Questions"}</h2><ol className={s.questions}>{course.assessment.map((item, number) => <li key={item.id}><fieldset className={s.options}><legend>{number + 1}. {item.question}</legend>
        {item.choices.map((choice, index) => <label key={choice}><input type="radio" name={item.id} checked={answers[item.id] === index} onChange={() => { setAnswers({ ...answers, [item.id]: index }); setKey(""); }} /><span>{choice}</span></label>)}</fieldset></li>)}</ol>
        {error && <Notice tone="danger">{error}</Notice>}
        <div className="toolbar"><button type="button" className="btn btn-primary btn-lg" disabled={pending || unanswered > 0} onClick={async () => {
          // The same key makes a retry after a dropped connection count once.
          const submission = key || crypto.randomUUID();
          setKey(submission);
          if (await run(base + "/assessment", { data: { answers, submission_key: submission } })) { setAnswers({}); setKey(""); setAgain(false); window.scrollTo({ top: 0 }); }
        }}>{pending && <Spinner />}Submit assessment</button><span className="muted" role="status">{unanswered > 0 ? `${plural(unanswered, "question")} to answer` : "All questions answered"}</span></div></section>}</>}
    {progress && progress.attempts.length > 1 && <section aria-labelledby="history"><h2 id="history">Assessment history</h2><ul className="card list">{progress.attempts.map((attempt, index) => <li key={index} className="row"><strong>{attempt.score}%</strong><span className={s.grow}><small>{formatDate(attempt.date)}, {attempt.missed.length ? plural(attempt.missed.length, "answer") + " to review" : "all answers correct"}</small></span></li>)}</ul></section>}
    {progress && locked && <section aria-labelledby="preview"><h2 id="preview">What it covers</h2><ol>{course.assessment.map((item) => <li key={item.id}>{item.question}</li>)}</ol><p><Link className="btn" href={left.length ? `${courses}${course.slug}/lessons/${left[0].slug}` : courses + course.slug + "/lab"}>{left.length ? "Continue lessons" : "Go to the lab"}<ArrowRight size={14} aria-hidden /></Link></p></section>}
  </article>;
}
