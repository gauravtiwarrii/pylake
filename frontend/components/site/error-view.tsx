"use client";

import Link from "next/link";
import { RotateCw } from "lucide-react";
import s from "./auth.module.css";

/** Next.js adds a digest to server errors. It is safe to show and lets an operator find the log entry. */
export const digestOf = (error: unknown) => error && typeof error === "object" && "digest" in error && typeof error.digest === "string" ? error.digest : null;

export function ErrorView({ error, retry, home = "/", homeLabel = "Home page" }: { error: unknown; retry: () => void; home?: string; homeLabel?: string }) {
  const digest = digestOf(error);
  return <main className={s.lost}>
    <h1>This page stopped working.</h1>
    <p>Your data has not been changed. Try again, and if it keeps happening, reload the page or come back in a few minutes.</p>
    {digest && <code>Error reference {digest}</code>}
    <div className="toolbar"><button type="button" className="btn btn-primary btn-lg" onClick={retry}><RotateCw size={15} aria-hidden />Try again</button><Link className="btn btn-lg" href={home}>{homeLabel}</Link></div>
  </main>;
}
