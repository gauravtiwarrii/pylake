import type { ReactNode } from "react";
import {
  AlertTriangle, Ban, Check, CircleAlert, CircleDashed, Clock3, Eye, Info, LoaderCircle, Minus, RotateCw, ShieldCheck, Sparkles, type LucideIcon,
} from "lucide-react";

export type Tone = "neutral" | "info" | "live" | "ai" | "success" | "warning" | "danger" | "bronze" | "silver" | "gold";

export function Badge({ tone = "neutral", icon: Icon, children, spin, title }: {
  tone?: Tone; icon?: LucideIcon; children: ReactNode; spin?: boolean; title?: string;
}) {
  return <span className="badge" data-tone={tone} title={title}>{Icon && <Icon size={12} aria-hidden data-spin={spin || undefined} />}{children}</span>;
}

type StatusLook = { label: string; tone: Tone; icon: LucideIcon; spin?: boolean };
const STATUS: Record<string, StatusLook> = {
  SUCCEEDED: { label: "Successful", tone: "success", icon: Check },
  COMPLETED: { label: "Ready", tone: "success", icon: Check },
  ACTIVE: { label: "Active", tone: "success", icon: Check },
  RUNNING: { label: "Running", tone: "live", icon: LoaderCircle, spin: true },
  PROCESSING: { label: "Processing", tone: "live", icon: LoaderCircle, spin: true },
  QUEUED: { label: "Queued", tone: "info", icon: Clock3 },
  PENDING: { label: "Pending", tone: "neutral", icon: Clock3 },
  WAITING_FOR_APPROVAL: { label: "Needs approval", tone: "warning", icon: Clock3 },
  FAILED: { label: "Failed", tone: "danger", icon: CircleAlert },
  CANCELLED: { label: "Cancelled", tone: "neutral", icon: Ban },
  CANCEL_REQUESTED: { label: "Cancelling", tone: "warning", icon: LoaderCircle, spin: true },
  SKIPPED: { label: "Skipped", tone: "neutral", icon: Minus },
  DISABLED: { label: "Disabled", tone: "neutral", icon: Ban },
  DRAFT: { label: "Draft", tone: "warning", icon: CircleDashed },
  PREVIEWED: { label: "Previewed", tone: "info", icon: Eye },
  APPROVED: { label: "Approved", tone: "success", icon: ShieldCheck },
  REJECTED: { label: "Rejected", tone: "neutral", icon: Ban },
  IN_REVIEW: { label: "In review", tone: "info", icon: Clock3 },
  PUBLISHED: { label: "Published", tone: "success", icon: Check },
  OPEN: { label: "Under review", tone: "info", icon: Clock3 },
  UPHELD: { label: "Upheld", tone: "success", icon: Check },
  DENIED: { label: "Denied", tone: "neutral", icon: Ban },
  IDLE: { label: "Not run", tone: "neutral", icon: CircleDashed },
};

export function statusLook(status?: string | null): StatusLook {
  const key = (status ?? "IDLE").toUpperCase();
  return STATUS[key] ?? { label: key.charAt(0) + key.slice(1).toLowerCase().replaceAll("_", " "), tone: "neutral", icon: CircleDashed };
}

/** Status is always an icon and a word, never colour alone. */
export function StatusBadge({ status }: { status?: string | null }) {
  const look = statusLook(status);
  return <Badge tone={look.tone} icon={look.icon} spin={look.spin}>{look.label}</Badge>;
}

const NOTICE_ICON: Partial<Record<Tone, LucideIcon>> = { danger: CircleAlert, warning: AlertTriangle, success: Check, ai: Sparkles };

export function Notice({ tone = "info", children, action, live }: {
  tone?: Tone; children: ReactNode; action?: ReactNode; live?: boolean;
}) {
  const Icon = NOTICE_ICON[tone] ?? Info;
  return <div className="notice" data-tone={tone} role={tone === "danger" ? "alert" : live ? "status" : undefined}>
    <Icon size={15} aria-hidden /><div>{children}</div>{action}
  </div>;
}

export function EmptyState({ icon: Icon, title, children, action, headingLevel = 2 }: {
  icon?: LucideIcon; title: string; children?: ReactNode; action?: ReactNode; headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return <div className="empty">
    {Icon && <Icon size={26} strokeWidth={1.4} aria-hidden />}
    <Heading>{title}</Heading>
    {children && <p>{children}</p>}
    {action && <div className="toolbar">{action}</div>}
  </div>;
}

export function ErrorState({ title = "This did not load", message, onRetry }: { title?: string; message: string; onRetry?: () => void }) {
  return <div className="empty" role="alert">
    <CircleAlert size={26} strokeWidth={1.4} aria-hidden style={{ color: "var(--danger)" }} />
    <strong>{title}</strong>
    <p>{message}</p>
    {onRetry && <div className="toolbar"><button type="button" className="btn" onClick={onRetry}><RotateCw size={14} aria-hidden />Try again</button></div>}
  </div>;
}

/** Placeholder rows shaped like the list they stand in for. */
export function SkeletonRows({ rows = 5, label = "Loading" }: { rows?: number; label?: string }) {
  return <div role="status" aria-label={label} className="list">
    {Array.from({ length: rows }, (_, index) => <div className="row" key={index} style={{ minHeight: 44 }}>
      <span className="skeleton" style={{ width: 16, height: 16 }} />
      <span className="skeleton" style={{ width: `${54 - (index % 3) * 11}%` }} />
      <span className="skeleton" style={{ width: 56, marginLeft: "auto" }} />
    </div>)}
  </div>;
}

export function Spinner({ size = 14 }: { size?: number }) {
  return <LoaderCircle size={size} className="spin" aria-hidden />;
}
