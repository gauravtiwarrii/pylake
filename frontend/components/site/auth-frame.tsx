"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { PyLakeLogo } from "@/components/pylake-brand";
import { useTheme } from "@/components/theme-provider";
import { Notice } from "@/components/ui/feedback";
import { Wave } from "@/components/workspace/depth-profile";
import s from "./auth.module.css";

const layers = [
  { key: "gold", name: "Gold", text: "Ask questions of tables you trust." },
  { key: "silver", name: "Silver", text: "Clean them, with every version kept." },
  { key: "bronze", name: "Bronze", text: "Bring in the files you already have." },
];

/** Clerk draws the form. These point its theme at PyLake's own tokens so it follows light and dark. */
export const clerkAppearance = {
  variables: {
    colorPrimary: "var(--primary)", colorPrimaryForeground: "var(--primary-foreground)", colorBackground: "var(--surface)", colorForeground: "var(--foreground)",
    colorMuted: "var(--surface-raised)", colorMutedForeground: "var(--muted)", colorNeutral: "var(--foreground)", colorInput: "var(--background)", colorInputForeground: "var(--foreground)",
    colorBorder: "var(--border-control)", colorRing: "var(--focus)", colorDanger: "var(--danger)", colorSuccess: "var(--success)", colorWarning: "var(--warning)",
    fontFamily: "var(--font-ui)", fontFamilyButtons: "var(--font-ui)", borderRadius: "6px", fontSize: "0.875rem",
  },
  elements: { rootBox: { width: "100%" }, cardBox: { width: "100%", maxWidth: "420px", boxShadow: "none", border: "1px solid var(--border-strong)", borderRadius: "12px" }, headerTitle: { fontSize: "1.375rem", letterSpacing: "-0.028em" },
    formFieldInput: { boxShadow: "none", border: "1px solid var(--border-control) !important" }, socialButtonsBlockButton: { boxShadow: "none", border: "1px solid var(--border-control) !important", color: "var(--foreground)" },
    formButtonPrimary: { boxShadow: "none", backgroundImage: "none" }, footerActionLink: { color: "var(--accent-strong)" } },
};

export function AuthFallback() {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const timer = window.setTimeout(() => setSlow(true), 10000); return () => window.clearTimeout(timer); }, []);
  return <div className={s.waiting} role="status" aria-label="Loading the form">
    {slow ? <Notice tone="warning" action={<button type="button" className="btn btn-sm" onClick={() => window.location.reload()}>Reload</button>}>The sign-in form has not loaded. Check your connection, or any extension that blocks scripts, then reload.</Notice>
      : <>{[38, 100, 100, 60, 100].map((width, index) => <span key={index} className="skeleton" style={{ width: `${width}%`, height: index === 0 ? 24 : 38 }} />)}</>}
  </div>;
}

export function AuthFrame({ children }: { children: React.ReactNode }) {
  const { theme, setTheme } = useTheme();
  return <div className={s.frame}>
    <main className={s.side}>
      <header><Link href="/" aria-label="PyLake home"><PyLakeLogo size={27} /></Link><button type="button" className="btn btn-icon btn-ghost" aria-label={`Use ${theme === "dark" ? "light" : "dark"} theme`} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? <Sun size={17} aria-hidden /> : <Moon size={17} aria-hidden />}</button></header>
      <div className={s.form}>{children}</div>
      <footer>Want to look around first? <Link className="link" href="/#sql">Try the demo</Link>, no account needed.</footer>
    </main>
    <aside className={s.depth} aria-label="How PyLake works">
      <p>From raw data to intelligence.</p>
      {layers.map((layer) => <div key={layer.key} data-layer={layer.key}><Wave className={s.wave} /><strong>{layer.name}</strong><span>{layer.text}</span></div>)}
    </aside>
  </div>;
}
