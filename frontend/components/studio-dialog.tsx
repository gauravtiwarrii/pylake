"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

/** Modal on the native dialog element: focus is trapped, Escape closes, and focus returns to the opener. */
export function StudioDialog({ children, titleId, onClose, busy = false, alert = false, width }: {
  children: ReactNode; titleId: string; onClose: () => void; busy?: boolean; alert?: boolean; width?: number;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement as HTMLElement | null;
    dialog?.showModal();
    return () => { dialog?.close(); if (opener?.isConnected) opener.focus(); };
  }, []);
  return <dialog ref={ref} role={alert ? "alertdialog" : undefined} aria-labelledby={titleId} className="dialog"
    style={width ? { "--dialog-width": width + "px" } as CSSProperties : undefined}
    onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
    onPointerDown={(event) => {
      if (busy || event.target !== event.currentTarget) return;
      const box = event.currentTarget.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose();
    }}>
    {children}
  </dialog>;
}
