import Link from "next/link";
import { CircuitBoard } from "lucide-react";

type Props = {
  workspaceId: string; label: string; objective: string;
  context?: Record<string, string | undefined>; sql?: string; className?: string;
};

export function AutopilotLink({ workspaceId, label, objective, context = {}, sql, className = "btn btn-ai" }: Props) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(context)) if (value) params.set(key, value);
  if (!sql) params.set("goal", objective);
  return <Link className={className}
    href={`/workspaces/${workspaceId}/autopilot?${params}`}
    onClick={() => { if (sql) sessionStorage.setItem(`pylake:autopilot:${workspaceId}`, objective + "\n" + sql); }}>
    <CircuitBoard size={14} aria-hidden />{label}
  </Link>;
}
