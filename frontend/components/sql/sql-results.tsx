"use client";

import { ChevronDown, ChevronUp, CircleAlert, CircleCheck, Copy, Download, Sparkles, Table2 } from "lucide-react";
import { DataGrid, DensityToggle, useDensity } from "@/components/ui/data-grid";
import { Badge, EmptyState } from "@/components/ui/feedback";
import { Tabs } from "@/components/ui/tabs";
import { copyText } from "@/components/ui/toast";
import { formatDuration, plural } from "@/lib/format";
import { saveFile, toCsv, toTsv } from "./export";
import type { QueryTab } from "./types";
import s from "./sql.module.css";

export function SqlResults({ tab, name, expanded, onExpand, onPane, onFix }: {
  tab: QueryTab; name: string; expanded: boolean; onExpand: () => void; onPane: (pane: QueryTab["pane"]) => void; onFix: () => void;
}) {
  const { result, analysis } = tab;
  const [density, setDensity] = useDensity();
  return <section className={s.results} aria-label="Query output">
    <div className={s.outputbar}>
      <Tabs id="sql-output" label="Query output" value={tab.pane} onChange={onPane} tabs={[{ value: "results", label: "Results", count: result ? result.returned_rows.toLocaleString() : undefined }, { value: "analysis", label: "Analysis", count: analysis ? analysis.issues.length : undefined }]} />
      <div className="toolbar" style={{ gap: 4 }}>
        {tab.pane === "results" && result && !tab.error && <><span className="section-note">{formatDuration(result.duration_ms)}{result.truncated ? `, first ${result.returned_rows.toLocaleString()} rows shown` : ""}</span>
          <span className={s.wide}><DensityToggle density={density} onChange={setDensity} /></span>
          <button type="button" className="btn btn-sm btn-ghost" disabled={!result.rows.length} onClick={() => void copyText(toTsv(result), "Results copied")}><Copy size={13} aria-hidden />Copy</button>
          <button type="button" className="btn btn-sm btn-ghost" disabled={!result.columns.length} onClick={() => saveFile(`${name.replaceAll(/[^\w-]+/g, "-").toLowerCase() || "query"}.csv`, toCsv(result))}><Download size={13} aria-hidden />CSV</button></>}
        <button type="button" className="btn btn-icon btn-sm btn-ghost" aria-pressed={expanded} aria-label={expanded ? "Show editor" : "Expand results"} title={expanded ? "Show editor" : "Expand results"} onClick={onExpand}>{expanded ? <ChevronDown size={15} aria-hidden /> : <ChevronUp size={15} aria-hidden />}</button>
      </div>
    </div>
    <div className={s.output} role="tabpanel" id="sql-output-panel" aria-labelledby={`sql-output-${tab.pane}`}>
      {tab.pane === "analysis" ? tab.analysisError ? <Failure title="The query could not be analyzed" message={tab.analysisError} /> : tab.analyzing ? <Waiting text="Checking the query" /> : !analysis
          ? <EmptyState headingLevel={2} title="Check a query before running it">Analyze validates the SQL, lists the tables it reads and estimates how many rows it scans. It does not run anything.</EmptyState>
          : !analysis.valid ? <Failure title="This query would be rejected" message={analysis.error ?? "It did not pass read-only validation."} onFix={onFix} />
          : <div className={s.analysis}>
            <dl className="dl"><div><dt>Validation</dt><dd><Badge tone="success" icon={CircleCheck}>Valid</Badge></dd></div><div><dt>Rows scanned, estimated</dt><dd>{analysis.estimated_scanned_rows?.toLocaleString() ?? "Unknown"}</dd></div>
              <div><dt>Tables read</dt><dd>{[...new Set(analysis.referenced_tables.map((table) => table.name))].join(", ") || "None"}</dd></div>
              <div><dt>Columns read</dt><dd>{[...new Set(analysis.referenced_columns.map((column) => column.name))].join(", ") || "None"}</dd></div></dl>
            <div><h2 className="section-title">{analysis.issues.length ? plural(analysis.issues.length, "suggestion") : "No suggestions"}</h2>{analysis.issues.length ? <ul className="list">{analysis.issues.map((issue) => <li key={issue.code} style={{ padding: "8px 0" }}>{issue.message}</li>)}</ul> : <p className="muted">Nothing stands out in this query.</p>}</div>
          </div>
        : tab.running ? <Waiting text="Running query" />
        : tab.error ? <Failure title="The query failed" message={tab.error} onFix={onFix} />
        : !result ? <EmptyState headingLevel={2} icon={Table2} title="Run a query to see its results"><span className="toolbar" style={{ justifyContent: "center", gap: 4 }}><kbd className="kbd">Ctrl</kbd><kbd className="kbd">Enter</kbd> runs the query, or just the selected text.</span></EmptyState>
        : !result.rows.length ? <EmptyState headingLevel={2} title="No rows matched">The query ran in {formatDuration(result.duration_ms)} and returned nothing.</EmptyState>
        : <DataGrid key={result.id} label="Query results" density={density} columns={result.columns} rows={result.rows.map((row) => result.columns.map((column) => row[column.name]))} />}
    </div>
  </section>;
}

function Waiting({ text }: { text: string }) {
  return <div className={s.waiting} role="status"><div className="progress" data-indeterminate><i /></div><span>{text}</span></div>;
}

/** DuckDB repeats the statement under a caret. The editor already shows it, so keep the reason and the line. */
const readable = (message: string) => message.replace(/\s*\n*\s*\^\s*$/, "").replace(/\s+(LINE \d+:)/, "\n\n$1").trim();

function Failure({ title, message, onFix }: { title: string; message: string; onFix?: () => void }) {
  return <div className={s.failure} role="alert"><CircleAlert size={17} aria-hidden /><div><strong>{title}</strong><pre>{readable(message)}</pre>{onFix && <button type="button" className="btn btn-sm btn-ai" onClick={onFix}><Sparkles size={13} aria-hidden />Fix with Copilot</button>}</div></div>;
}
