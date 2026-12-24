"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export type MenuEntry =
  | { kind?: "item"; label: string; icon?: LucideIcon; onSelect: () => void; danger?: boolean; disabled?: boolean; checked?: boolean }
  | { kind: "label"; label: string }
  | { kind: "separator" };

/** Button that opens a keyboard-navigable action menu. */
export function Menu({ label, trigger, items, align = "right", side = "bottom", className = "btn btn-icon btn-ghost" }: {
  label: string; trigger: ReactNode; items: MenuEntry[]; align?: "left" | "right"; side?: "top" | "bottom"; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLButtonElement>("[role^=menuitem]:not(:disabled)")?.focus();
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  const close = () => { setOpen(false); button.current?.focus(); };
  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") { event.stopPropagation(); close(); return; }
    if (event.key === "Tab") { setOpen(false); return; }
    const step = { ArrowDown: 1, ArrowUp: -1, Home: 0, End: 0 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const options = [...(root.current?.querySelectorAll<HTMLButtonElement>("[role^=menuitem]:not(:disabled)") ?? [])];
    const at = options.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1 : (at + step + options.length) % options.length;
    options[next]?.focus();
  }
  return <div ref={root} style={{ position: "relative", display: "inline-flex" }}>
    <button ref={button} type="button" className={className} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={label} title={label} onClick={() => setOpen(!open)}>{trigger}</button>
    {open && <div id={id} role="menu" aria-label={label} className="menu" style={{ [side === "top" ? "bottom" : "top"]: "calc(100% + 6px)", [align]: 0 }} onKeyDown={onKeyDown}>
      {items.map((item, index) => item.kind === "separator" ? <hr key={index} />
        : item.kind === "label" ? <div key={index} className="menu-label" role="presentation">{item.label}</div>
        : <button key={index} type="button" role={item.checked === undefined ? "menuitem" : "menuitemradio"} aria-checked={item.checked} tabIndex={-1} className="menu-item" data-tone={item.danger ? "danger" : undefined} disabled={item.disabled} onClick={() => { close(); item.onSelect(); }}>
          {item.icon && <item.icon size={15} aria-hidden />}<span>{item.label}</span>{item.checked && <span aria-hidden style={{ marginLeft: "auto", color: "var(--accent-strong)" }}>●</span>}
        </button>)}
    </div>}
  </div>;
}
