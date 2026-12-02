"use client";
import { useEffect, useRef, type ReactNode } from "react";

export function InspectionDialog({ label, close, children }: { label:string; close:()=>void; children:ReactNode }) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=ref.current;
    const trigger=document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.showModal();
    return ()=>{dialog?.close();trigger?.focus();};
  },[]);
  return <dialog ref={ref} aria-label={label} onCancel={event=>{event.preventDefault();close();}} className="fixed inset-0 m-auto max-h-[92dvh] w-fit max-w-[calc(100vw-24px)] overflow-auto rounded-xl border-0 bg-transparent p-0 text-[var(--foreground)] backdrop:bg-black/65">{children}</dialog>;
}
