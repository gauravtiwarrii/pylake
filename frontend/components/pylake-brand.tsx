type MarkProps = { size?: number; className?: string; label?: string };
type WordmarkProps = { theme?: "dark" | "light"; className?: string };

export function PyLakeIcon({ size = 32, className, label }: MarkProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" className={className}
      role={label ? "img" : undefined} aria-hidden={label ? undefined : true} aria-label={label}>
      <path d="M20 2 37 13 20 38 3 13Z" fill="#5F548B" />
      <path d="m20 2 5 11H3Z" fill="#D4CFFC" />
      <path d="m20 2 17 11H25Z" fill="#9082C3" />
      <path d="m3 13 12 2 5 23Z" fill="#8276BB" />
      <path d="m15 15 10-2-5 25Z" fill="#B5A7F3" />
      <path d="m25 13 12 0-17 25Z" fill="#51456F" />
      <path d="m3 13 12 2L20 2" stroke="#F2EEFF" strokeOpacity=".62" strokeWidth=".65" />
    </svg>
  );
}

export function PyLakeWordmark({ className }: WordmarkProps) {
  return <span aria-hidden="true" className={`font-semibold tracking-[-0.055em] ${className ?? ""}`}>PyLake</span>;
}

export function PyLakeLogo({ size = 32, className }: WordmarkProps & MarkProps) {
  return (
    <span role="img" aria-label="PyLake" className={`inline-flex items-center gap-2 ${className ?? ""}`}>
      <PyLakeIcon size={size} />
      <PyLakeWordmark className="text-[1.22rem]" />
    </span>
  );
}
