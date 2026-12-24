"use client";

import { useDeferredValue, useState } from "react";
import Link from "next/link";
import { ArrowRight, Award, Bookmark, NotebookPen, Search, SearchX } from "lucide-react";
import { EmptyState, ErrorState, Notice, SkeletonRows } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { plural } from "@/lib/format";
import { CourseProgress, Rows, SignIn } from "./parts";
import { courses, intro, type Catalog, type Progress, type Summary } from "./types";
import { nextStop, useCatalog, useCourse, useProgress } from "./use-learning";
import s from "./academy.module.css";

type Path = Catalog["paths"][number];

function CourseRow({ course, progress, order }: { course: Summary; progress?: Progress; order?: number }) {
  return <li><Link href={courses + course.slug} className={s.course}>
    {order !== undefined && <span className={s.order} aria-hidden>{order}</span>}
    <span className={s.courseText}><strong>{course.title}</strong><span>{course.summary}</span>
      <span className={s.meta}><span>{course.level}</span><span>{plural(course.lesson_count, "lesson")}</span><span>{course.minutes} min</span><span>{course.skills.join(", ")}</span></span></span>
    {progress ? <CourseProgress progress={progress} total={course.lesson_count} title={course.title} /> : <ArrowRight size={16} aria-hidden className={s.go} />}
  </Link></li>;
}

function PathSection({ path, catalog, progress, linked }: { path: Path; catalog: Catalog; progress?: Progress[]; linked?: boolean }) {
  const list = path.courses.flatMap((slug) => catalog.courses.find((course) => course.slug === slug) ?? []);
  return <section className={s.path} aria-labelledby={"path-" + path.slug}>
    <div><h2 id={"path-" + path.slug}>{linked ? <Link href={"/academy/paths/" + path.slug}>{path.title}</Link> : path.title}</h2><p>{path.summary}</p>
      <p className="muted">{plural(list.length, "course")}, {list.reduce((sum, course) => sum + course.minutes, 0)} min</p></div>
    <ol className="card">{list.map((course, index) => <CourseRow key={course.slug} course={course} progress={progress?.find((item) => item.course === course.slug)} order={list.length > 1 ? index + 1 : undefined} />)}</ol>
  </section>;
}

function Resume({ catalog, progress }: { catalog: Catalog; progress: Progress[] }) {
  return <ul className={`card ${s.resume}`}>{progress.map((item) => {
    const course = catalog.courses.find((entry) => entry.slug === item.course);
    if (!course) return null;
    const next = nextStop(course, item);
    return <li key={item.course}><Link href={next.href}>
      <span><strong>{course.title}</strong><span>{next.kind === "certificate" ? "Course complete" : "Next: " + next.label}</span></span>
      <CourseProgress progress={item} total={course.lesson_count} title={course.title} />
      <em>{next.kind === "certificate" ? "View certificate" : "Resume course"}<ArrowRight size={14} aria-hidden /></em></Link></li>;
  })}</ul>;
}

function Hero() {
  const { course } = useCourse(intro);
  return <section className={s.hero}>
    <div><h1>Follow an order from source to lakehouse.</h1>
      <p>Short lessons, SQL you run yourself and a lab that publishes a real table. Finish a course to earn a certificate anyone can verify.</p>
      <div className="toolbar"><Link className="btn btn-primary btn-lg" href={courses + intro}>Start learning</Link><Link className="btn btn-lg" href="/academy/paths">Learning paths</Link></div></div>
    <figure className="card"><figcaption><strong>Five deliveries arrived.</strong> What did each region really sell?</figcaption>
      {course ? <Rows data={course.dataset} caption="The orders you work with" notes={{ 1: "Sent twice", 4: "No quantity" }} /> : <div className={s.rowsLoading}><SkeletonRows rows={5} label="Loading the orders" /></div>}
      <p className="muted">Every lesson works with these rows, so each result can be checked by hand.</p></figure>
  </section>;
}

function MyLearning({ catalog, learner }: { catalog: Catalog; learner: ReturnType<typeof useProgress> }) {
  if (!learner.ready) return <SkeletonRows rows={3} label="Loading your learning progress" />;
  if (!learner.signedIn) return <div className="card"><EmptyState title="Sign in to see your lessons" action={<SignIn />}>Your progress, lab runs, notes and certificates are kept with your account.</EmptyState></div>;
  if (!learner.list) return <ErrorState title="Your progress did not load" message={learner.error} onRetry={() => void learner.reload()} />;
  if (!learner.list.length) return <div className="card"><EmptyState title="You have not joined a course yet" action={<Link className="btn btn-primary" href="/academy/courses">Explore courses</Link>}>Your first enrollment will appear here.</EmptyState></div>;
  const titled = learner.list.flatMap((item) => { const course = catalog.courses.find((entry) => entry.slug === item.course); return course ? [{ item, course }] : []; });
  const saved = titled.flatMap(({ item, course }) => course.lesson_index.flatMap((lesson) => { const note = item.notes[lesson.slug]; return note && (note.bookmarked || note.text) ? [{ course, lesson, note }] : []; }));
  const certificates = titled.filter(({ item }) => item.credential);
  return <>
    <Resume catalog={catalog} progress={learner.list} />
    <div className={s.columns}>
      <section aria-labelledby="saved"><h2 id="saved" className="section-title">Notes and bookmarks</h2>
        {saved.length ? <ul className="card list">{saved.map(({ course, lesson, note }) => <li key={course.slug + lesson.slug}><Link className="row" href={`${courses}${course.slug}/lessons/${lesson.slug}`}>
          {note.bookmarked ? <Bookmark size={15} aria-label="Bookmarked" /> : <NotebookPen size={15} aria-hidden />}<span className={s.grow}><strong>{lesson.title}</strong><small>{note.text || course.title}</small></span></Link></li>)}</ul>
          : <p className="muted">Bookmark a lesson or write a note while you read, and it appears here.</p>}</section>
      <section aria-labelledby="earned"><h2 id="earned" className="section-title">Certificates</h2>
        {certificates.length ? <ul className="card list">{certificates.map(({ item, course }) => <li key={course.slug}><Link className="row" href={courses + course.slug + "/assessment"}>
          <Award size={15} aria-hidden /><span className={s.grow}><strong>{course.title}</strong><small>{item.credential!.revoked ? "Revoked" : item.credential!.public ? "Anyone with the link can verify it" : "Private"}</small></span></Link></li>)}</ul>
          : <p className="muted">Pass a course assessment with 80% or more to earn one.</p>}</section>
    </div></>;
}

