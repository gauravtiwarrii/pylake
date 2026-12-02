"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, API_URL } from "@/lib/api";
import { useUser } from "@clerk/nextjs";
import { SignIn } from "./discovery";
import {
  Course,
  Lesson,
  Progress,
  Result,
  courses,
  intro,
  root,
} from "./types";

function Rows({ data }: { data: Result }) {
  return (
    <div className="learn-table">
      <table>
        <thead>
          <tr>
            {data.columns.map((c) => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, j) => (
                <td key={j}>{cell === null ? "NULL" : String(cell)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!data.rows.length && <p>Query returned zero rows.</p>}
    </div>
  );
}
type Act = (
  path: string,
  data?: unknown,
  method?: string,
) => Promise<Record<string, unknown> | undefined>;

function LessonBody({
  lesson,
  progress,
  act,
  next,
  pending,
  dataset,
}: {
  dataset: Result;
  lesson: Lesson;
  progress?: Progress;
  act: Act;
  next: string;
  pending: boolean;
}) {
  const saved = progress?.notes[lesson.slug];
  const [note, setNote] = useState(saved?.text ?? "");
  const [bookmark, setBookmark] = useState(saved?.bookmarked ?? false);
  const [answer, setAnswer] = useState<number>();
  const [feedback, setFeedback] = useState("");
  const [rows, setRows] = useState<Result>();
  return (
    <article className="learn-panel">
      <span className="learn-kicker">
        {lesson.module} · {lesson.minutes} min
      </span>
      <h1>{lesson.title}</h1>
      <strong>{lesson.objective}</strong>
      <p>{lesson.intro}</p>
      <p>{lesson.body}</p>
      <h3>Work through the example</h3>
      <p className="learn-meta">SQL · DuckDB · Academy orders dataset</p>
      <details>
        <summary>Sample input</summary>
        <Rows data={dataset} />
      </details>
      <ol style={{ listStyle: "decimal", paddingLeft: 22 }}>
        {lesson.walkthrough.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <pre>{lesson.example_sql}</pre>
      <p>Expected result · {lesson.expected}</p>
      {progress && (
        <button
          disabled={pending}
          onClick={async () => {
            const r = await act("/sql", { sql: lesson.example_sql });
            if (r) setRows(r as unknown as Result);
          }}
        >
          Run example
        </button>
      )}
      {rows && <Rows data={rows} />}
      <h3>In production</h3>
      <p>{lesson.production}</p>
      <h3>Practice</h3>
      <p>{lesson.exercise}</p>
      <details>
        <summary>Common pitfall</summary>
        <p>{lesson.pitfall}</p>
      </details>
      <p>
        <strong>Takeaway</strong> · {lesson.summary}
      </p>
      <Link href={lesson.reference}>Read the platform guide →</Link>
      {progress && (
        <>
          <fieldset>
            <legend>{lesson.check.question}</legend>
            {lesson.check.choices.map((c, i) => (
              <label className="choice" key={c}>
                <input
                  type="radio"
                  name="check"
                  checked={answer === i}
                  onChange={() => setAnswer(i)}
                />
                {c}
              </label>
            ))}
          </fieldset>
          <div className="learn-actions">
            <button
              disabled={pending || answer === undefined}
              onClick={async () => {
                const r = await act("/lessons/" + lesson.slug + "/check", {
                  answer,
                });
                if (r)
                  setFeedback(
                    r.passed
                      ? "Correct. Lesson complete."
                      : "Review the example and try again.",
                  );
              }}
            >
              Check answer
            </button>
            {progress.lessons[lesson.slug] && (
              <Link href={next}>Continue →</Link>
            )}
          </div>
          <p role="status">{feedback}</p>
          <details>
            <summary>My notes and bookmark</summary>
            <label>
              Private lesson notes
              <textarea
                maxLength={3000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
              />
            </label>
            <label className="choice">
              <input
                type="checkbox"
                checked={bookmark}
                onChange={(e) => setBookmark(e.target.checked)}
              />
              Bookmark lesson
            </label>
            <button
              className="secondary"
              disabled={pending}
              onClick={async () => {
                if (
                  await act(
                    "/lessons/" + lesson.slug + "/note",
                    { text: note, bookmarked: bookmark },
                    "PUT",
                  )
                )
                  setFeedback("Notes saved.");
              }}
            >
              Save notes
            </button>
          </details>
        </>
      )}
    </article>
  );
}

function Lab({
  course,
  progress,
  act,
  pending,
}: {
  course: Course;
  progress?: Progress;
  act: Act;
  pending: boolean;
}) {
  const [sql, setSql] = useState(
    progress?.passed_sql ?? "SELECT * FROM orders",
  );
  const [rows, setRows] = useState<Result>();
  const [feedback, setFeedback] = useState("");
  const execute = async (submit: boolean) => {
    const r = await act("/sql", { sql, submit });
    if (r) {
      setRows(r as unknown as Result);
      setFeedback(
        submit
          ? r.passed
            ? "SQL passed the sample and grading cases."
            : "Check the metric, retries and nonpositive quantities."
          : "Query finished.",
      );
    }
  };
  return (
    <article className="learn-panel">
      <span className="learn-kicker">SQL and pipeline lab</span>
      <h1>{course.lab.title}</h1>
      <p>{course.lab.brief}</p>
      <h3>Source table · orders</h3>
      <Rows data={course.dataset} />
      <div className="learn-actions">
        <a href={API_URL + root + "/datasets/orders.csv"}>
          Download orders CSV
        </a>
        <a download href="/academy/reconcile_orders.py">
          Download Python practice file
        </a>
      </div>
      <details>
        <summary>Show a hint</summary>
        <p>{course.lab.hint}</p>
      </details>
      {progress && (
        <>
          <label>
            SQL editor
            <textarea
              className="learn-code"
              rows={7}
              value={sql}
              onChange={(e) => setSql(e.target.value)}
              spellCheck={false}
            />
          </label>
          <div className="learn-actions">
            <button
              className="secondary"
              disabled={pending}
              onClick={() => execute(false)}
            >
              Run SQL
            </button>
            <button disabled={pending} onClick={() => execute(true)}>
              Submit SQL
            </button>
          </div>
          <p role="status">{feedback}</p>
          {rows && <Rows data={rows} />}
          <h2>Publish the Gold table</h2>
          <p>
            Your pipeline reads the Bronze orders dataset and materializes the
            last SQL submission that passed. A PyLake worker executes both steps
            in your lab workspace.
          </p>
          <div className="learn-actions">
            <button
              disabled={pending || !progress.passed_sql}
              onClick={() => act("/lab")}
            >
              {progress.run_status
                ? "Check or retry run"
                : "Build and run pipeline"}
            </button>
            {progress.workspace_id && (
              <Link
                href={"/workspaces/" + progress.workspace_id + "/pipelines"}
              >
                Open workspace pipeline ↗
              </Link>
            )}
          </div>
          {progress.run_status && (
            <p>
              Worker status · <strong>{progress.run_status}</strong>
            </p>
          )}
          <button
            disabled={pending || progress.run_status !== "SUCCEEDED"}
            onClick={async () => {
              const r = await act("/lab/verify");
              if (r) {
                setRows(r as unknown as Result);
                setFeedback("Verified Gold version " + r.version_id);
              }
            }}
          >
            Verify published output
          </button>
          {progress.lab_passed && (
            <p>
              Output verified.{" "}
              <Link href={courses + course.slug + "/assessment"}>
                Continue to assessment →
              </Link>
            </p>
          )}
        </>
      )}
    </article>
  );
}

function Assessment({
  course,
  progress,
  act,
  pending,
}: {
  course: Course;
  progress?: Progress;
  act: Act;
  pending: boolean;
}) {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [key, setKey] = useState("");
  const cert = progress?.credential;
  return (
    <article className="learn-panel">
      <span className="learn-kicker">Final assessment</span>
      <h1>Demonstrate your understanding</h1>
      <p>
        Complete the lessons and verify your pipeline output, then score at
        least {course.passing_percent}% on these {course.assessment.length}{" "}
        questions.
      </p>
      {progress && (
        <>
          {course.assessment.map((q) => (
            <fieldset key={q.id}>
              <legend>{q.question}</legend>
              {q.choices.map((c, i) => (
                <label className="choice" key={c}>
                  <input
                    type="radio"
                    name={q.id}
                    checked={answers[q.id] === i}
                    onChange={() => {
                      setAnswers({ ...answers, [q.id]: i });
                      setKey("");
                    }}
                  />
                  {c}
                </label>
              ))}
            </fieldset>
          ))}
          <button
            disabled={
              pending ||
              Object.keys(answers).length !== course.assessment.length ||
              !progress.lab_passed ||
              Object.keys(progress.lessons).length !== course.lessons.length
            }
            onClick={async () => {
              const submission = key || crypto.randomUUID();
              setKey(submission);
              await act("/assessment", { answers, submission_key: submission });
            }}
          >
            Submit assessment
          </button>
          {progress.attempts.length > 0 && (
            <section>
              <h2>Assessment history</h2>
              {progress.attempts.map((a, i) => (
                <p key={i}>
                  <strong>{a.score}%</strong> ·{" "}
                  {new Date(a.date).toLocaleDateString()}{" "}
                  {a.missed.length > 0
                    ? "· Review " + a.missed.join(", ")
                    : "· All answers correct"}
                </p>
              ))}
            </section>
          )}
          {cert && (
            <section>
              <h2>Your course certificate</h2>
              <p>
                {course.title} {cert.revoked ? "· Revoked" : ""}
              </p>
              <div className="learn-actions">
                {!cert.revoked && (
                  <a
                    className="learn-button"
                    href={API_URL + root + "/certificates/" + cert.id + "/pdf"}
                  >
                    Download certificate PDF
                  </a>
                )}
              </div>
              <label className="choice">
                <input
                  disabled={pending}
                  checked={cert.public}
                  type="checkbox"
                  onChange={(e) =>
                    act(
                      root + "/certificates/" + cert.id,
                      { public: e.target.checked },
                      "PATCH",
                    )
                  }
                />
                Allow public verification of my name, course and issue date
              </label>
              {cert.public && (
                <Link href={"/verify/certificate/" + cert.id}>
                  Public verification page →
                </Link>
              )}
              {course.slug === intro && (
                <p>
                  <Link href={courses + "reconciling-order-counts"}>
                    Next course · Reconciling Order Counts →
                  </Link>
                </p>
              )}
            </section>
          )}
        </>
      )}
    </article>
  );
}

export function Player({
  slug,
  section,
  lessonSlug,
}: {
  slug: string;
  section?: string;
  lessonSlug?: string;
}) {
  const { user, isLoaded } = useUser();
  const loading = !isLoaded;
  const base = root + "/courses/" + slug;
  const href = courses + slug;
  const [course, setCourse] = useState<Course>();
  const [progress, setProgress] = useState<Progress>();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    let live = true;
    if (loading) return;
    void Promise.all([
      api<Course>(base),
      user
        ? api<Progress[]>(root + "/me")
        : Promise.resolve({ data: [], error: "" }),
    ]).then(([c, p]) => {
      if (live) {
        setCourse(c.data);
        setProgress(p.data?.find((e) => e.course === slug));
        setError(c.error || p.error || "");
        setReady(true);
      }
    });
    return () => {
      live = false;
    };
  }, [slug, base, user, loading]);
  const activeRun =
    progress?.run_status === "QUEUED" || progress?.run_status === "RUNNING";
  useEffect(() => {
    if (!activeRun || !user) return;
    let live = true;
    const timer = window.setInterval(async () => {
      const result = await api<Progress[]>(root + "/me");
      if (live && result.data)
        setProgress(result.data.find((p) => p.course === slug));
    }, 2500);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [activeRun, user, slug]);
  const act: Act = async (path, data, method = "POST") => {
    setPending(true);
    setError("");
    try {
      const r = await api<Record<string, unknown>>(
        path.startsWith(root) ? path : base + path,
        { method, body: data === undefined ? undefined : JSON.stringify(data) },
      );
      if (r.error) {
        setError(r.error);
        return;
      }
      const p = await api<Progress[]>(root + "/me");
      if (p.error) setError(p.error);
      else setProgress(p.data?.find((e) => e.course === slug));
      return r.data;
    } finally {
      setPending(false);
    }
  };
  if (!ready) return <p role="status">Loading course…</p>;
  if (!course) return <p role="alert">{error || "Course unavailable."}</p>;
  const lesson = lessonSlug
    ? course.lessons.find((l) => l.slug === lessonSlug)
    : course.lessons[0];
  const nextLesson =
    course.lessons[
      course.lessons.findIndex((l) => l.slug === lesson?.slug) + 1
    ];
  const resume = course.lessons.find((l) => !progress?.lessons[l.slug]);
  const next = resume
    ? href + "/lessons/" + resume.slug
    : progress?.lab_passed
      ? href + "/assessment"
      : href + "/lab";
  return (
    <>
      <p className="learn-meta">
        <Link href="/academy">Academy</Link> /{" "}
        <Link href="/academy/courses">Courses</Link> /{" "}
        <Link href={href}>{course.title}</Link>
      </p>
      {error && (
        <p role="alert" className="learn-message">
          {error}
        </p>
      )}
      {!progress && (
        <section className="learn-panel">
          <h3>Enroll to save your progress</h3>
          {course.prerequisite && (
            <p>
              Prerequisite ·{" "}
              <Link href={courses + course.prerequisite}>
                Introduction to Data Engineering
              </Link>
            </p>
          )}
          {user ? (
            <button disabled={pending} onClick={() => act("/enroll")}>
              Enroll in course
            </button>
          ) : (
            <SignIn />
          )}
        </section>
      )}
      {!section ? (
        <>
          <span className="learn-kicker">
            {course.level} · Version {course.version}
          </span>
          <h1>{course.title}</h1>
          <p>{course.summary}</p>
          <p className="learn-meta">
            {course.author} · Reviewed {course.reviewed} ·{" "}
            {course.skills.join(" / ")}
          </p>
          <div className="learn-actions">
            <Link className="learn-button" href={next}>
              {progress ? "Resume learning" : "Preview first lesson"}
            </Link>
            <Link href={href + "/lab"}>View lab →</Link>
          </div>
          <h2>Course syllabus</h2>
          <div className="learn-grid">
            {[...new Set(course.lessons.map((l) => l.module))].map((module) => (
              <section key={module} className="learn-card">
                <h3>{module}</h3>
                {course.lessons
                  .filter((l) => l.module === module)
                  .map((l) => (
                    <p key={l.slug}>
                      <Link href={href + "/lessons/" + l.slug}>
                        {progress?.lessons[l.slug] ? "✓ " : ""}
                        {l.title} →
                      </Link>
                    </p>
                  ))}
              </section>
            ))}
          </div>
        </>
      ) : (
        <div className="learn-player">
          <aside className="learn-card learn-side">
            <strong>Course contents</strong>
            {course.lessons.map((l, i) => (
              <div key={l.slug}>
                {course.lessons[i - 1]?.module !== l.module && (
                  <small>{l.module}</small>
                )}
                <Link
                  aria-current={
                    section === "lessons" && l === lesson ? "page" : undefined
                  }
                  href={href + "/lessons/" + l.slug}
                >
                  {progress?.lessons[l.slug] ? "✓ " : ""}
                  {l.title}
                </Link>
              </div>
            ))}
            <hr />
            <Link href={href + "/lab"}>SQL and pipeline lab</Link>
            <Link href={href + "/assessment"}>Assessment and certificate</Link>
          </aside>
          {section === "lab" ? (
            <Lab {...{ course, progress, act, pending }} />
          ) : section === "assessment" ? (
            <Assessment {...{ course, progress, act, pending }} />
          ) : lesson ? (
            <LessonBody
              dataset={course.dataset}
              key={lesson.slug + !!progress}
              {...{ lesson, progress, act, pending }}
              next={
                nextLesson
                  ? href + "/lessons/" + nextLesson.slug
                  : href + "/lab"
              }
            />
          ) : (
            <p>Lesson unavailable.</p>
          )}
        </div>
      )}
    </>
  );
}
