"use client";

import { useEffect, useState } from "react";
import { Check, CircleAlert, Info, X } from "lucide-react";

type Toast = { id: number; message: string; tone: "success" | "info" | "danger" };
let sequence = 0;

/** Short confirmation of something the user just did. Errors that need action belong inline instead. */
export function toast(message: string, tone: Toast["tone"] = "success") {
  window.dispatchEvent(new CustomEvent<Toast>("pylake:toast", { detail: { id: ++sequence, message, tone } }));
}

export async function copyText(text: string, what = "Copied") {
  try {
    await navigator.clipboard.writeText(text);
    toast(what);
  } catch {
    toast("The browser blocked clipboard access.", "danger");
  }
}

export function Toaster() {
  const [items, setItems] = useState<Toast[]>([]);
  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const add = (event: Event) => {
      const item = (event as CustomEvent<Toast>).detail;
      setItems((current) => [...current.slice(-2), item]);
      timers.add(setTimeout(() => setItems((current) => current.filter((entry) => entry.id !== item.id)), item.tone === "danger" ? 8000 : 3600));
    };
    window.addEventListener("pylake:toast", add);
    return () => { window.removeEventListener("pylake:toast", add); timers.forEach(clearTimeout); };
  }, []);
  return <div className="toasts" role="status" aria-live="polite">{items.map((item) => <div key={item.id} className="toast" data-tone={item.tone}>
    {item.tone === "danger" ? <CircleAlert size={15} aria-hidden /> : item.tone === "info" ? <Info size={15} aria-hidden /> : <Check size={15} aria-hidden />}<span>{item.message}</span>
    <button type="button" aria-label="Dismiss" onClick={() => setItems((current) => current.filter((entry) => entry.id !== item.id))}><X size={14} /></button>
  </div>)}</div>;
}
