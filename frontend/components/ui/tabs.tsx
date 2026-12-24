"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/** Tab strip with arrow-key movement. Pair each tab with a panel that has id `${id}-panel`. */
export function Tabs<T extends string>({ id, label, tabs, value, onChange }: {
  id: string; label: string; value: T; onChange: (next: T) => void;
  tabs: { value: T; label: string; icon?: LucideIcon; count?: ReactNode }[];
}) {
  return <div role="tablist" aria-label={label} className="tabs" onKeyDown={(event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const at = tabs.findIndex((tab) => tab.value === value);
    const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (at + (step ?? 0) + tabs.length) % tabs.length;
    onChange(tabs[next].value);
    document.getElementById(`${id}-${tabs[next].value}`)?.focus();
  }}>
    {tabs.map((tab) => <button key={tab.value} type="button" role="tab" id={`${id}-${tab.value}`} aria-selected={tab.value === value} aria-controls={`${id}-panel`} tabIndex={tab.value === value ? 0 : -1} onClick={() => onChange(tab.value)}>
      {tab.icon && <tab.icon size={14} aria-hidden />}{tab.label}{tab.count !== undefined && <span className="muted">{tab.count}</span>}</button>)}
  </div>;
}
