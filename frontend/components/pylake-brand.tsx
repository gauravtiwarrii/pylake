import { useId } from "react";

type MarkProps = { size?: number; className?: string; label?: string };

/** The PyLake mark: a P standing in water. Drawn to match app/icon.svg. */
export function PyLakeIcon({ size = 32, className, label }: MarkProps) {
  const gradient = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" className={className}
      role={label ? "img" : undefined} aria-hidden={label ? undefined : true} aria-label={label}>
      <defs>
        <linearGradient id={gradient} x1="7" x2="56" y1="8" y2="56" gradientUnits="userSpaceOnUse">
          <stop stopColor="#12C8ED" /><stop offset=".48" stopColor="#168BFF" /><stop offset="1" stopColor="#773BFF" />
        </linearGradient>
      </defs>
      <path d="M12 52V11h22a15 15 0 1 1 0 30H18" stroke={`url(#${gradient})`} strokeLinecap="round" strokeLinejoin="round" strokeWidth="8" />
      <path d="M9 46c7-8 14-9 22-5s15 3 24-4M9 55c7-7 14-8 22-4s15 2 24-4" stroke={`url(#${gradient})`} strokeLinecap="round" strokeWidth="4" />
    </svg>
  );
}

export function PyLakeWordmark({ className }: { className?: string }) {
  return <span aria-hidden="true" className={className} style={{ fontWeight: 620, letterSpacing: "-0.04em" }}>PyLake</span>;
}

export function PyLakeLogo({ size = 28, className }: MarkProps) {
  return (
    <span role="img" aria-label="PyLake" className={`inline-flex items-center gap-2 ${className ?? ""}`} style={{ fontSize: Math.round(size * 0.62) }}>
      <PyLakeIcon size={size} />
      <PyLakeWordmark />
    </span>
  );
}
