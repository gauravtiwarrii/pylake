"use client";

export type Severity = "BREAKING" | "WARNING" | "INFO";

const STYLES: Record<Severity, { bg: string; text: string; border: string; label: string }> = {
  BREAKING: {
    bg: "color-mix(in srgb, var(--danger) 10%, transparent)",
    text: "var(--danger)",
    border: "color-mix(in srgb, var(--danger) 35%, transparent)",
    label: "Breaking change",
  },
  WARNING: {
    bg: "color-mix(in srgb, var(--warning, #f59e0b) 10%, transparent)",
    text: "var(--warning, #f59e0b)",
    border: "color-mix(in srgb, var(--warning, #f59e0b) 35%, transparent)",
    label: "Warning",
  },
  INFO: {
    bg: "color-mix(in srgb, var(--accent) 10%, transparent)",
    text: "var(--accent)",
    border: "color-mix(in srgb, var(--accent) 35%, transparent)",
    label: "Info",
  },
};

export function SeverityBadge({ severity }: { severity: Severity }) {
  const style = STYLES[severity] ?? STYLES.INFO;
  return (
    <span
      aria-label={`Severity: ${style.label}`}
      style={{ background: style.bg, color: style.text, borderColor: style.border }}
      className="inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
    >
      {severity}
    </span>
  );
}