function Courses({ catalog, progress }: { catalog: Catalog; progress?: Progress[] }) {
  const [filter, setFilter] = useState("");
  const query = useDeferredValue(filter.trim().toLowerCase());
  const list = catalog.courses.filter((course) => `${course.title} ${course.summary} ${course.skills.join(" ")}`.toLowerCase().includes(query));
  const lessons = query ? catalog.courses.flatMap((course) => course.lesson_index.filter((lesson) => `${lesson.title} ${lesson.module}`.toLowerCase().includes(query)).map((lesson) => ({ ...lesson, course }))) : [];
  return <>
    <div className={`search ${s.finder}`}><Search size={15} aria-hidden /><input className="input" type="search" aria-label="Search courses and lessons" placeholder="Search courses and lessons" value={filter} onChange={(event) => setFilter(event.target.value)} /></div>
    {list.length > 0 && <ul className={`card ${s.courseList}`} aria-label="Courses">{list.map((course) => <CourseRow key={course.slug} course={course} progress={progress?.find((item) => item.course === course.slug)} />)}</ul>}
    {lessons.length > 0 && <section className="section" aria-label="Matching lessons"><h2 className="section-title">Matching lessons</h2>
      <ul className={`card list ${s.after}`}>{lessons.map((lesson) => <li key={lesson.course.slug + lesson.slug}><Link className="row" href={`${courses}${lesson.course.slug}/lessons/${lesson.slug}`}><span className={s.grow}><strong>{lesson.title}</strong><small>{lesson.course.title}, {lesson.module}</small></span><ArrowRight size={14} aria-hidden /></Link></li>)}</ul></section>}
    {!list.length && !lessons.length && <div className="card"><EmptyState icon={SearchX} title="No courses or lessons match" action={<button type="button" className="btn" onClick={() => setFilter("")}>Clear search</button>}>Try a topic such as schema, SQL or completeness.</EmptyState></div>}
  </>;
}

export function Discovery({ area, pathSlug }: { area: string; pathSlug?: string }) {
  const { catalog, error, retry } = useCatalog();
  const learner = useProgress();
  const path = catalog?.paths.find((item) => item.slug === pathSlug);
  if (error) return <main className="page"><ErrorState title="The Academy did not load" message={error} onRetry={retry} /></main>;

  if (area === "home") {
    const joined = learner.list?.length ? learner.list : undefined, open = joined?.filter((item) => !item.credential) ?? [];
    return <main className="page">
      {!joined || !catalog ? <Hero /> : open.length ? <><PageHeader title="Continue learning" /><Resume catalog={catalog} progress={open} /></> : <PageHeader title="Choose your next course" />}
      <div className={s.paths}>{catalog ? catalog.paths.map((item) => <PathSection key={item.slug} path={item} catalog={catalog} progress={learner.list} linked />) : <SkeletonRows rows={4} label="Loading curriculum" />}</div>
    </main>;
  }
  const loading = <SkeletonRows rows={5} label="Loading curriculum" />;
  if (area === "dashboard") return <main className="page"><PageHeader title="My learning" />{catalog ? <MyLearning catalog={catalog} learner={learner} /> : loading}</main>;
  if (area === "courses") return <main className="page"><PageHeader title="Courses" description="Each course ends with a lab in your own workspace and a short assessment." />{catalog ? <Courses catalog={catalog} progress={learner.list} /> : loading}</main>;
  if (pathSlug && catalog && !path) return <main className="page"><div className="card"><EmptyState title="Learning path unavailable" action={<Link className="btn" href="/academy/paths">Browse paths</Link>}>It may have been renamed or removed.</EmptyState></div></main>;
  return <main className="page">
    <PageHeader title="Learning paths" description="Courses in the order they build on each other." />
    {learner.error && <Notice tone="warning">Your progress did not load, so courses appear without it.</Notice>}
    <div className={s.paths}>{catalog ? (path ? [path] : catalog.paths).map((item) => <PathSection key={item.slug} path={item} catalog={catalog} progress={learner.list} linked={!path} />) : loading}</div>
    {path && <p className={s.back}><Link className="link" href="/academy/paths">All learning paths</Link></p>}
  </main>;
}
