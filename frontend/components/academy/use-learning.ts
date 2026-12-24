"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useUser } from "@clerk/nextjs";
import { api } from "@/lib/api";
import { root, type Catalog, type Course, type Progress } from "./types";

// Lessons are separate routes. Keeping what was already read avoids a loading screen between them.
const courseCache = new Map<string, Course>();
let catalogCache: Catalog | undefined;
let progressCache: { userId?: string; list?: Progress[] } = {};

export function useCatalog() {
  const [catalog, setCatalog] = useState(catalogCache);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    void api<Catalog>(root + "/catalog").then((result) => {
      if (!live) return;
      if (result.data) setCatalog(catalogCache = result.data);
      else setError(result.error ?? "The course list did not load.");
    });
    return () => { live = false; };
  }, [attempt]);
  return { catalog, error: catalog ? "" : error, retry: () => { setError(""); setAttempt(attempt + 1); } };
}

export function useCourse(slug: string) {
  const [course, setCourse] = useState(() => courseCache.get(slug));
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    void api<Course>(`${root}/courses/${slug}`).then((result) => {
      if (!live) return;
      if (result.data) { courseCache.set(slug, result.data); setCourse(result.data); }
      else setError(result.error ?? "Course unavailable.");
    });
    return () => { live = false; };
  }, [slug, attempt]);
  return { course, error: course ? "" : error, retry: () => { setError(""); setAttempt(attempt + 1); } };
}

/** Enrollment and progress for whoever is signed in. One learner's record is never shown to the next. */
export function useProgress() {
  const { user, isLoaded } = useUser();
  const userId = user?.id;
  const latest = useRef(userId);
  const [state, setState] = useState<{ userId?: string; list?: Progress[]; error?: string }>(() => progressCache);
  useEffect(() => { latest.current = userId; }, [userId]);
  const reload = useCallback(async () => {
    if (!userId) return;
    const result = await api<Progress[]>(root + "/me");
    if (latest.current !== userId) return;
    if (result.data) progressCache = { userId, list: result.data };
    setState((current) => result.data ? { userId, list: result.data } : { userId, list: current.userId === userId ? current.list : undefined, error: result.error });
  }, [userId]);
  useEffect(() => { void reload(); }, [reload]);
  const own = userId && state.userId === userId ? state : undefined;
  return { signedIn: !!userId, ready: isLoaded && (!userId || !!own), list: own?.list, error: own?.error ?? "", reload };
}

type Options = { data?: unknown; method?: string; /** Set to false for requests that change nothing on the server. */ refresh?: boolean };

/** Runs one request at a time and keeps its error beside the control that caused it. */
export function useAction(reload: () => Promise<void>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const run = async <T,>(path: string, { data, method = "POST", refresh = true }: Options = {}): Promise<T | undefined> => {
    setPending(true);
    setError("");
    try {
      const result = await api<T>(path, { method, body: data === undefined ? undefined : JSON.stringify(data) });
      if (result.error) { setError(result.error); return undefined; }
      if (refresh) await reload();
      return result.data ?? ({} as T);
    } finally { setPending(false); }
  };
  return { run, pending, error };
}

/** Where a learner should go next in a course they joined. */
export function nextStop(course: Pick<Course, "slug"> & { lesson_index?: { slug: string; title: string }[]; lessons?: { slug: string; title: string }[] }, progress?: Progress) {
  const base = "/academy/courses/" + course.slug;
  const lesson = (course.lessons ?? course.lesson_index ?? []).find((item) => !progress?.lessons[item.slug]);
  if (progress?.credential) return { href: base + "/assessment", label: "Certificate", kind: "certificate" as const };
  if (lesson) return { href: `${base}/lessons/${lesson.slug}`, label: lesson.title, kind: "lesson" as const };
  return progress?.lab_passed ? { href: base + "/assessment", label: "Final assessment", kind: "assessment" as const } : { href: base + "/lab", label: "SQL and pipeline lab", kind: "lab" as const };
}
