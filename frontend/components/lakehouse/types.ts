export type Layer = "BRONZE" | "SILVER" | "GOLD";
export type WritableLayer = Exclude<Layer, "BRONZE">;
export type LakeTable = { id: string; name: string; description: string | null; current_layer: Layer; created_at: string; updated_at: string };
export type LakeColumn = { name: string; type: string; nullable?: boolean };
export type Version = {
  id: string; dataset_id: string; version_number: number; layer: Layer; file_format: string; row_count: number | null; column_count: number | null;
  file_size_bytes: number; schema_json: { columns?: LakeColumn[]; partition_columns?: string[] } | null; created_at: string; status: string;
};
export type Quality = {
  version_id: string; version_number: number; row_count: number; column_count: number; duplicate_rows: number;
  null_counts: Record<string, number>; empty_columns: string[];
};
export type StorageUsage = { total_bytes: number; total_objects: number; by_layer: Partial<Record<Layer, { bytes: number; objects: number }>> };

export const layerName: Record<Layer, string> = { BRONZE: "Bronze", SILVER: "Silver", GOLD: "Gold" };
