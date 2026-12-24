"use client";

import "./globals.css";
import { themeScript } from "@/components/theme-provider";
import { digestOf } from "@/components/site/error-view";
import s from "@/components/site/auth.module.css";

/** Replaces the root layout when the layout itself fails, so it brings its own document and theme. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = digestOf(error);
  return <html lang="en" suppressHydrationWarning>
    <head><title>PyLake stopped working</title><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
    <body><main className={s.lost}>
      <h1>PyLake could not start.</h1>
      <p>Your data has not been changed. Try again, or come back in a few minutes.</p>
      {digest && <code>Error reference {digest}</code>}
      <div className="toolbar"><button type="button" className="btn btn-primary btn-lg" onClick={retry}>Try again</button></div>
    </main></body>
  </html>;
}
