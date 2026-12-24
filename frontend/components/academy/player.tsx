"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, Maximize2, Minimize2 } from "lucide-react";
import { ErrorState, SkeletonRows } from "@/components/ui/feedback";
import { Assessment } from "./assessment";
import { Enroll } from "./course";
import { Lab } from "./lab";
import { LessonBody } from "./lesson";
import { LessonTutor } from "./lesson-tutor";
import { NotesCard } from "./notes";
import { CourseProgress, StepMark } from "./parts";
import { courses, root, type Course, type Progress } from "./types";
import { useCourse, useProgress } from "./use-learning";
import s from "./academy.module.css";

// Reading mode carries over from one lesson to the next, and ends with the visit.
let reading = false;

function Contents({ course, progress, section, current }: { course: Course; progress?: Progress; section: string; current?: string }) {
  const [open, setOpen] = useState(false);
  const base = courses + course.slug;
  const at = section === "lab" ? "Lab" : section === "assessment" ? "Assessment" : `Lesson ${course.lessons.findIndex((lesson) => lesson.slug === current) + 1} of ${course.lessons.length}`;
  return <aside className={s.contents} data-open={open || undefined}>
    <header><Link href={base}>{course.title}</Link>{progress && <CourseProgress progress={progress} total={course.lessons.length} title={course.title} />}</header>
    <button type="button" className={s.contentsToggle} aria-expanded={open} aria-controls="course-contents" onClick={() => setOpen(!open)}><span>{at}</span><span className="muted">Course contents</span><ChevronDown size={15} aria-hidden /></button>
    <nav id="course-contents" aria-label="Course contents">
      <ol>{course.lessons.map((lesson, index) => <li key={lesson.slug}>{course.lessons[index - 1]?.module !== lesson.module && <h2>{lesson.module}</h2>}
        <Link href={`${base}/lessons/${lesson.slug}`} aria-current={section === "lessons" && lesson.slug === current ? "page" : undefined}><StepMark done={!!progress?.lessons[lesson.slug]} number={index + 1} />{lesson.title}</Link></li>)}
        <li><h2>Put it to work</h2><Link href={base + "/lab"} aria-current={section === "lab" ? "page" : undefined}><StepMark done={!!progress?.lab_passed} number={course.lessons.length + 1} />SQL and pipeline lab</Link></li>
        <li><Link href={base + "/assessment"} aria-current={section === "assessment" ? "page" : undefined}><StepMark done={!!progress?.credential} number={course.lessons.length + 2} />Assessment and certificate</Link></li></ol>
    </nav>
  </aside>;
}

export function Player({ slug, section = "lessons", lessonSlug }: { slug: string; section?: string; lessonSlug?: string }) {
  const { course, error, retry } = useCourse(slug);
  const learner = useProgress();
  const [focus, setFocus] = useState(reading);
  const progress = learner.list?.find((item) => item.course === slug);
  const lesson = course && (lessonSlug ? course.lessons.find((item) => item.slug === lessonSlug) : course.lessons[0]);
  const { reload, signedIn } = learner;
  const activeRun = progress?.run_status === "QUEUED" || progress?.run_status === "RUNNING";
  useEffect(() => {
    if (!activeRun || !signedIn) return;
    const timer = window.setInterval(() => void reload(), 2500);
    return () => window.clearInterval(timer);
  }, [activeRun, signedIn, reload]);
  useEffect(() => {
    if (!focus) return;
    const leave = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector("dialog[open]")) { reading = false; setFocus(false); } };
    document.addEventListener("keydown", leave);
    return () => document.removeEventListener("keydown", leave);
  }, [focus]);
  const title = lesson && section === "lessons" ? lesson.title : section === "lab" ? course?.lab.title : course && `Assessment, ${course.title}`;
  useEffect(() => { if (title) document.title = `${title} | PyLake Academy`; }, [title]);

  if (error) return <main className="page"><ErrorState title="This course did not load" message={error} onRetry={retry} /></main>;
  if (!course || !learner.ready) return <main className="page"><SkeletonRows rows={8} label="Loading course" /></main>;
  const base = `${root}/courses/${slug}`;
  const shared = { course, progress, base, reload };
  // A different learner or a new enrollment starts with clean answers and drafts.
  const identity = `${lesson?.slug}-${!!progress}`;
  return <main className={s.player} data-focus={focus || undefined} data-section={section}>
    <Contents course={course} progress={progress} section={section} current={lesson?.slug} />
    <div className={s.reader}>
      <button type="button" className={`btn btn-ghost btn-sm ${s.focus}`} aria-pressed={focus} onClick={() => setFocus(reading = !focus)}>{focus ? <Minimize2 size={13} aria-hidden /> : <Maximize2 size={13} aria-hidden />}{focus ? "Leave reading mode" : "Reading mode"}</button>
      {learner.error && !progress && <ErrorState title="Your progress did not load" message={learner.error} onRetry={() => void reload()} />}
      {section === "lab" ? <Lab key={identity} {...shared} /> : section === "assessment" ? <Assessment key={identity} {...shared} />
        : lesson ? <LessonBody key={identity} lesson={lesson} {...shared} />
          : <ErrorState title="Lesson unavailable" message="This course has no lesson at this address. Choose one from the course contents." />}
    </div>
    <aside className={s.rail} aria-label="Study tools">
      {!progress ? <Enroll course={course} learner={learner} /> : section === "lessons" && lesson && <><LessonTutor course={slug} lesson={lesson.slug} /><NotesCard key={identity} lesson={lesson.slug} saved={progress.notes[lesson.slug]} base={base} reload={reload} /></>}
    </aside>
  </main>;
}
