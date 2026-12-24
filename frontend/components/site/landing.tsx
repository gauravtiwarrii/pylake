import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, ChevronDown, Play } from "lucide-react";
import { Wave } from "@/components/workspace/depth-profile";
import { highlight } from "@/components/ui/highlight";
import { SiteFooter } from "./footer";
import { Formats } from "./formats";
import { LakeFlow } from "./lake-flow";
import { repo, repoDoc } from "./links";
import { SiteNav } from "./nav";
import { PipelineDemo } from "./pipeline-demo";
import { delivered, repeats, revenue } from "./sample";
import { SqlDemo } from "./sql-demo";
import { Tour } from "./tour";
import { VersionDemo } from "./version-demo";
import s from "./site.module.css";

const top = revenue[0];

function Heading({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return <div className={s.heading}><h2 id={id}>{title}</h2><p>{children}</p></div>;
}

function Answer() {
  return <figure className={s.answer} aria-label="Example answer">
    <p className={s.question}>Which region brings in the most revenue?</p>
    <p className={s.reply}><strong>{top.region}</strong>, with {top.value} from {top.orders} orders.</p>
    <ul>{revenue.map((row) => <li key={row.region}><span>{row.region}</span><i style={{ width: `${62 * row.value / top.value}%` }} /><b>{row.value}</b></li>)}</ul>
    <figcaption>Source: revenue_by_region, Gold</figcaption>
  </figure>;
}

const steps = [
  ["Ask", "Describe the result you want. Copilot chat sees table and column details, not your rows."],
  ["Draft", "It writes SQL, a transformation or a pipeline for the tables in your workspace."],
  ["Check", "PyLake validates the draft against the same rules as your own work."],
  ["Decide", "Nothing runs until you say so. Edit it, apply it or throw it away."],
];
const draft = "SELECT c.segment, SUM(o.amount) AS revenue\nFROM orders o\nJOIN customers c ON c.customer_id = o.customer_id\nGROUP BY c.segment\nORDER BY revenue DESC";

const courses = [
  ["Introduction to Data Engineering", "10 lessons", "introduction-to-data-engineering"],
  ["Reconciling Order Counts", "2 lessons", "reconciling-order-counts"],
  ["Receiving Retail Orders", "4 lessons", "receiving-retail-orders"],
];

const stack = [
  ["DuckDB", "Runs every query"],
  ["Polars", "Reads files and applies transformations"],
  ["Parquet", "Stores each table version"],
  ["FastAPI", "Serves the API"],
  ["PostgreSQL", "Keeps workspaces, runs and history"],
  ["Next.js", "Draws the web app"],
];
const safeguards = [
  ["Roles on every request", "The API checks workspace membership and role, whatever the screen shows."],
  ["SQL that cannot write", "Queries are parsed and rejected unless they only read tables in your workspace."],
  ["Limits on work", "Uploads, query time and result size are capped, and the person running PyLake sets the caps."],
  ["Failures you can trace", "Each step records its result. A failed run is classified and shows the recorded error."],
  ["A log of changes", "Owners and admins can review who changed what in the audit log."],
];
const faqs: [string, React.ReactNode][] = [
  ["What can I import?", "CSV, JSON, NDJSON, Parquet and Excel files, up to 100 MB each by default. PyLake reads the schema and keeps the original in Bronze."],
  ["Is PyLake ready for production?", <>Not yet. PyLake is in active development and has not had an independent security review. Read the <a className="link" href={repoDoc("PRODUCTION_RELEASE_STATUS")}>release status</a> before you rely on it.</>],
  ["Can I run it myself?", <>Yes. The repository has a Docker Compose setup and steps for running each service directly. <a className="link" href={repo + "#local-development"}>Follow the local setup</a>.</>],
  ["Do I need an AI provider?", "No. Uploads, SQL, tables, pipelines and quality checks work without one. Whoever runs PyLake can connect a provider to turn on Copilot and generated plans."],
  ["Who can see my data?", "Only members of your workspace. Owners and admins manage members, editors change data, and viewers can read and query."],
  ["What does it cost?", "PyLake is open source under the MIT license."],
];

export default function Landing() {
  return <div className={s.site}>
    <a className="app-skip" href="#main">Skip to content</a>
    <SiteNav />
    <main id="main" tabIndex={-1}>
      <section className={s.hero} aria-labelledby="hero-title">
        <div className={s.sky}>
          <div>
            <h1 id="hero-title">From Raw Data to Intelligence.</h1>
            <p>Build pipelines, query datasets, manage your lakehouse and master data engineering in one AI-native workspace.</p>
            <div className={s.actions}><Link className="btn btn-primary btn-lg" href="/register">Start building<ArrowRight size={16} aria-hidden /></Link><a className="btn btn-lg" href="#platform">Explore the platform</a><a className="btn btn-ghost btn-lg" href="#sql"><Play size={14} aria-hidden />View demo</a></div>
          </div>
          <Answer />
        </div>
        <LakeFlow />
      </section>

      <section id="platform" className={s.section} aria-labelledby="platform-title">
        <Heading id="platform-title" title="The whole job, in one workspace">Upload a file, clean it, query it and put it on a schedule without moving between tools. These are real screens from a sample workspace.</Heading>
        <Tour />
      </section>

      <section id="ingestion" className={`${s.section} ${s.pair}`} aria-labelledby="ingestion-title">
        <Heading id="ingestion-title" title="Bring the file you have">Drop in a file and PyLake works out its columns and types, counts the gaps and shows you a preview. The original is kept untouched, so you can always start again.</Heading>
        <Formats />
      </section>

      <section id="lakehouse" className={`${s.section} ${s.pair} ${s.flip}`} aria-labelledby="lakehouse-title">
        <Heading id="lakehouse-title" title="Every change is a version">Cleaning a table never overwrites it. Each step up the lakehouse is saved, so you can see how the data changed and go back. Try it: pick version 2 and restore it.</Heading>
        <VersionDemo />
      </section>

      <section id="sql" className={s.section} aria-labelledby="sql-title">
        <Heading id="sql-title" title="Ask it in SQL">Pick a query and run it on the sample orders. In a workspace, the same editor knows your tables and columns.</Heading>
        <SqlDemo />
      </section>

      <section id="pipelines" className={s.section} aria-labelledby="pipelines-title">
        <Heading id="pipelines-title" title="Pipelines that stop when something is wrong">The sample file has {repeats} repeated orders in its {delivered.length} lines. See what happens when they reach the quality check.</Heading>
        <PipelineDemo />
      </section>

      <section id="copilot" className={s.copilot} aria-labelledby="copilot-title"><div className={s.section}>
        <Heading id="copilot-title" title="AI that drafts. You decide.">Copilot, Ask Lakehouse and Autopilot work from your workspace’s own catalog. They are optional, and marked in violet wherever they appear.</Heading>
        <div className={s.exchange}>
          <figure aria-label="Example Copilot exchange">
            <p className={s.ask}>Which customer segments bring in the most revenue?</p>
            <div className={s.drafted}><p>This joins orders to customers and adds up revenue for each segment.</p><pre tabIndex={0} aria-label="Drafted SQL"><code>{highlight(draft)}</code></pre><p className={s.checked}>Read-only. Uses 2 tables in this workspace. Not run yet.</p></div>
            <figcaption>Example exchange</figcaption>
          </figure>
          <ol>{steps.map(([name, text]) => <li key={name}><strong>{name}</strong><p>{text}</p></li>)}</ol>
        </div>
      </div></section>

      <section id="learn" className={s.section} aria-labelledby="learn-title">
        <Heading id="learn-title" title="Learn it, then prove it">Academy teaches each idea inside a working lakehouse. Arena hands you a brief and grades what you build.</Heading>
        <div className={s.learn}>
          <article className={s.brief}>
            <h3>Engineering Arena</h3>
            <div className={s.briefCard}><p className={s.briefMeta}><span>SQL engineering</span><span>20 minutes</span><span>120 XP</span></p><h4>Find customers who came back</h4><p>The growth team is measuring whether first-time buyers return. Cancelled orders must not count as purchases.</p><p>Graded on the published example and on a second dataset you do not see.</p></div>
            <Link className={s.more} href="/arena">Open the Arena<ArrowRight size={15} aria-hidden /></Link>
          </article>
          <article className={s.path}>
            <h3>Academy</h3>
            <ol>{courses.map(([title, length, slug]) => <li key={slug}><Link href={`/academy/courses/${slug}`}><strong>{title}</strong><span>{length}, a lab and an assessment</span></Link></li>)}</ol>
            <Link className={s.more} href="/academy">Browse courses<ArrowRight size={15} aria-hidden /></Link>
          </article>
        </div>
      </section>

      <section id="desktop" className={`${s.section} ${s.desktop}`} aria-labelledby="desktop-title">
        <div className={s.heading}><h2 id="desktop-title">Your data, on your own machine</h2><p>PyLake Desktop opens local CSV and Parquet files and runs DuckDB SQL without a server. It is a development preview for Windows, with fewer features than the web app.</p><Link className="btn btn-lg" href="/desktop">See PyLake Desktop<ArrowRight size={16} aria-hidden /></Link></div>
        <div className={s.screen}>{(["dark", "light"] as const).map((theme) => <Image key={theme} data-for={theme} src={`/desktop/sql-${theme}.webp`} alt="SQL Studio in the PyLake Desktop preview, querying two local files" width={2000} height={1250} sizes="(max-width: 1000px) 100vw, 640px" />)}</div>
      </section>

      <section id="security" className={`${s.section} ${s.hood}`} aria-labelledby="security-title">
        <div><h2 id="security-title">How it protects your data</h2><dl>{safeguards.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl></div>
        <div><h2>What it is built on</h2><dl className={s.stack}>{stack.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl><a className={s.more} href={repoDoc("ARCHITECTURE")}>Read the architecture<ArrowUpRight size={15} aria-hidden /></a></div>
      </section>

      <section id="faq" className={`${s.section} ${s.faq}`} aria-labelledby="faq-title">
        <h2 id="faq-title">Questions</h2>
        <div>{faqs.map(([question, answer]) => <details key={question}><summary>{question}<ChevronDown size={17} aria-hidden /></summary><p>{answer}</p></details>)}</div>
      </section>

      <section className={s.closing} aria-labelledby="closing-title"><Wave className={s.shore} />
        <div><h2 id="closing-title">Start with one file.</h2><p>Upload it, clean it, and ask it a question.</p>
          <div className={s.actions}><Link className="btn btn-primary btn-lg" href="/register">Start building<ArrowRight size={16} aria-hidden /></Link><Link className="btn btn-lg" href="/academy/courses/introduction-to-data-engineering">Take the first course</Link></div></div>
      </section>
    </main>
    <SiteFooter />
  </div>;
}
