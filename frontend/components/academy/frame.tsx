import Link from "next/link";
import { PyLakeLogo } from "@/components/pylake-brand";
import "./learning.css";

export function LearningFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="learning">
      <header>
        <div className="learn-bar">
          <Link
            href="/academy"
            aria-label="PyLake Academy home"
            className="learn-brand"
          >
            <PyLakeLogo size={30} />
            <span>Academy</span>
          </Link>
          <nav aria-label="Learning navigation">
            <Link href="/academy/paths">Learning paths</Link>
            <Link href="/academy/courses">Courses</Link>
            <Link href="/docs">Docs</Link>
            <Link href="/academy/dashboard">My learning</Link>
          </nav>
        </div>
      </header>
      <main className="learn-main">{children}</main>
      <footer>
        <span>PyLake Academy</span>
        <Link href="/">PyLake platform ↗</Link>
      </footer>
    </div>
  );
}
