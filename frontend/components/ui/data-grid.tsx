"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Binary, Braces, CalendarDays, Hash, ToggleLeft, Type, type LucideIcon } from "lucide-react";
import { copyText } from "./toast";

export type GridColumn = { name: string; type?: string | null };
export type Density = "comfortable" | "compact";

const ROW_HEIGHT: Record<Density, number> = { comfortable: 30, compact: 24 };
const OVERSCAN = 12;

function kindOf(type?: string | null): "number" | "date" | "boolean" | "json" | "binary" | "text" {
  const name = (type ?? "").toLowerCase();
  if (/bool/.test(name)) return "boolean";
  if (/date|time/.test(name)) return "date";
  if (/struct|list|map|json|\[/.test(name)) return "json";
  if (/int|float|double|decimal|numeric|real/.test(name)) return "number";
  if (/blob|binary/.test(name)) return "binary";
  return "text";
}
const KIND_ICON: Record<ReturnType<typeof kindOf>, LucideIcon> = { number: Hash, date: CalendarDays, boolean: ToggleLeft, json: Braces, binary: Binary, text: Type };

export function cellText(value: unknown) {
  if (value === null || value === undefined) return "";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function compare(a: unknown, b: unknown) {
  if (a === null || a === undefined) return b === null || b === undefined ? 0 : 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return cellText(a).localeCompare(cellText(b), undefined, { numeric: true });
}

/**
 * Read-only grid for query results and previews.
 * Sticky header and row numbers, resizable and sortable columns, null and type styling, and row windowing
 * so large results stay responsive. Arrow keys move the cell cursor and Ctrl/Cmd+C copies it.
 */
export function DataGrid({ columns, rows, label, density = "comfortable", maxHeight = "100%", sortable = true }: {
  columns: GridColumn[]; rows: unknown[][]; label: string; density?: Density; maxHeight?: string | number; sortable?: boolean;
}) {
  const id = useId();
  const shell = useRef<HTMLDivElement>(null);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [sort, setSort] = useState<{ column: number; down: boolean } | null>(null);
  const [cursor, setCursor] = useState<[number, number] | null>(null);
  const [view, setView] = useState({ top: 0, height: 600 });
  const rowHeight = ROW_HEIGHT[density];

  const ordered = useMemo(() => {
    if (!sort) return rows;
    return [...rows].sort((left, right) => {
      const a = left[sort.column], b = right[sort.column];
      const missing = a === null || a === undefined || b === null || b === undefined;
      return compare(a, b) * (sort.down && !missing ? -1 : 1);
    });
  }, [rows, sort]);

  const initialWidths = useMemo(() => columns.map((column, index) => {
    const longest = rows.slice(0, 40).reduce((length, row) => Math.max(length, cellText(row[index]).length), column.name.length + 4);
    return Math.min(340, Math.max(92, longest * 7.8 + 26));
  }), [columns, rows]);
  const widthOf = (index: number) => widths[columns[index].name] ?? initialWidths[index];

  useEffect(() => {
    const element = shell.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setView((current) => ({ ...current, height: element.clientHeight || 600 })));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const windowed = ordered.length > 120;
  const first = windowed ? Math.max(0, Math.floor(view.top / rowHeight) - OVERSCAN) : 0;
  const last = windowed ? Math.min(ordered.length, Math.ceil((view.top + view.height) / rowHeight) + OVERSCAN) : ordered.length;

  function move(row: number, column: number) {
    const next: [number, number] = [Math.min(ordered.length - 1, Math.max(0, row)), Math.min(columns.length - 1, Math.max(0, column))];
    setCursor(next);
    const element = shell.current;
    if (!element) return;
    const top = next[0] * rowHeight;
    const header = element.querySelector("thead")?.clientHeight ?? 44;
    if (top < element.scrollTop) element.scrollTop = top;
    else if (top + rowHeight + header > element.scrollTop + element.clientHeight) element.scrollTop = top + rowHeight + header - element.clientHeight;
    let left = 52;
    for (let index = 0; index < next[1]; index++) left += widthOf(index);
    if (left - 52 < element.scrollLeft) element.scrollLeft = left - 52;
    else if (left + widthOf(next[1]) > element.scrollLeft + element.clientWidth) element.scrollLeft = left + widthOf(next[1]) - element.clientWidth;
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.target !== shell.current || !ordered.length) return;
    const [row, column] = cursor ?? [0, 0];
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "c") {
      if (cursor && !window.getSelection()?.toString()) { event.preventDefault(); void copyText(cellText(ordered[row][column]), "Cell copied"); }
      return;
    }
    const page = Math.max(1, Math.floor(view.height / rowHeight) - 2);
    const target = {
      ArrowDown: [row + 1, column], ArrowUp: [row - 1, column], ArrowRight: [row, column + 1], ArrowLeft: [row, column - 1],
      PageDown: [row + page, column], PageUp: [row - page, column], Home: [event.ctrlKey ? 0 : row, 0], End: [event.ctrlKey ? ordered.length - 1 : row, columns.length - 1],
    }[event.key];
    if (!target) return;
    event.preventDefault();
    if (cursor) move(target[0], target[1]); else move(0, 0);
  }

  return <div ref={shell} className="grid-shell" style={{ maxHeight }} role="grid" tabIndex={0} aria-label={label}
    aria-rowcount={ordered.length + 1} aria-colcount={columns.length + 1}
    aria-activedescendant={cursor && cursor[0] >= first && cursor[0] < last ? `${id}-${cursor[0]}-${cursor[1]}` : undefined}
    onKeyDown={onKeyDown}
    onScroll={windowed ? (event) => { const top = event.currentTarget.scrollTop; setView((current) => Math.abs(current.top - top) < rowHeight ? current : { ...current, top }); } : undefined}>
    <table role="presentation" className="grid-table" data-density={density} style={{ width: 52 + columns.reduce((sum, _, index) => sum + widthOf(index), 0) }}>
      <colgroup><col style={{ width: 52 }} />{columns.map((column, index) => <col key={index} style={{ width: widthOf(index) }} />)}</colgroup>
      <thead role="rowgroup"><tr role="row" aria-rowindex={1}>
        <th className="grid-index" role="columnheader"><span className="sr-status">Row</span></th>
        {columns.map((column, index) => {
          const Icon = KIND_ICON[kindOf(column.type)];
          const active = sort?.column === index;
          return <th key={index} role="columnheader" aria-colindex={index + 2} aria-sort={active ? (sort.down ? "descending" : "ascending") : undefined}>
            <button type="button" tabIndex={-1} disabled={!sortable} title={`${column.name}${column.type ? ` · ${column.type}` : ""}`}
              onClick={() => { setSort(!active ? { column: index, down: false } : sort.down ? null : { column: index, down: true }); setCursor(null); }}>
              <Icon size={12} aria-hidden style={{ color: "var(--quiet)", flex: "none" }} /><span className="truncate-1">{column.name}</span>
              {active && (sort.down ? <ArrowDown size={12} aria-hidden /> : <ArrowUp size={12} aria-hidden />)}
            </button>
            {column.type && <small className="truncate-1">{column.type}</small>}
            <span className="grid-resize" aria-hidden="true"
              onDoubleClick={() => setWidths((current) => { const next = { ...current }; delete next[column.name]; return next; })}
              onPointerDown={(event) => {
                event.preventDefault();
                const handle = event.currentTarget, start = event.clientX, from = widthOf(index);
                handle.setPointerCapture(event.pointerId);
                const drag = (moved: PointerEvent) => setWidths((current) => ({ ...current, [column.name]: Math.max(64, from + moved.clientX - start) }));
                const stop = () => { handle.removeEventListener("pointermove", drag); handle.removeEventListener("pointerup", stop); };
                handle.addEventListener("pointermove", drag);
                handle.addEventListener("pointerup", stop);
              }} />
          </th>;
        })}
      </tr></thead>
      <tbody role="rowgroup">
        {first > 0 && <tr aria-hidden="true" style={{ height: first * rowHeight }}><td colSpan={columns.length + 1} style={{ border: 0, padding: 0 }} /></tr>}
        {ordered.slice(first, last).map((row, offset) => {
          const at = first + offset;
          return <tr key={at} role="row" aria-rowindex={at + 2} style={windowed ? { height: rowHeight } : undefined}>
            <td className="grid-index" role="rowheader">{at + 1}</td>
            {columns.map((column, index) => {
              const value = row[index];
              const missing = value === null || value === undefined;
              const kind = missing ? "null" : typeof value === "number" || typeof value === "bigint" ? "number" : typeof value === "boolean" ? "boolean" : kindOf(column.type) === "number" ? "number" : "text";
              return <td key={index} id={`${id}-${at}-${index}`} role="gridcell" aria-colindex={index + 2} data-kind={kind}
                data-active={cursor?.[0] === at && cursor[1] === index} title={missing ? "NULL" : cellText(value)}
                onClick={() => setCursor([at, index])} onDoubleClick={() => void copyText(cellText(value), "Cell copied")}>
                {missing ? "null" : value === "" ? <span style={{ color: "var(--quiet)" }}>&quot;&quot;</span> : cellText(value)}
              </td>;
            })}
          </tr>;
        })}
        {last < ordered.length && <tr aria-hidden="true" style={{ height: (ordered.length - last) * rowHeight }}><td colSpan={columns.length + 1} style={{ border: 0, padding: 0 }} /></tr>}
      </tbody>
    </table>
  </div>;
}

export function useDensity() {
  const [density, setDensity] = useState<Density>("comfortable");
  useEffect(() => {
    const timer = setTimeout(() => { if (localStorage.getItem("pylake-density") === "compact") setDensity("compact"); }, 0);
    return () => clearTimeout(timer);
  }, []);
  const update = (next: Density) => { setDensity(next); localStorage.setItem("pylake-density", next); };
  return [density, update] as const;
}

export function DensityToggle({ density, onChange }: { density: Density; onChange: (next: Density) => void }) {
  return <div className="seg" role="group" aria-label="Row density">
    {(["comfortable", "compact"] as const).map((option) => <button key={option} type="button" aria-pressed={density === option} onClick={() => onChange(option)}>{option === "comfortable" ? "Comfortable" : "Compact"}</button>)}
  </div>;
}
