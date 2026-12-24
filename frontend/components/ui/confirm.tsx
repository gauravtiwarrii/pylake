"use client";

import { useCallback, useId, useState, type ReactNode } from "react";
import { StudioDialog } from "@/components/studio-dialog";

type Request = {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  /** When set, the action stays locked until this exact text is typed. */
  typeToConfirm?: string;
};

/**
 * Promise-based replacement for window.confirm.
 * Render `dialog` once in the component and await `confirm({...})` in the handler.
 */
export function useConfirm() {
  const [pending, setPending] = useState<(Request & { resolve: (ok: boolean) => void }) | null>(null);
  const confirm = useCallback((request: Request) => new Promise<boolean>((resolve) => setPending({ ...request, resolve })), []);
  const settle = (ok: boolean) => { pending?.resolve(ok); setPending(null); };
  return { confirm, dialog: pending ? <ConfirmDialog request={pending} settle={settle} /> : null };
}

function ConfirmDialog({ request, settle }: { request: Request; settle: (ok: boolean) => void }) {
  const titleId = useId();
  const [typed, setTyped] = useState("");
  const locked = !!request.typeToConfirm && typed !== request.typeToConfirm;
  return <StudioDialog titleId={titleId} alert onClose={() => settle(false)}>
    <form onSubmit={(event) => { event.preventDefault(); if (!locked) settle(true); }}>
      <div className="dialog-head"><h2 id={titleId}>{request.title}</h2></div>
      <div className="dialog-body">
        <div>{request.body}</div>
        {request.typeToConfirm && <label className="field"><span>Type <code>{request.typeToConfirm}</code> to confirm</span>
          <input className="input" autoFocus value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" /></label>}
      </div>
      <div className="dialog-foot">
        <button type="button" className="btn" autoFocus={!request.typeToConfirm} onClick={() => settle(false)}>{request.cancelLabel ?? "Cancel"}</button>
        <button type="submit" className={request.danger ? "btn btn-danger-fill" : "btn btn-primary"} disabled={locked}>{request.confirmLabel}</button>
      </div>
    </form>
  </StudioDialog>;
}
