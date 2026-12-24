/** The API sends UTC timestamps, sometimes without an offset. Without this they would be read as local time. */
export function parseDate(value: string) {
  return new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) || !value.includes("T") ? value : value + "Z");
}

export function formatDateTime(value: string) {
  return parseDate(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function formatDate(value: string) {
  return parseDate(value).toLocaleDateString(undefined, { dateStyle: "medium" });
}

const STEPS: [Intl.RelativeTimeFormatUnit, number][] = [["day", 86400], ["hour", 3600], ["minute", 60]];
export function timeAgo(value: string, now = Date.now()) {
  const seconds = Math.round((parseDate(value).getTime() - now) / 1000);
  if (Math.abs(seconds) > 30 * 86400) return formatDate(value);
  for (const [unit, size] of STEPS) {
    if (Math.abs(seconds) >= size) return new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }).format(Math.round(seconds / size), unit);
  }
  return "just now";
}

export function formatBytes(bytes: number) {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes, unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
  return `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })} ${units[unit]}`;
}

export function formatDuration(ms: number | null | undefined) {
  if (ms === null || ms === undefined) return "–";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s`;
}

export function plural(count: number, one: string, many = one + "s") {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

/** Whole numbers in full, decimals to two places. */
export function formatNumber(value: number) {
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}
