import type { Metadata } from "next";
import Link from "next/link";
import { PyLakeLogo } from "@/components/pylake-brand";
import s from "@/components/site/auth.module.css";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return <main className={s.lost}>
    <Link href="/" aria-label="PyLake home"><PyLakeLogo size={27} /></Link>
    <h1>There is no page at this address.</h1>
    <p>The link may be old, or the page may have been moved or deleted.</p>
    <div className="toolbar"><Link className="btn btn-primary btn-lg" href="/workspaces">Your workspaces</Link><Link className="btn btn-lg" href="/docs">Documentation</Link><Link className="btn btn-ghost btn-lg" href="/">Home page</Link></div>
  </main>;
}
