"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, CircleAlert, Play } from "lucide-react";
import { CodeBlock } from "@/components/ui/code";
import { Notice, Spinner } from "@/components/ui/feedback";
import { formatDate } from "@/lib/format";
import { CompletenessDiagram, FieldGuide } from "./field-guide";
import { Rows } from "./parts";
import { ReceivingWorkspace } from "./receiving";
import { courses, type Course, type Lesson, type Progress, type Result } from "./types";
import { useAction } from "./use-learning";
import s from "./academy.module.css";

type Shared = { course: Course; progress?: Progress; base: string; reload: () => Promise<void> };

function Example({ lesson, course, progress, base, reload }: Shared & { lesson: Lesson }) {
  const [result, setResult] = useState<Result>();
  const { run, pending, error } = useAction(reload);
  return <section aria-labelledby="example"><h2 id="example">Work through the example</h2>
    <ol>{lesson.walkthrough.map((step) => <li key={step}>{step}</li>)}</ol>
    <div className={s.example}>
      <h3>Source rows</h3><Rows data={course.dataset} caption="Rows in the orders table" />
      <CodeBlock code={lesson.example_sql} title="Query" actions={progress && <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={async () => { const next = await run<Result>(base + "/sql", { data: { sql: lesson.example_sql }, refresh: false }); if (next) setResult(next); }}>{pending ? <Spinner size={12} /> : <Play size={12} aria-hidden />}Run example</button>} />
      <div aria-live="polite">{error ? <Notice tone="danger">{error}</Notice> : result ? <><h3>Result</h3><Rows data={result} caption="Query result" /></> : <p><span className="muted">Expected result:</span> {lesson.expected}</p>}</div>
    </div>
  </section>;
}

function KnowledgeCheck({ lesson, course, progress, base, reload, next }: Shared & { lesson: Lesson; progress: Progress; next: { href: string; label: string } }) {
  const [answer, setAnswer] = useState<number>();
  const [passed, setPassed] = useState<boolean>();
  const { run, pending, error } = useAction(reload);
  const completed = progress.lessons[lesson.slug];
  const blocker = lesson.prerequisite && !progress.lessons[lesson.prerequisite] ? course.lessons.find((item) => item.slug === lesson.prerequisite) : undefined;
  return <section className={`card ${s.check}`} aria-labelledby="check"><h2 id="check">Knowledge check</h2>
    <fieldset className={s.options}><legend>{lesson.check.question}</legend>{lesson.check.choices.map((choice, index) => <label key={choice}><input type="radio" name="check" checked={answer === index} onChange={() => { setAnswer(index); setPassed(undefined); }} /><span>{choice}</span></label>)}</fieldset>
    {blocker && <p>Complete <Link className="link" href={`${courses}${course.slug}/lessons/${blocker.slug}`}>{blocker.title}</Link> first. Lessons are recorded in order.</p>}
    <div className="toolbar"><button type="button" className={completed ? "btn" : "btn btn-primary"} disabled={pending || answer === undefined || !!blocker} onClick={async () => { const result = await run<{ passed: boolean }>(`${base}/lessons/${lesson.slug}/check`, { data: { answer } }); if (result) setPassed(result.passed); }}>Check answer</button>
      {completed && <Link className="btn btn-primary" href={next.href}>Continue<ArrowRight size={14} aria-hidden /></Link>}</div>
    <p role="status" className={s.verdict} data-passed={passed}>{passed === undefined ? completed && <span className="muted">You completed this lesson on {formatDate(completed)}.</span> : passed ? <><Check size={15} aria-hidden />Correct. Lesson complete.</> : <><CircleAlert size={15} aria-hidden />Not quite. Review the example and try again.</>}</p>
    {error && <Notice tone="danger">{error}</Notice>}
  </section>;
}

export function LessonBody({ lesson, ...shared }: Shared & { lesson: Lesson }) {
  const { course, progress } = shared;
  const base = courses + course.slug, index = course.lessons.indexOf(lesson);
  const previous = course.lessons[index - 1], following = course.lessons[index + 1];
  const next = following ? { href: `${base}/lessons/${following.slug}`, label: following.title } : { href: base + "/lab", label: "SQL and pipeline lab" };
  return <article className={s.article}>
    <header><p className="muted">{lesson.module}, {lesson.minutes} min</p><h1>{lesson.title}</h1><p className={s.lead}>{lesson.objective}</p></header>
    <p>{lesson.intro}</p>
    <p>{lesson.body}</p>
    {course.lab.requires_upload && <ReceivingWorkspace {...shared} />}
    {lesson.sections?.map(([heading, body]) => <section key={heading}><h2>{heading}</h2><p>{body}</p></section>)}
    <FieldGuide course={course.slug} lesson={lesson.slug} />
    {lesson.diagram === "delivery-completeness" && <CompletenessDiagram />}
    <Example lesson={lesson} {...shared} />
    <section><h2>Practice</h2><p>{lesson.exercise}</p>
      {lesson.interview && <details><summary>Interview question</summary><p>{lesson.interview}</p></details>}</section>
    <section><h2>In production</h2><p>{lesson.production}</p><Notice tone="warning"><strong>Common pitfall.</strong> {lesson.pitfall}</Notice></section>
    <section><h2>Takeaway</h2><p className={s.lead}>{lesson.summary}</p><p><Link className="link" href={lesson.reference}>Read the platform guide</Link></p></section>
    {progress && <KnowledgeCheck lesson={lesson} {...shared} progress={progress} next={next} />}
    <nav className={s.turn} aria-label="Lesson navigation">
      {previous ? <Link href={`${base}/lessons/${previous.slug}`}><small><ArrowLeft size={13} aria-hidden />Previous</small><strong>{previous.title}</strong></Link> : <span />}
      <Link href={next.href}><small>Next<ArrowRight size={13} aria-hidden /></small><strong>{next.label}</strong></Link>
    </nav>
  </article>;
}
