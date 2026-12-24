"use client";

import Link from "next/link";
import { Download, FolderPlus, Table2 } from "lucide-react";
import { Notice } from "@/components/ui/feedback";
import { API_URL } from "@/lib/api";
import { root, type Progress } from "./types";
import { useAction } from "./use-learning";

/** The receiving course uses a file the learner uploads themselves, so its lessons link to that workspace. */
export function ReceivingWorkspace({ progress, base, reload }: { progress?: Progress; base: string; reload: () => Promise<void> }) {
  const { run, pending, error } = useAction(reload);
  return <div style={{ display: "grid", gap: 10 }}><div className="toolbar">
    <a className="btn" href={`${API_URL}${root}/datasets/orders.csv`}><Download size={14} aria-hidden />Download orders.csv</a>
    {progress && (progress.workspace_id
      ? <Link className="btn btn-primary" href={`/workspaces/${progress.workspace_id}/data`}><Table2 size={14} aria-hidden />Open Data Explorer</Link>
      : <button type="button" className="btn btn-primary" disabled={pending} onClick={() => void run(base + "/receiving-workspace")}><FolderPlus size={14} aria-hidden />Create receiving workspace</button>)}
  </div>{error && <Notice tone="danger">{error}</Notice>}</div>;
}
