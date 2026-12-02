import { useEffect, useRef, type ReactNode } from "react";

export function StudioDialog({ children, titleId, onClose, busy = false, alert = false }: {
  children: ReactNode; titleId: string; onClose: () => void; busy?: boolean; alert?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} role={alert ? "alertdialog" : undefined} aria-labelledby={titleId}
    className="fixed inset-0 m-auto w-[min(460px,calc(100%-2rem))] max-h-[90dvh] rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-0 text-[var(--foreground)] shadow-[var(--shadow-soft)] backdrop:bg-black/60"
    onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
    onClick={(event) => { if (!busy && event.target === event.currentTarget) { const box = event.currentTarget.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose(); } }}>
    {children}
  </dialog>;
}
