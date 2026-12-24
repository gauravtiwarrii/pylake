import { plural } from "@/lib/format";
import type { TrustMetric } from "./types";

const titles: Record<string, string> = {
  completeness: "Completeness", uniqueness: "Uniqueness", validity: "Validity", consistency: "Consistency",
  freshness: "Freshness", schema_stability: "Schema stability", lineage_completeness: "Lineage",
};
export function metricTitle(name: string) {
  const text = name.replaceAll("_", " ");
  return titles[name] ?? text.charAt(0).toUpperCase() + text.slice(1);
}

const hours = (value: number) => value < 1 ? "less than an hour" : value < 48 ? plural(Math.round(value), "hour") : plural(Math.round(value / 24), "day");

/** What a measure found, in words, from the numbers the API recorded. Falls back to the API's own description. */
export function describeMetric(name: string, metric: TrustMetric): string {
  if (name === "freshness" && metric.detail === "No freshness target configured.") return "Set a freshness target below to measure this.";
  if (typeof metric.value !== "object" || metric.value === null) return metric.detail;
  const value = metric.value as Record<string, unknown>;
  const number = (key: string) => typeof value[key] === "number" ? value[key] as number : undefined;
  const measured = metric.status === "MEASURED";

  if (name === "completeness" && measured) {
    const columns = value.column_null_percent;
    const gaps = typeof columns === "object" && columns !== null ? Object.entries(columns as Record<string, number>).filter(([, share]) => share > 0).sort((a, b) => b[1] - a[1]) : [];
    if (!gaps.length) return "Every value is filled in.";
    const worst = gaps.slice(0, 2).map(([column, share]) => `${column} (${share < 0.1 ? "under 0.1" : Number(share.toFixed(1))}%)`).join(" and ");
    return `${plural(gaps.length, "column has", "columns have")} empty values. Most are in ${worst}.`;
  }
  const rows = number("sample_rows"), repeats = number("duplicate_rows");
  if (name === "uniqueness" && measured && rows !== undefined && repeats !== undefined)
    return repeats ? `${repeats.toLocaleString()} of ${plural(rows, "row")} ${repeats === 1 ? "repeats" : "repeat"} another row exactly.` : "No row is repeated.";
  const rules = number("enabled_rules");
  if (name === "validity" && rules !== undefined) {
    if (measured) return `How often values pass your ${plural(rules, "quality rule")}. High severity rules count most.`;
    return rules ? "Your quality rules could not be checked against these rows." : "Add a quality rule below to measure this.";
  }
  if (name === "consistency" && measured) {
    const outliers = number("iqr_outliers") ?? 0, numbers = number("numeric_checked") ?? 0, texts = number("parse_checked") ?? 0, readable = number("parseable") ?? 0;
    return [
      numbers > 0 && (outliers ? `${outliers.toLocaleString()} of ${plural(numbers, "number")} ${outliers === 1 ? "is" : "are"} far from the rest of the column.` : "No number is far from the rest of its column."),
      texts > 0 && (readable < texts ? `${(texts - readable).toLocaleString()} of ${plural(texts, "text value")} could not be read as the number or date the column holds.` : "Numbers and dates stored as text can all be read."),
    ].filter(Boolean).join(" ") || metric.detail;
  }
  const age = number("age_hours"), target = number("target_hours");
  if (name === "freshness" && measured && age !== undefined && target !== undefined)
    return `${age < 1 ? "Less than an hour" : hours(age)} old when measured. Your target is ${hours(target)}.`;
  const seen = number("history_entries"), breaking = number("breaking_changes");
  if (name === "schema_stability" && seen !== undefined) {
    if (!measured) return `Needs two recorded schemas to compare. ${seen ? "One is recorded so far." : "None are recorded yet."}`;
    return breaking ? `${plural(breaking, "column was", "columns were")} dropped or changed type across the last ${seen} schemas.` : `No column was dropped or changed type across the last ${seen} schemas.`;
  }
  if (name === "lineage_completeness" && measured) {
    if (value.has_recorded_edge) return "PyLake knows what this is connected to.";
    return value.raw_ingested_dataset ? "This is an original file, so nothing comes before it." : "No connection to a source or to anything that uses it is recorded.";
  }
  return metric.detail;
}
