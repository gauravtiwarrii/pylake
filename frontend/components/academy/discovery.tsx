"use client";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { useUser } from "@clerk/nextjs";
import { api } from "@/lib/api";
import { Catalog, Progress, courses, intro, root } from "./types";

export function SignIn() {
  const remember = () =>
    window.sessionStorage.setItem("academy-return", window.location.pathname);
  return (
    <div className="learn-actions">
      <Link className="learn-button" href="/register" onClick={remember}>
        Create account
      </Link>
      <Link href="/login" onClick={remember}>
        Sign in
      </Link>
    </div>
  );
}
export function Discovery({ area, pathSlug }: { area: string; pathSlug?: string }) {
  const { user, isLoaded } = useUser();
  const loading = !isLoaded;
  const [catalog, setCatalog] = useState<Catalog>();
  const [dashboard, setDashboard] = useState<{ userId: string; progress: Progress[] }>();
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  useEffect(() => {
    let live = true;
    void api<Catalog>(root + "/catalog").then((res) => {
      if (live) {
        setCatalog(res.data);
        setError(res.error ?? "");
      }
    });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!user) return;
    let live = true;
    void api<Progress[]>(root + "/me").then((res) => {
      if (live) {
        setDashboard({ userId: user.id, progress: res.data ?? [] });
        if (res.error) setError(res.error);
      }
    });
    return () => {
      live = false;
    };
  }, [user]);
  if (error) return <p role="alert">{error}</p>;
  if (!catalog) return <p role="status">Loading curriculum…</p>;
  const paths = catalog.paths.filter(p => !pathSlug || p.slug === pathSlug);
  const progress = dashboard?.userId === user?.id ? dashboard?.progress : undefined;
  if (pathSlug && !paths.length) return <p>Learning path unavailable. <Link href="/academy/paths">Browse paths</Link></p>;
  const query = filter.trim().toLowerCase();
  const lessonMatches = query ? catalog.courses.flatMap(c => c.lesson_index
    .filter(l => (l.title + " " + l.module).toLowerCase().includes(query))
    .map(l => ({ ...l, course: c }))) : [];
  const list = catalog.courses.filter((c) => (!pathSlug || paths[0].courses.includes(c.slug)) &&
    (c.title + " " + c.skills.join(" "))
      .toLowerCase()
      .includes(query),
  );
  return (
    <>
      {area === "home" && (
        <section className="learn-hero">
          <div>
            <span className="learn-kicker">PyLake Academy</span>
            <h1>
              Follow an order from source to lakehouse.
            </h1>
            <p>
              Take a retail order from raw delivery to a verified lakehouse
              table. Practice with SQL, publish a pipeline and earn a course
              certificate.
            </p>
            <div className="learn-actions">
              <Link className="learn-button" href={courses + intro}>
                Start learning
              </Link>
              <Link href="/academy/paths">Explore learning paths →</Link>
            </div>
          </div>
          <aside>
            <Image src="/academy/ingestion/preview.jpg" alt="Data Explorer preview of the five delivered retail orders" width={1520} height={1020} className="learn-course-preview" unoptimized />
            <h2>Receiving Retail Orders</h2>
            <p>
              Five deliveries arrived. One quantity is missing. Find the affected region and publish a report the next shift can verify.
            </p>
            <Link href={courses + "receiving-retail-orders/lab"}>
              Launch interactive lab →
            </Link>
          </aside>
        </section>
      )}
      {area === "dashboard" ? (
        <>
          <h1>My learning</h1>
          {!loading && !user ? (
            <>
              <p>Sign in to see your lessons, lab runs and certificates.</p>
              <SignIn />
            </>
          ) : (
            user && (
              <>
                {!progress && <p role="status">Loading your learning progress…</p>}
                {progress?.length === 0 && (
                  <p>
                    Your first enrollment will appear here.{" "}
                    <Link href="/academy/courses">Explore courses →</Link>
                  </p>
                )}
                <div className="learn-grid">
                  {progress?.map((p) => {
                    const c = catalog.courses.find((c) => c.slug === p.course);
                    const next = c?.lesson_index.find(lesson => !p.lessons[lesson.slug]);
                    const section = p.credential ? "/assessment" : next ? "/lessons/" + next.slug : p.lab_passed ? "/assessment" : "/lab";
                    return (
                      <Link
                        className="learn-card"
                        key={p.course}
                        href={courses + p.course + section}
                      >
                        <h3>{c?.title ?? p.course}</h3>
                        <p>
                          {Object.keys(p.lessons).length} of {c?.lesson_count}{" "}
                          lessons complete
                        </p>
                        <progress
                          aria-label={"Lessons completed in " + (c?.title ?? p.course)}
                          value={Object.keys(p.lessons).length}
                          max={c?.lesson_count}
                        />
                        <p>
                          {p.credential ? "View certificate" : "Resume course"}{" "}
                          →
                        </p>
                      </Link>
                    );
                  })}
                </div>
                {progress?.map(p => {
                  const c = catalog.courses.find(course => course.slug === p.course);
                  const saved = c?.lesson_index.filter(l => p.notes[l.slug]?.bookmarked);
                  return saved?.length ? <section key={p.course}>
                    <h2>Bookmarks in {c?.title}</h2>
                    {saved.map(l => <p key={l.slug}><Link href={courses + p.course + "/lessons/" + l.slug}>{l.title} →</Link></p>)}
                  </section> : null;
                })}
              </>
            )
          )}
        </>
      ) : (
        <>
          {(area === "paths" || area === "home") && paths.map(path => (
            <section key={path.slug} className="learn-panel" style={{ marginTop: 20 }}>
              <span className="learn-kicker">Learning path</span>
              <h2>{path.title}</h2>
              <p>{path.summary}</p>
              {area === "home" ? (
                <Link href={"/academy/paths/" + path.slug}>
                  Explore this path →
                </Link>
              ) : (
                <ol>
                  {path.courses.map((slug, i) => (
                    <li key={slug}>
                      <Link href={courses + slug}>
                        {i + 1}.{" "}
                        {catalog.courses.find((c) => c.slug === slug)?.title} →
                      </Link>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          ))}
          <h2>
            {pathSlug ? "Courses in this path" : "Course catalog"}
          </h2>
          {area === "courses" && (
            <label>
              Search courses and lessons{" "}
              <input
                className="learn-search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            </label>
          )}
          <div className="learn-grid">
            {list.map((c) => (
              <Link className="learn-card" key={c.slug} href={courses + c.slug}>
                <span className="learn-meta">
                  {c.level} · {c.lesson_count} lessons · {c.minutes} min
                </span>
                <h3>{c.title}</h3>
                <p>{c.summary}</p>
                <strong>View course →</strong>
              </Link>
            ))}
          </div>
          {lessonMatches.length > 0 && <section aria-label="Matching lessons">
            <h2>Matching lessons</h2>
            {lessonMatches.map(l => <p key={l.course.slug + "/" + l.slug}>
              <Link href={courses + l.course.slug + "/lessons/" + l.slug}>{l.title} →</Link>
              <br /><small>{l.course.title} · {l.module}</small>
            </p>)}
          </section>}
          {!list.length && !lessonMatches.length && <p>No courses or lessons match your search.</p>}
          <div className="learn-actions">
            <Link href="/docs">Browse documentation →</Link>
          </div>
        </>
      )}
    </>
  );
}
