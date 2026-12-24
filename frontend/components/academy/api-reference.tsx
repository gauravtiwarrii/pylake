"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { ChevronRight, ExternalLink, Search, SearchX } from "lucide-react";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/feedback";
import { api, API_URL } from "@/lib/api";
import { plural } from "@/lib/format";
import { DocsNav } from "./documentation";
import { root } from "./types";
import s from "./docs.module.css";

type Shape = { type?: string; format?: string; $ref?: string; items?: Shape; anyOf?: Shape[]; allOf?: Shape[]; enum?: string[]; const?: string; properties?: Record<string, Shape>; required?: string[] };
type Operation = {
  summary?: string; tags?: string[];
  parameters?: { name: string; in: string; required?: boolean; schema?: Shape }[];
  requestBody?: { required?: boolean; content?: Record<string, { schema?: Shape }> };
  responses?: Record<string, { description?: string }>;
};
type Schema = { paths: Record<string, Record<string, Operation>>; components?: { schemas?: Record<string, Shape> } };
type Entry = { path: string; method: string; operation: Operation; group: string };

const refName = (ref: string) => ref.split("/").at(-1)!;

/** Short type name for one field, such as "string", "uuid" or "array of string". */
function typeName(shape?: Shape): string {
  if (!shape) return "any";
  if (shape.$ref) return refName(shape.$ref);
  if (shape.anyOf ?? shape.allOf) return [...new Set((shape.anyOf ?? shape.allOf)!.map(typeName))].join(" or ");
  if (shape.const !== undefined) return JSON.stringify(shape.const);
  if (shape.enum) return shape.enum.map((value) => JSON.stringify(value)).join(" or ");
  if (shape.type === "array") return "array of " + typeName(shape.items);
  return shape.format ?? shape.type ?? "any";
}

function Fields({ title, rows }: { title: string; rows: { name: string; type: string; required?: boolean; place?: string }[] }) {
  return <div className={s.fields}><h3>{title}</h3><dl>{rows.map((row) => <div key={row.name}><dt><code>{row.name}</code></dt><dd>{row.type}{row.place && `, in ${row.place}`}{row.required ? ", required" : ""}</dd></div>)}</dl></div>;
}

function Detail({ entry, schema }: { entry: Entry; schema: Schema }) {
  const { operation } = entry;
  const [media, body] = Object.entries(operation.requestBody?.content ?? {})[0] ?? [];
  const shape = body?.schema?.$ref ? schema.components?.schemas?.[refName(body.schema.$ref)] : body?.schema;
  return <div className={s.operationBody}>
    {!!operation.parameters?.length && <Fields title="Parameters" rows={operation.parameters.map((item) => ({ name: item.name, type: typeName(item.schema), place: item.in, required: item.required }))} />}
    {shape?.properties && <Fields title={`Body, ${media}`} rows={Object.entries(shape.properties).map(([name, value]) => ({ name, type: typeName(value), required: shape.required?.includes(name) }))} />}
    <Fields title="Responses" rows={Object.entries(operation.responses ?? {}).map(([code, response]) => ({ name: code, type: response.description ?? "" }))} />
  </div>;
}

export function ApiReference() {
  const [schema, setSchema] = useState<Schema>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState("");
  const [area, setArea] = useState("");
  const [open, setOpen] = useState<string>();
  const query = useDeferredValue(filter.trim().toLowerCase());
  useEffect(() => {
    let live = true;
    void api<Schema>(root + "/reference").then((result) => { if (live) { setSchema(result.data); setError(result.error ?? ""); } });
    return () => { live = false; };
  }, [attempt]);
  const entries = useMemo<Entry[]>(() => Object.entries(schema?.paths ?? {}).flatMap(([path, methods]) => Object.entries(methods).map(([method, operation]) => ({ path, method, operation, group: operation.tags?.[0] ?? "other" }))), [schema]);
  const groups = [...new Set(entries.map((entry) => entry.group))].sort();
  const shown = entries.filter((entry) => (!area || entry.group === area) && `${entry.method} ${entry.path} ${entry.operation.summary}`.toLowerCase().includes(query));
  return <main className={`page ${s.layout} ${s.reference}`}><DocsNav />
    <div className={s.guide}>
      <h1>API reference</h1><p className={s.lead}>Generated from the running server, so it always matches this version. Requests need a signed-in session token unless an operation is public.</p>
      {error ? <ErrorState title="The reference did not load" message={error} onRetry={() => { setError(""); setAttempt(attempt + 1); }} /> : !schema ? <SkeletonRows rows={10} label="Loading API operations" /> : <>
        <div className={s.filters}><div className="search"><Search size={14} aria-hidden /><input className="input" type="search" aria-label="Search operations" placeholder="Search by path or name" value={filter} onChange={(event) => setFilter(event.target.value)} /></div>
          <select className="input" aria-label="Area" value={area} onChange={(event) => setArea(event.target.value)}><option value="">All areas</option>{groups.map((name) => <option key={name} value={name}>{name[0].toUpperCase() + name.slice(1)}</option>)}</select>
          <a className="btn" href={`${API_URL}${root}/reference`} target="_blank" rel="noreferrer">OpenAPI schema<ExternalLink size={13} aria-hidden /></a></div>
        <p className="muted" role="status">{plural(shown.length, "operation")}</p>
        {shown.length ? groups.map((name) => { const list = shown.filter((entry) => entry.group === name); return list.length > 0 && <section key={name} aria-label={name}><h2>{name[0].toUpperCase() + name.slice(1)}</h2><ul className="card list">{list.map((entry) => { const id = `${entry.method} ${entry.path}`; return <li key={id}>
          <button type="button" className={s.operation} aria-expanded={open === id} onClick={() => setOpen(open === id ? undefined : id)}><span className={s.method} data-method={entry.method}>{entry.method.toUpperCase()}</span><code>{entry.path}</code><span className={s.summary}>{entry.operation.summary}</span><ChevronRight size={14} aria-hidden /></button>
          {open === id && <Detail entry={entry} schema={schema} />}</li>; })}</ul></section>; })
          : <EmptyState icon={SearchX} title="No operations match" action={<button type="button" className="btn" onClick={() => { setFilter(""); setArea(""); }}>Clear filters</button>}>Search part of a path, such as pipelines, or a method such as post.</EmptyState>}</>}
    </div>
  </main>;
}
