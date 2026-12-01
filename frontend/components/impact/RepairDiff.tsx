"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export type Repair = {
  type: string;
  record_id: string;
  before: string;
  after: string;
  status: string;
  validated_read_only: boolean;
};

export function RepairDiff({ repair }: { repair: Repair }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");

  async function copyDraft(): Promise<void> {
    try {
      await navigator.clipboard.writeText(repair.after);
      setCopied(true);
      setCopyError("");
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopyError("Could not copy. Select the text and copy it manually.");
    }
  }

  return (
    <article aria-label="Draft SQL repair" className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="rounded-full border border-[var(--border)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide" aria-label={`Repair status: ${repair.status}`}>{repair.status}</span>
        {repair.validated_read_only && <span className="rounded-full border border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] bg-[var(--accent-soft)] px-2.5 py-1 text-[10px] text-[var(--accent)]">Read-only validated</span>}
        <p className="ml-auto text-[11px] text-[var(--muted)]">Draft only - not applied</p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div><p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Before</p><pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 font-mono text-xs leading-5">{repair.before}</pre></div>
        <div><p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--accent)]">After (draft)</p><pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] bg-[var(--surface)] p-3 font-mono text-xs leading-5">{repair.after}</pre></div>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button type="button" onClick={() => void copyDraft()} className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-xs hover:bg-[var(--surface-hover)]" aria-label="Copy draft SQL to clipboard">
          {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}{copied ? "Copied" : "Copy draft SQL"}
        </button>
        {copyError && <p role="alert" className="text-xs text-[var(--danger)]">{copyError}</p>}
      </div>
    </article>
  );
}
