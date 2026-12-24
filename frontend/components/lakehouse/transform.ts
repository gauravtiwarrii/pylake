import type { LakeColumn } from "./types";

export const transformLabels = {
  deduplicate: "Remove duplicate rows",
  filter: "Keep rows that match",
  fill_null: "Fill empty values",
  cast: "Change a column's type",
  rename: "Rename a column",
  calculated: "Add a calculated column",
  select: "Keep only some columns",
  drop: "Remove columns",
  sort: "Sort rows",
  normalize_names: "Tidy column names",
} as const;
export type TransformType = keyof typeof transformLabels;

export type TransformDraft = {
  operation: TransformType; columns: string[]; column: string; newName: string; castType: string;
  filterOperator: string; value: string; calculatedOperator: string; operand: string; descending: boolean;
};
export const emptyDraft: TransformDraft = {
  operation: "deduplicate", columns: [], column: "", newName: "", castType: "string",
  filterOperator: "eq", value: "", calculatedOperator: "add", operand: "", descending: false,
};

/** Typed text has to reach the API as the column's own type. */
function typedValue(text: string, type: string, what: string): { value?: string | number | boolean; error?: string } {
  const kind = type.toLowerCase();
  if (/^(u?int|i\d+|u\d+)/.test(kind)) {
    const value = Number(text);
    return text.trim() && Number.isInteger(value) ? { value } : { error: `Enter a whole number for the ${what}.` };
  }
  if (/^(float|decimal|double|f\d+)/.test(kind)) {
    const value = Number(text);
    return text.trim() && Number.isFinite(value) ? { value } : { error: `Enter a number for the ${what}.` };
  }
  if (kind.includes("bool")) return ["true", "false"].includes(text.toLowerCase()) ? { value: text.toLowerCase() === "true" } : { error: `Enter true or false for the ${what}.` };
  return { value: text };
}

/** Turns the form into the configuration the transform endpoint validates, or says what is missing. */
export function buildTransform(draft: TransformDraft, columns: LakeColumn[]): { configuration?: Record<string, unknown>; error?: string } {
  const known = new Set(columns.map((column) => column.name));
  const chosen = draft.columns.filter((name) => known.has(name));
  const column = columns.find((item) => item.name === draft.column);
  const name = draft.newName.trim();
  switch (draft.operation) {
    case "deduplicate": return { configuration: chosen.length ? { columns: chosen } : {} };
    case "normalize_names": return { configuration: {} };
    case "drop":
      if (chosen.length && chosen.length === known.size) return { error: "Keep at least one column." };
      return chosen.length ? { configuration: { columns: chosen } } : { error: "Choose the columns to remove." };
    case "select": return chosen.length ? { configuration: { columns: chosen } } : { error: "Choose the columns to keep." };
    case "sort": return chosen.length ? { configuration: { columns: chosen, descending: draft.descending } } : { error: "Choose the columns to sort by." };
    case "rename":
      if (!column || !name) return { error: "Choose a column and enter its new name." };
      if (known.has(name) && name !== column.name) return { error: "That column name already exists." };
      return { configuration: { mapping: { [column.name]: name } } };
    case "cast": return column ? { configuration: { columns: { [column.name]: draft.castType } } } : { error: "Choose a column to change." };
    case "filter": {
      if (!column || !draft.value.trim()) return { error: "Choose a column and enter a value to match." };
      const { value, error } = typedValue(draft.value, column.type, "filter value");
      return error ? { error } : { configuration: { expression: { column: column.name, operator: draft.filterOperator, value } } };
    }
    case "fill_null": {
      if (!column) return { error: "Choose a column to fill." };
      const { value, error } = typedValue(draft.value, column.type, "replacement value");
      return error ? { error } : { configuration: { columns: [column.name], value } };
    }
    case "calculated": {
      const operand = Number(draft.operand);
      if (!name || !column || !draft.operand.trim() || !Number.isFinite(operand)) return { error: "Enter a new column name, a source column and a number." };
      if (known.has(name)) return { error: "That column name already exists." };
      return { configuration: { name, source_column: column.name, operator: draft.calculatedOperator, operand } };
    }
  }
}
