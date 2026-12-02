import Link from "next/link";

type Props = {
  workspaceId: string; label: string; objective: string;
  context?: Record<string, string | undefined>; sql?: string;
};

export function AutopilotLink({ workspaceId, label, objective, context = {}, sql }: Props) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(context)) if (value) params.set(key, value);
  if (!sql) params.set("goal", objective);
  return <Link className="text-xs font-medium text-[var(--accent)] hover:underline"
    href={`/workspaces/${workspaceId}/autopilot?${params}`}
    onClick={() => { if (sql) sessionStorage.setItem(`pylake:autopilot:${workspaceId}`, objective + "\n" + sql); }}>
    {label}
  </Link>;
}
