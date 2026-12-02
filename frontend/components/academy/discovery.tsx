"use client";
import Link from "next/link";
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
export function Discovery({ area }: { area: string }) {
  const { user, isLoaded } = useUser();
  const loading = !isLoaded;
  const [catalog, setCatalog] = useState<Catalog>();
  const [progress, setProgress] = useState<Progress[]>([]);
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
        setProgress(res.data ?? []);
        if (res.error) setError(res.error);
      }
    });
    return () => {
      live = false;
    };
  }, [user]);
  if (error) return <p role="alert">{error}</p>;
  if (!catalog) return <p role="status">Loading curriculum…</p>;
  const path = catalog.paths[0];
  const list = catalog.courses.filter((c) =>
    (c.title + " " + c.skills.join(" "))
      .toLowerCase()
      .includes(filter.toLowerCase()),
  );
  return (
    <>
      {area === "home" && (
        <section className="learn-hero">
          <div>
            <span className="learn-kicker">PyLake Academy</span>
            <h1>
              Learn Data Engineering. Build Real Systems. Become Industry Ready.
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
            <span>Orders / Bronze</span>
            <h2>From retries to revenue</h2>
            <p>
              Two deliveries can describe the same order. Decide what counts
              before you publish regional sales.
            </p>
            <Link href={courses + intro + "/lab"}>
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
                {progress.length === 0 && (
                  <p>
                    Your first enrollment will appear here.{" "}
                    <Link href="/academy/courses">Explore courses →</Link>
                  </p>
                )}
                <div className="learn-grid">
                  {progress.map((p) => {
                    const c = catalog.courses.find((c) => c.slug === p.course);
                    return (
                      <Link
                        className="learn-card"
                        key={p.course}
                        href={courses + p.course}
                      >
                        <h3>{c?.title ?? p.course}</h3>
                        <p>
                          {Object.keys(p.lessons).length} of {c?.lesson_count}{" "}
                          lessons complete
                        </p>
                        <progress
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
              </>
            )
          )}
        </>
      ) : (
        <>
          {(area === "paths" || area === "home") && (
            <section className="learn-panel" style={{ marginTop: 20 }}>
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
          )}
          <h2>
            {area === "courses" ? "Course catalog" : "Courses in this path"}
          </h2>
          {area === "courses" && (
            <label>
              Search courses{" "}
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
          {!list.length && <p>No courses match your search.</p>}
          <div className="learn-actions">
            <Link href="/docs">Browse documentation →</Link>
          </div>
        </>
      )}
    </>
  );
}
