import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Context } from "./types";

export type Resource = { kind: "table" | "dataset" | "pipeline" | "catalog asset"; id: string };

/** The most specific thing the current page is about. */
export function resourceOf(context: Context): Resource | null {
  if (context.table_id) return { kind: "table", id: context.table_id };
  if (context.dataset_id) return { kind: "dataset", id: context.dataset_id };
  if (context.pipeline_id) return { kind: "pipeline", id: context.pipeline_id };
  if (context.catalog_asset_id) return { kind: "catalog asset", id: context.catalog_asset_id };
  return null;
}

const paths: Record<Resource["kind"], string> = { table: "lakehouse/tables", dataset: "datasets", pipeline: "pipelines", "catalog asset": "catalog" };

/** Names the resource so people see "orders", never an ID. */
export function useResourceName(workspaceId: string, kind?: Resource["kind"], id?: string) {
  const [known, setKnown] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    if (!kind || !id) return;
    let active = true;
    void api<{ name?: string; pipeline?: { name: string }; asset?: { name: string }; table?: { name: string } }>(`/api/v1/workspaces/${workspaceId}/${paths[kind]}/${id}`).then(({ data }) => {
      const name = data?.name ?? data?.pipeline?.name ?? data?.asset?.name ?? data?.table?.name;
      if (active && name) setKnown({ id, name });
    });
    return () => { active = false; };
  }, [workspaceId, kind, id]);
  return known && known.id === id ? known.name : "";
}
