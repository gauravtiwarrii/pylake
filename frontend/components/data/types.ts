import { Braces, FileSpreadsheet, FileText, Table2 } from "lucide-react";

export type Dataset = {
  id: string;
  name: string;
  original_filename: string;
  description: string | null;
  file_format: string;
  mime_type: string;
  file_size_bytes: number;
  ingestion_status: "PENDING" | "VALIDATING" | "PROCESSING" | "COMPLETED" | "FAILED";
  ingestion_error: string | null;
  schema_json: Record<string, unknown> | null;
  row_count: number | null;
  column_count: number | null;
  created_at: string;
  updated_at: string;
};
export type DatasetColumn = { name: string; type: string; nullable: boolean };
export type DatasetSchema = { format: string; columns: DatasetColumn[] };
export type DatasetPreview = { columns: DatasetColumn[]; rows: Record<string, unknown>[]; row_count: number; returned_rows: number };
export type ColumnStatistics = {
  data_type: string; null_count: number; null_percentage: number; distinct_count: number; minimum?: unknown; maximum?: unknown; mean?: unknown;
};
export type Profile = {
  row_count: number | null; column_count: number | null; sample_rows?: number; statistics: Record<string, ColumnStatistics>; uncomputed: string[];
};

export function fileIcon(format: string) {
  if (format === "xlsx") return FileSpreadsheet;
  if (format === "json" || format === "ndjson") return Braces;
  if (format === "parquet") return Table2;
  return FileText;
}
