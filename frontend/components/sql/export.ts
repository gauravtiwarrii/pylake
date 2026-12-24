import { cellText } from "@/components/ui/data-grid";

type Table = { columns: { name: string }[]; rows: Record<string, unknown>[] };

/** Text cells that a spreadsheet would run as a formula are prefixed so they open as text. */
export function csvCell(value: unknown) {
  let text = cellText(value);
  if (typeof value === "string" && /^[\t\r=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function toCsv({ columns, rows }: Table) {
  return [columns.map((column) => csvCell(column.name)).join(","), ...rows.map((row) => columns.map((column) => csvCell(row[column.name])).join(","))].join("\r\n");
}

export function toTsv({ columns, rows }: Table) {
  const clean = (value: unknown) => cellText(value).replaceAll(/[\t\r\n]+/g, " ");
  return [columns.map((column) => clean(column.name)).join("\t"), ...rows.map((row) => columns.map((column) => clean(row[column.name])).join("\t"))].join("\n");
}

export function saveFile(name: string, text: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob(["\uFEFF", text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
