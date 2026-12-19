"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, API_URL } from "@/lib/api";
import { root } from "./types";
import { guides } from "./guides";
type Schema = {
  paths: Record<string, Record<string, { summary?: string; tags?: string[] }>>;
};
export function Documentation({ slug }: { slug?: string }) {
  const [filter, setFilter] = useState("");
  const [schema, setSchema] = useState<Schema>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (slug !== "api") return;
    let live = true;
    void api<Schema>(root + "/reference").then((r) => {
      if (live) {
        setSchema(r.data);
        setError(r.error ?? "");
      }
    });
    return () => {
      live = false;
    };
  }, [slug]);
  const guide = guides.find((g) => g.slug === slug);
  const entries = [
    ...guides,
    {
      slug: "api",
      title: "API reference",
      summary:
        "Explore operations generated from the running FastAPI application.",
      sections: [],
    },
  ];
  if (guide)
    return (
      <>
        <Link href="/docs">← Documentation</Link>
        <h1>{guide.title}</h1>
        <p>{guide.summary}</p>
        {guide.sections.map(([heading, body]) => (
          <section key={heading}>
            <h2>{heading}</h2>
            <p>{body}</p>
          </section>
        ))}
        <Link className="learn-button" href="/academy">
          Open Academy
        </Link>
      </>
    );
  const query = filter.toLowerCase();
  return (
    <>
      <span className="learn-kicker">PyLake documentation</span>
      <h1>
        {slug === "api" ? "API reference" : "Learning and platform guides"}
      </h1>
      {slug !== "api" && <p>Looking for the Windows app? <Link href="/desktop">Explore PyLake Desktop, release status, and the installation guide →</Link></p>}
      <label>
        Search {slug === "api" ? "operations" : "guides"}
        <input
          className="learn-search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </label>
      {slug === "api" ? (
        <>
          <p>
            <a href={API_URL + root + "/reference"}>
              Open full OpenAPI schema ↗
            </a>
          </p>
          {error && <p role="alert">{error}</p>}
          {!schema && !error && <p>Loading API operations…</p>}
          {schema &&
            Object.entries(schema.paths).flatMap(([path, methods]) =>
              Object.entries(methods)
                .filter(([method, op]) =>
                  (path + method + op.summary).toLowerCase().includes(query),
                )
                .map(([method, op]) => (
                  <details key={method + path}>
                    <summary>{op.summary}</summary>
                    <pre>
                      {method.toUpperCase()} {path}
                    </pre>
                  </details>
                )),
            )}
        </>
      ) : (
        <div className="learn-grid" style={{ marginTop: 20 }}>
          {entries
            .filter((e) =>
              (e.title + e.summary + e.sections.flat().join(" "))
                .toLowerCase()
                .includes(query),
            )
            .map((e) => (
              <Link
                className="learn-card"
                key={e.slug}
                href={"/docs/" + e.slug}
              >
                <h3>{e.title}</h3>
                <p>{e.summary}</p>
              </Link>
            ))}
        </div>
      )}
    </>
  );
}
