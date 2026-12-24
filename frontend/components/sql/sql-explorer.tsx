"use client";

import { useState } from "react";
import { ChevronRight, CircleAlert, CircleCheck, Pencil, Play, Plus, Search, Trash2 } from "lucide-react";
import { EmptyState, SkeletonRows } from "@/components/ui/feedback";
import { LayerGlyph } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import { formatDuration, plural, timeAgo } from "@/lib/format";
import type { HistoryItem, SavedQuery, SqlLayer, SqlTable } from "./types";
import s from "./sql.module.css";

export type ExplorerPanel = "tables" | "saved" | "history";

export function SqlExplorer({ panel, onPanel, loading, tables, saved, history, activeSavedId, canSave, onInsert, onPreview, onOpenSaved, onRename, onOpenHistory, onDelete }: {
  panel: ExplorerPanel; onPanel: (panel: ExplorerPanel) => void; loading: boolean; tables: SqlTable[]; saved: SavedQuery[]; history: HistoryItem[]; activeSavedId: string | null; canSave: boolean;
  onInsert: (table: SqlTable, column?: string) => void; onPreview: (table: SqlTable) => void; onOpenSaved: (query: SavedQuery) => void; onRename: (query: SavedQuery) => void;
  onOpenHistory: (item: HistoryItem) => void; onDelete: (kind: "saved" | "history", id: string, label: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [layer, setLayer] = useState<SqlLayer | "">("");
  const [status, setStatus] = useState("");
  const needle = search.trim().toLowerCase();
  const has = (...values: (string | null | undefined)[]) => !needle || values.some((value) => value?.toLowerCase().includes(needle));
  const shownTables = tables.filter((table) => (!layer || table.layer === layer) && (!needle || table.display_name.toLowerCase().includes(needle) || table.name.includes(needle) || table.columns.some((column) => column.name.toLowerCase().includes(needle))));
  const shownSaved = saved.filter((item) => has(item.name, item.description, item.sql_text));
  const shownHistory = history.filter((item) => (!status || item.execution_status === status) && has(item.query_name, item.sql_text));
  const nothing = (title: string, body: string) => <EmptyState headingLevel={3} title={title}>{body}</EmptyState>;

  return <div className={s.explorer}>
    <Tabs id="sql-explorer" label="SQL explorer" value={panel} onChange={(next) => { onPanel(next); setSearch(""); }} tabs={[{ value: "tables", label: "Tables" }, { value: "saved", label: "Saved" }, { value: "history", label: "History" }]} />
    <div className={s.filter}>
      <div className="search"><Search size={14} aria-hidden /><input className="input input-sm" type="search" value={search} onChange={(event) => setSearch(event.target.value)} aria-label={`Search ${panel}`} placeholder={panel === "tables" ? "Tables and columns" : panel === "saved" ? "Saved queries" : "Past queries"} /></div>
      {panel === "tables" && <select className="input input-sm" aria-label="Filter tables by layer" value={layer} onChange={(event) => setLayer(event.target.value as SqlLayer | "")}><option value="">All</option><option value="BRONZE">Bronze</option><option value="SILVER">Silver</option><option value="GOLD">Gold</option></select>}
      {panel === "history" && <select className="input input-sm" aria-label="Filter history by result" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All</option><option value="SUCCESS">Succeeded</option><option value="FAILED">Failed</option></select>}
    </div>
    <div className={s.items} role="tabpanel" id="sql-explorer-panel" aria-labelledby={`sql-explorer-${panel}`}>
      {loading ? <SkeletonRows rows={7} label="Loading" />
        : panel === "tables" ? shownTables.length ? shownTables.map((table) => <details key={table.name} className={s.table} open={(!!needle && table.columns.some((column) => column.name.toLowerCase().includes(needle))) || undefined}>
          <summary title={`${table.display_name}, version ${table.version}`}><ChevronRight size={13} aria-hidden /><LayerGlyph layer={table.layer} /><span>{table.name}</span><small>{table.row_count?.toLocaleString() ?? ""}</small></summary>
          <div className={s.actions}><button type="button" className="btn btn-sm" onClick={() => onPreview(table)}><Play size={12} aria-hidden />First 100 rows</button><button type="button" className="btn btn-sm btn-ghost" onClick={() => onInsert(table)} aria-label={`Insert ${table.name}`}><Plus size={12} aria-hidden />Insert name</button></div>
          <ul>{table.columns.map((column) => <li key={column.name}><button type="button" onClick={() => onInsert(table, column.name)} title={`Insert ${column.name}`}><span>{column.name}</span><small>{column.type ?? column.data_type ?? ""}</small></button></li>)}</ul>
        </details>) : tables.length ? nothing("No tables match", "Try another name or layer.") : nothing("Nothing to query yet", "Tables appear here once data is cleaned into Silver, or uploaded as Parquet.")
        : panel === "saved" ? shownSaved.length ? <ul className="list">{shownSaved.map((item) => <li key={item.id} className={s.entry} data-selected={item.id === activeSavedId || undefined}>
          <button type="button" onClick={() => onOpenSaved(item)}><strong>{item.name}</strong>{item.description && <span>{item.description}</span>}<code>{item.sql_text}</code></button>
          {canSave && <div><button type="button" className="btn btn-icon btn-sm btn-ghost" aria-label={`Rename ${item.name}`} title="Rename" onClick={() => onRename(item)}><Pencil size={13} aria-hidden /></button>
            <button type="button" className="btn btn-icon btn-sm btn-ghost" aria-label={`Delete saved query ${item.name}`} title="Delete" onClick={() => onDelete("saved", item.id, item.name)}><Trash2 size={13} aria-hidden /></button></div>}</li>)}</ul>
          : saved.length ? nothing("No saved queries match", "Try another name.") : nothing("No saved queries", "Save a query to reuse it. Saved queries are private to you.")
        : shownHistory.length ? <><ul className="list">{shownHistory.map((item) => <li key={item.id} className={s.entry}>
          <button type="button" onClick={() => onOpenHistory(item)}><strong>{item.execution_status === "FAILED" ? <CircleAlert size={13} color="var(--danger)" aria-label="Failed" /> : <CircleCheck size={13} color="var(--success)" aria-label="Succeeded" />}{item.query_name === "ask" ? "From Ask Lakehouse" : item.query_name || timeAgo(item.created_at)}<small>{item.execution_duration_ms === null ? "" : formatDuration(item.execution_duration_ms)}</small></strong>
            <code>{item.sql_text}</code>{item.error_message ? <em>{item.error_message}</em> : <span>{item.query_name ? `${timeAgo(item.created_at)}, ` : ""}{item.rows_returned === null ? "" : plural(item.rows_returned, "row")}</span>}</button>
          <div><button type="button" className="btn btn-icon btn-sm btn-ghost" aria-label="Delete query history entry" title="Delete" onClick={() => onDelete("history", item.id, item.query_name && item.query_name !== "ask" ? item.query_name : "this history entry")}><Trash2 size={13} aria-hidden /></button></div></li>)}</ul>
          {history.length >= 100 && <p className="section-note card-pad">Showing your latest 100 runs.</p>}</>
          : history.length ? nothing("No runs match", "Clear the search or filter.") : nothing("No runs yet", "Queries you run are listed here with their timing.")}
    </div>
  </div>;
}
