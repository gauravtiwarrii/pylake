"use client";

import { createElement, useEffect, useRef, useState } from "react";
import { CloudUpload, X } from "lucide-react";
import { api, API_URL, describeHttpError, sessionToken } from "@/lib/api";
import { formatBytes } from "@/lib/format";
import { StudioDialog } from "@/components/studio-dialog";
import { Notice } from "@/components/ui/feedback";
import { fileIcon, type Dataset } from "./types";

type UploadConfig = { direct_upload: boolean; max_upload_size_bytes: number };
type UploadUrlResponse = { dataset_id: string; upload_url: string; method: string; headers: Record<string, string>; expires_in: number };
const EXTENSIONS = [".csv", ".json", ".ndjson", ".parquet", ".xlsx"];
const STORAGE_REJECTED = "Upload storage rejected the request. An operator needs to check the bucket's CORS settings.";

export function UploadDialog({ workspaceId, initialFile, close, uploaded }: {
  workspaceId: string; initialFile?: File | null; close: () => void; uploaded: (dataset?: Dataset) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [config, setConfig] = useState<UploadConfig | null>(null);
  const [file, setFile] = useState<File | null>(initialFile ?? null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [failure, setFailure] = useState("");
  const base = `/api/v1/workspaces/${workspaceId}/datasets`;
  const maxBytes = config?.max_upload_size_bytes ?? 100 * 1024 * 1024;
  const limit = `${Math.round(maxBytes / (1024 * 1024))} MB`;

  useEffect(() => {
    let live = true;
    void api<UploadConfig>(`${base}/upload-config`).then((result) => { if (live && result.data) setConfig(result.data); });
    return () => { live = false; };
  }, [base]);

  function problemWith(candidate: File) {
    if (!EXTENSIONS.some((extension) => candidate.name.toLowerCase().endsWith(extension))) return "Choose a CSV, JSON, NDJSON, Parquet or XLSX file.";
    if (candidate.size === 0) return "This file is empty.";
    if (candidate.size > maxBytes) return `This file is larger than the ${limit} limit.`;
    return "";
  }
  const problem = file ? problemWith(file) : "";
  const choose = (next?: File) => { if (next) { setFile(next); setFailure(""); } };
  const fail = (message: string) => { setProgress(null); setFailure(message); };

  function start() {
    if (!file || problem) return;
    setFailure("");
    setProgress(0);
    if (config?.direct_upload) void uploadDirect(file);
    else void uploadMultipart(file);
  }

  /** Presigned upload: request a URL, PUT the file to storage, then ask the API to ingest it. */
  async function uploadDirect(source: File) {
    const target = await api<UploadUrlResponse>(`${base}/upload-url`, {
      method: "POST",
      body: JSON.stringify({ filename: source.name, size_bytes: source.size, content_type: source.type || "application/octet-stream" }),
    });
    if (!target.data) return fail(target.error ?? "Could not obtain an upload URL.");
    const { dataset_id, upload_url, headers } = target.data;
    const stored = await new Promise<string>((resolve) => {
      const request = new XMLHttpRequest();
      request.open("PUT", upload_url);
      Object.entries(headers).forEach(([name, value]) => request.setRequestHeader(name, value));
      request.upload.onprogress = (event) => { if (event.lengthComputable) setProgress(Math.round((event.loaded / event.total) * 90)); };
      request.onload = () => resolve(request.status >= 200 && request.status < 300 ? "" : request.status === 0 || request.status === 403 ? STORAGE_REJECTED : `Storage returned HTTP ${request.status}. Try again.`);
      request.onerror = () => resolve(STORAGE_REJECTED);
      request.send(source);
    });
    if (stored) return fail(stored);
    setProgress(95);
    const completed = await api<Dataset>(`${base}/${dataset_id}/upload-complete`, { method: "POST" });
    if (completed.error) return fail(completed.error);
    uploaded(completed.data);
  }

  async function uploadMultipart(source: File) {
    const form = new FormData();
    form.append("file", source);
    form.append("name", source.name.replace(/\.[^.]+$/, ""));
    const request = new XMLHttpRequest();
    request.open("POST", `${API_URL}${base}/upload`);
    try {
      const token = await sessionToken();
      if (!token) throw new Error();
      request.setRequestHeader("Authorization", `Bearer ${token}`);
    } catch {
      return fail("Your sign-in could not be confirmed. Sign in again and retry.");
    }
    request.upload.onprogress = (event) => { if (event.lengthComputable) setProgress(Math.round((event.loaded / event.total) * 100)); };
    request.onload = () => {
      let body: { detail?: unknown; request_id?: string } | null = null;
      try { body = JSON.parse(request.responseText); } catch { /* not JSON: fall through to the status message */ }
      if (request.status >= 200 && request.status < 300) return uploaded(body as Dataset | undefined ?? undefined);
      if (request.status === 413) return fail(`This file is larger than the ${limit} limit.`);
      if (request.status === 401) return fail("Your session has expired. Sign in again.");
      fail(body ? describeHttpError(request.status, body, "/datasets/upload") : "The upload failed. Try again.");
    };
    request.onerror = () => fail("The upload could not reach the server. Check your connection.");
    request.send(form);
  }

  const busy = progress !== null;
  const icon = file ? fileIcon(file.name.split(".").pop()?.toLowerCase() ?? "") : CloudUpload;
  return <StudioDialog titleId="upload-title" onClose={close} busy={busy} width={520}>
    <div className="dialog-head"><div><h2 id="upload-title">Upload a dataset</h2><p className="muted" style={{ marginTop: 4, fontSize: "0.8125rem" }}>CSV, JSON, NDJSON, Parquet or XLSX, up to {limit}</p></div>
      <button type="button" className="btn btn-icon btn-sm btn-ghost" aria-label="Close" disabled={busy} onClick={close}><X size={16} aria-hidden /></button></div>
    <div className="dialog-body">
      <button type="button" className="dropzone" data-dragging={dragging} disabled={busy} onClick={() => input.current?.click()}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); choose(event.dataTransfer.files[0]); }}>
        {createElement(icon, { size: 26, strokeWidth: 1.4, "aria-hidden": true })}
        {file ? <><strong className="truncate-1" style={{ maxWidth: "100%" }}>{file.name}</strong><span className="muted">{formatBytes(file.size)}. Choose a different file</span></>
          : <><strong>Drop a file here</strong><span className="muted">or choose one from your device</span></>}
      </button>
      <input ref={input} type="file" accept={EXTENSIONS.join(",")} hidden aria-label="Dataset file" onChange={(event) => { choose(event.target.files?.[0]); event.currentTarget.value = ""; }} />
      {(problem || failure) && <Notice tone="danger">{problem || failure}</Notice>}
      {busy && <div role="status"><div className="toolbar muted" style={{ justifyContent: "space-between", marginBottom: 6, fontSize: "0.75rem" }}><span>{progress >= 95 ? "Reading the file and detecting its schema" : "Uploading"}</span><span>{progress}%</span></div>
        <div className="progress" data-indeterminate={progress >= 95 || undefined}><i style={progress >= 95 ? undefined : { width: `${progress}%` }} /></div></div>}
    </div>
    <div className="dialog-foot"><button type="button" className="btn" onClick={close} disabled={busy}>Cancel</button>
      <button type="button" className="btn btn-primary" disabled={!file || !!problem || busy} onClick={start}>{busy ? "Uploading…" : "Upload dataset"}</button></div>
  </StudioDialog>;
}
