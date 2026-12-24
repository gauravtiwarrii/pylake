"use client";

import Link from "next/link";
import { ArrowRight, ChevronRight, Clock3 } from "lucide-react";
import { ErrorState, Notice, SkeletonRows } from "@/components/ui/feedback";
import { formatDate, plural } from "@/lib/format";
import { CourseProgress, Rows, SignIn, StepMark } from "./parts";
import { courses, titleFromSlug, type Course, type Progress } from "./types";
import { nextStop, useAction, useCourse, useProgress } from "./use-learning";
import s from "./academy.module.css";

/** Joining is what saves progress, so the same card appears on the course page and beside every lesson. */
export function Enroll({ course, learner }: { course: Course; learner: ReturnType<typeof useProgress> }) {
  const { run, pending, error } = useAction(learner.reload);
  return <section className={`card ${s.enroll}`} aria-labelledby="enroll">
    <h2 id="enroll">Enroll to save your progress</h2>
    <p>You can read every lesson without an account. Enrolling lets you run the SQL, publish the lab and earn the certificate.</p>
    {course.prerequisite && <p>Finish <Link className="link" href={courses + course.prerequisite}>Introduction to Data Engineering</Link> first.</p>}
    {error && <Notice tone="danger">{error}</Notice>}
    {learner.signedIn ? <button type="button" className="btn btn-primary" disabled={pending} onClick={() => void run(`/api/v1/academy/courses/${course.slug}/enroll`)}>Enroll in course</button> : <SignIn />}
  </section>;
}

function Syllabus({ course, progress }: { course: Course; progress?: Progress }) {
  const base = courses + course.slug, next = nextStop(course, progress).href;
  const modules = [...new Set(course.lessons.map((lesson) => lesson.module))];
  const finals = [
    { href: base + "/lab", title: course.lab.title, detail: "SQL and pipeline lab", done: !!progress?.lab_passed },
    { href: base + "/assessment", title: "Assessment and certificate", detail: `${plural(course.assessment.length, "question")}, ${course.passing_percent}% to pass`, done: !!progress?.credential },
  ];
  return <div className={s.syllabus}>
    {modules.map((name) => <section key={name} aria-label={name}><h3>{name}</h3><ol className="card list">{course.lessons.map((lesson, index) => lesson.module === name && <li key={lesson.slug}>
      <Link href={`${base}/lessons/${lesson.slug}`} className={s.lesson} data-next={progress && next.endsWith("/" + lesson.slug) ? "" : undefined}>
        <StepMark done={!!progress?.lessons[lesson.slug]} number={index + 1} /><span className={s.grow}><strong>{lesson.title}</strong><small>{lesson.objective}</small></span><span className="muted">{lesson.minutes} min</span></Link></li>)}</ol></section>)}
    <section aria-label="Put it to work"><h3>Put it to work</h3><ol className="card list">{finals.map((item, index) => <li key={item.href}>
      <Link href={item.href} className={s.lesson} data-next={progress && next === item.href ? "" : undefined}><StepMark done={item.done} number={course.lessons.length + index + 1} /><span className={s.grow}><strong>{item.title}</strong><small>{item.detail}</small></span><ChevronRight size={15} aria-hidden /></Link></li>)}</ol></section>
  </div>;
}

export function CoursePage({ slug }: { slug: string }) {
  const { course, error, retry } = useCourse(slug);
  const learner = useProgress();
  const progress = learner.list?.find((item) => item.course === slug);
  if (error) return <main className="page"><ErrorState title="This course did not load" message={error} onRetry={retry} /></main>;
  const crumbs = (title: string) => <nav className={s.crumbs} aria-label="Breadcrumb"><Link href="/academy/courses">Courses</Link><ChevronRight size={13} aria-hidden /><span aria-current="page">{title}</span></nav>;
  if (!course) return <main className="page">{crumbs(titleFromSlug(slug))}<div className={s.detail}><div><header className={s.intro}><h1>{titleFromSlug(slug)}</h1></header><SkeletonRows rows={8} label="Loading course" /></div></div></main>;
  const next = nextStop(course, progress);
  const minutes = course.lessons.reduce((sum, lesson) => sum + lesson.minutes, 0);
  return <main className="page">
    {crumbs(course.title)}
    <div className={s.detail}>
      <div>
        <header className={s.intro}><h1>{course.title}</h1><p>{course.summary}</p>
          <div className="facts"><span>{course.level}</span><span>{plural(course.lessons.length, "lesson")}</span><span><Clock3 size={13} aria-hidden />{minutes} min</span><span>{course.skills.join(", ")}</span></div>
          <div className="toolbar"><Link className="btn btn-primary btn-lg" href={next.href}>{next.kind === "certificate" ? "View certificate" : progress ? "Resume learning" : "Preview first lesson"}<ArrowRight size={15} aria-hidden /></Link><Link className="btn btn-lg" href={courses + slug + "/lab"}>View lab</Link></div></header>
        <section className="section" aria-labelledby="syllabus"><h2 id="syllabus" className="section-title">Syllabus</h2><Syllabus course={course} progress={progress} /></section>
      </div>
      <aside className={s.side}>
        {progress ? <section className={`card ${s.enroll}`} aria-label="Your progress"><h2>{next.kind === "certificate" ? "Course complete" : "Next: " + next.label}</h2><CourseProgress progress={progress} total={course.lessons.length} title={course.title} /></section>
          : learner.ready && <Enroll course={course} learner={learner} />}
        <section className={`card ${s.enroll}`} aria-labelledby="build"><h2 id="build">What you publish</h2><p>{course.lab.brief}</p><Rows data={course.dataset} caption="Source rows for this course" /></section>
        <p className={s.credit}>Written by {course.author}. Version {course.version}, reviewed {formatDate(course.reviewed)}.</p>
      </aside>
    </div>
  </main>;
}
