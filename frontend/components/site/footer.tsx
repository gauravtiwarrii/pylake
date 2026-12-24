import Link from "next/link";
import { PyLakeLogo } from "@/components/pylake-brand";
import { repo, repoDoc } from "./links";
import s from "./site.module.css";

const groups = [
  { title: "Product", links: [["Data Explorer", "/#ingestion"], ["Lakehouse", "/#lakehouse"], ["SQL Workspace", "/#sql"], ["Pipelines", "/#pipelines"], ["AI Copilot", "/#copilot"]] },
  { title: "Learn", links: [["Engineering Arena", "/arena"], ["Academy", "/academy"], ["Documentation", "/docs"]] },
  { title: "Project", links: [["PyLake Desktop", "/desktop"], ["GitHub", repo], ["Roadmap", repoDoc("ROADMAP")], ["Report an issue", repo + "/issues"]] },
  { title: "Account", links: [["Sign in", "/login"], ["Create an account", "/register"], ["Your workspaces", "/workspaces"]] },
];

export function SiteFooter() {
  return <footer className={s.footer}><div>
    <div className={s.footBrand}><Link href="/" aria-label="PyLake home"><PyLakeLogo size={26} /></Link><p>An open-source workspace for data engineering, from the first file to the finished answer.</p><a href={repo + "/blob/main/LICENSE"} className="link">MIT license</a></div>
    {groups.map((group) => <nav key={group.title} aria-label={group.title}><h2>{group.title}</h2><ul>{group.links.map(([label, href]) => <li key={label}><Link href={href}>{label}</Link></li>)}</ul></nav>)}
  </div></footer>;
}
