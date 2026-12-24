export type SqlLayer = "BRONZE" | "SILVER" | "GOLD";
export type SqlColumn = { name: string; type?: string; data_type?: string };
export type SqlTable = { name: string; display_name: string; layer: SqlLayer; version: number; row_count?: number | null; column_count?: number | null; columns: SqlColumn[] };
export type SqlResult = {
  id: string; status: "SUCCESS"; duration_ms: number; columns: { name: string; type: string }[]; rows: Record<string, unknown>[];
  returned_rows: number; total_rows_available: number; truncated: boolean; error: string | null;
};
export type SqlAnalysis = {
  validation_status: "VALID" | "INVALID"; valid: boolean; error: string | null;
  referenced_tables: { id: string; name: string; layer: string; row_count: number | null; columns: string[] }[];
  referenced_columns: { table: string; name: string }[]; issues: { code: string; severity: string; message: string }[]; estimated_scanned_rows: number | null;
};
export type HistoryItem = {
  id: string; query_name: string | null; sql_text: string; execution_status: "SUCCESS" | "FAILED" | "RUNNING"; execution_duration_ms: number | null;
  rows_returned: number | null; error_message: string | null; created_at: string;
};
export type SavedQuery = { id: string; name: string; description: string | null; sql_text: string };
export type QueryTab = {
  id: number; sql: string; savedId: string | null; result: SqlResult | null; analysis: SqlAnalysis | null; analysisError: string;
  error: string; ran: string; running: boolean; analyzing: boolean; formatting: boolean; pane: "results" | "analysis";
};
export const newTab = (id: number, sql = "", savedId: string | null = null): QueryTab => ({
  id, sql, savedId, result: null, analysis: null, analysisError: "", error: "", ran: "", running: false, analyzing: false, formatting: false, pane: "results",
});
export const quoteIdentifier = (name: string) => `"${name.replaceAll('"', '""')}"`;
export const previewSql = (name: string) => `SELECT *\nFROM ${quoteIdentifier(name)}\nLIMIT 100`;
