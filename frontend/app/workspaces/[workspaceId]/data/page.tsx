"use client";

import { AutopilotLink } from "@/components/autopilot/AutopilotLink";

import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Filter,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { api, API_URL, describeHttpError, sessionToken, downloadFile } from "@/lib/api";
import { useAuth } from "@/components/auth-provider";
import { useAIPageContext } from "@/components/ai-page-context";
import { TrustPassport } from "@/components/trust/TrustPassport";
import { TrustBadge } from "@/components/trust/TrustBadge";

type Dataset = {
  id: string;
  name: string;
  original_filename: string;
  description: string | null;
  file_format: string;
  mime_type: string;
  file_size_bytes: number;
  ingestion_status: "PENDING" | "VALIDATING" | "PROCESSING" | "COMPLETED" | "FAILED";
  ingestion_error: string | null;
  schema_json: Record<string, unknown> | null;
  row_count: number | null;
  column_count: number | null;
  created_at: string;
  updated_at: string;
};

type Preview = {
  columns: { name: string; type: string; nullable: boolean }[];
  rows: Record<string, unknown>[];
  row_count: number;
  returned_rows: number;
};

type UploadConfig = {
  direct_upload: boolean;
  max_upload_size_bytes: number;
};

type UploadUrlResponse = {
  dataset_id: string;
  upload_url: string;
  method: string;
  headers: Record<string, string>;
  expires_in: number;
};

type WorkspaceMember = {
  user_id: string;
  role: "OWNER" | "ADMIN" | "EDITOR" | "VIEWER";
};

type HFDataset = {
  repo_id: string;
  description: string | null;
  license: string | null;
  downloads: number | null;
  likes: number | null;
  gated: boolean;
  sha: string | null;
  tags: string[];
};

type HFFile = {
  path: string;
  format: string;
  size_bytes: number | null;
  importable: boolean;
};

type HFPreview = {
  repo_id: string;
  license: string | null;
  config: string;
  split: string;
  features: { name: string; type?: unknown }[];
  rows: Record<string, unknown>[];
  num_rows_total: number | null;
};

function sizeLabel(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatDate(value: string) {
  return new Date(value).toLocaleString();
}

function formatIcon(format: string) {
  if (format === "xlsx") return FileSpreadsheet;
  if (format === "json") return FileJson;
  return FileText;
}

export default function DataExplorerPage({ params, searchParams }: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ dataset_id?: string | string[] }>;
}) {
  const { workspaceId } = use(params);
  const query = use(searchParams);
  const datasetId = Array.isArray(query.dataset_id) ? query.dataset_id[0] : query.dataset_id;
  const router = useRouter();
  const detailsRef = useRef<HTMLElement>(null);
  const { user } = useAuth();
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [loadedDataset, setLoadedDataset] = useState<Dataset | null>(null);
  const selected = loadedDataset?.id === datasetId ? loadedDataset : null;
  const [preview, setPreview] = useState<Preview | null>(null);
  const [schema, setSchema] = useState<{ format: string; columns: { name: string; type: string; nullable: boolean }[] } | null>(null);
  const [search, setSearch] = useState("");
  const [format, setFormat] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Dataset | null>(null);
  const [detailTab, setDetailTab] = useState<"overview" | "preview" | "schema" | "trust">("overview");
  const [canManage, setCanManage] = useState(false);
  const [trustScores, setTrustScores] = useState<Record<string, number | null>>({});
  const [hfOpen, setHfOpen] = useState(false);
  const [hfSearch, setHfSearch] = useState("");
  const [hfResults, setHfResults] = useState<HFDataset[]>([]);
  const [hfSelected, setHfSelected] = useState<HFDataset | null>(null);
  const [hfFiles, setHfFiles] = useState<HFFile[]>([]);
  const [hfFilesTruncated, setHfFilesTruncated] = useState(false);
  const [hfRevision, setHfRevision] = useState("");
  const [hfPreview, setHfPreview] = useState<HFPreview | null>(null);
  const [hfBusy, setHfBusy] = useState(false);
  const [hfStage, setHfStage] = useState("");
  const [hfError, setHfError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  useAIPageContext({
    page_type: selected ? "dataset" : "data",
    dataset_id: selected?.id,
    active_view: selected ? detailTab : "list",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const result = await api<{ items: Dataset[]; total: number }>(
      `/api/v1/workspaces/${workspaceId}/datasets?page=${page}&page_size=${pageSize}${search ? `&search=${encodeURIComponent(search)}` : ""}`,
    );
    setLoading(false);
    if (result.error) setError(result.error);
    else {
      let items = result.data?.items ?? [];
      if (format) items = items.filter((dataset) => dataset.file_format === format);
      if (sort === "name") items = [...items].sort((a, b) => a.name.localeCompare(b.name));
      if (sort === "size") items = [...items].sort((a, b) => b.file_size_bytes - a.file_size_bytes);
      if (sort === "oldest") items = [...items].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
      setDatasets(items);
      setTotal(format ? items.length : result.data?.total ?? 0);
    }
  }, [format, page, pageSize, search, sort, workspaceId]);

  useEffect(() => {
    if (!user) return;
    const timeout = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timeout);
  }, [load, user]);

  useEffect(() => {
    if (!user) return;
    Promise.all([api<{items:{asset_id:string;overall_score:number|null}[]}>(`/api/v1/workspaces/${workspaceId}/trust/summary?limit=100`), api<{items:{id:string;dataset_id?:string|null}[]}>(`/api/v1/workspaces/${workspaceId}/catalog?page=1&page_size=100`)]).then(([summary, catalog]) => {
      if (!summary.data || !catalog.data) return;
      const scores = Object.fromEntries(summary.data.items.map(item => [item.asset_id, item.overall_score]));
      setTrustScores(Object.fromEntries(catalog.data.items.filter(asset => asset.dataset_id).map(asset => [asset.dataset_id!, scores[asset.id] ?? null])));
    });
  }, [workspaceId, user]);

  useEffect(() => {
    if (!user) return;
    api<WorkspaceMember[]>(`/api/v1/workspaces/${workspaceId}/members`).then((result) => {
      const current = result.data?.find((member) => member.user_id === user.id);
      setCanManage(current?.role === "OWNER" || current?.role === "ADMIN" || current?.role === "EDITOR");
    });
  }, [user, workspaceId]);

  useEffect(() => {
    if (!user || !datasetId) return;
    const controller = new AbortController();
    const { signal } = controller;
    const path = `/api/v1/workspaces/${workspaceId}/datasets/${encodeURIComponent(datasetId)}`;
    async function loadDetails() {
      const result = await api<Dataset>(path, { signal });
      if (signal.aborted) return;
      if (!result.data) {
        setLoadedDataset(null);
        setError(result.error ?? "Dataset unavailable.");
        return;
      }
      setLoadedDataset(result.data);
      setDetailTab("overview");
      setPreview(null);
      setSchema(null);
      setError("");
      const [schemaResult, previewResult] = await Promise.all([
        api<NonNullable<typeof schema>>(`${path}/schema`, { signal }),
        result.data.ingestion_status === "COMPLETED"
          ? api<Preview>(`${path}/preview?limit=100`, { signal })
          : undefined,
      ]);
      if (signal.aborted) return;
      if (schemaResult.data) setSchema(schemaResult.data);
      if (previewResult?.data) setPreview(previewResult.data);
      if (previewResult?.error) setError(previewResult.error);
    }
    void loadDetails();
    return () => controller.abort();
  }, [datasetId, user, workspaceId]);

  useEffect(() => {
    if (selected) detailsRef.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const [uploadConfig, setUploadConfig] = useState<UploadConfig | null>(null);

  // Fetch upload config when the dialog opens.
  useEffect(() => {
    if (!uploadOpen || !user) return;
    api<UploadConfig>(`/api/v1/workspaces/${workspaceId}/datasets/upload-config`).then((result) => {
      if (result.data) setUploadConfig(result.data);
    });
  }, [uploadOpen, user, workspaceId]);

  const maxBytes = uploadConfig?.max_upload_size_bytes ?? 100 * 1024 * 1024;

  const searchHuggingFace = async () => {
    const query = hfSearch.trim();
    if (!query) {
      setHfError("Enter a search term.");
      return;
    }
    setHfBusy(true);
    setHfStage("Searching public Hugging Face datasets...");
    setHfError("");
    const result = await api<{ items: HFDataset[] }>(
      `/api/v1/workspaces/${workspaceId}/datasets/huggingface/search?search=${encodeURIComponent(query)}`,
    );
    setHfBusy(false);
    setHfStage("");
    if (result.error) {
      setHfError(result.error);
      return;
    }
    setHfResults(result.data?.items ?? []);
    setHfSelected(null);
    setHfFiles([]);
    setHfPreview(null);
  };

  const selectHuggingFaceDataset = async (dataset: HFDataset) => {
    setHfSelected(dataset);
    setHfFiles([]);
    setHfFilesTruncated(false);
    setHfRevision("");
    setHfPreview(null);
    setHfError("");
    if (dataset.gated) {
      setHfError("This dataset is gated and cannot be previewed or imported.");
      return;
    }
    setHfBusy(true);
    setHfStage("Loading a bounded preview and supported files...");
    const query = `repo_id=${encodeURIComponent(dataset.repo_id)}`;
    const [filesResult, previewResult] = await Promise.all([
      api<{ files: HFFile[]; revision: string; files_truncated: boolean }>(`/api/v1/workspaces/${workspaceId}/datasets/huggingface/files?${query}`),
      api<HFPreview>(`/api/v1/workspaces/${workspaceId}/datasets/huggingface/preview?${query}&limit=10`),
    ]);
    setHfBusy(false);
    setHfStage("");
    if (filesResult.error || !filesResult.data) {
      setHfError(filesResult.error ?? "Could not list files in this dataset.");
      return;
    }
    setHfFiles(filesResult.data.files);
    setHfFilesTruncated(filesResult.data.files_truncated);
    setHfRevision(filesResult.data.revision);
    setHfPreview(previewResult.data ?? null);
    if (previewResult.error) {
      setHfError(`Preview is unavailable, but files can still be imported: ${previewResult.error}`);
    }
  };

  const importHuggingFaceFile = async (file: HFFile) => {
    if (!hfSelected || !hfRevision || !file.importable) return;
    setHfBusy(true);
    setHfStage("Downloading the pinned source file, then validating and ingesting it...");
    setHfError("");
    const result = await api<Dataset>(
      `/api/v1/workspaces/${workspaceId}/datasets/huggingface/import`,
      {
        method: "POST",
        body: JSON.stringify({ repo_id: hfSelected.repo_id, filename: file.path, revision: hfRevision }),
      },
    );
    setHfBusy(false);
    setHfStage("");
    if (result.error || !result.data) {
      setHfError(result.error ?? "The Hugging Face dataset could not be imported.");
      return;
    }
    setHfOpen(false);
    setHfSelected(null);
    setHfResults([]);
    setNotice("Hugging Face dataset imported and ingested successfully.");
    await load();
  };

  const validateFile = (file: File) => {
    const allowed = [".csv", ".json", ".ndjson", ".parquet", ".xlsx"];
    const lower = file.name.toLowerCase();
    if (!allowed.some((extension) => lower.endsWith(extension))) return "Choose a CSV, JSON, NDJSON, Parquet, or XLSX file.";
    if (file.size === 0) return "The selected file is empty.";
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    if (file.size > maxBytes) return `The selected file exceeds the ${limitMb} MB upload limit.`;
    return "";
  };

  const chooseFile = (file: File) => {
    const validationError = validateFile(file);
    setUploadFile(file);
    setUploadError(validationError);
  };

  const upload = () => {
    if (!uploadFile) return;
    const validationError = validateFile(uploadFile);
    if (validationError) {
      setUploadError(validationError);
      return;
    }
    setUploadError("");
    setError("");
    setProgress(0);

    if (uploadConfig?.direct_upload) {
      void uploadDirect(uploadFile);
    } else {
      uploadMultipart(uploadFile);
    }
  };

  /** Direct upload: upload-url → PUT to presigned URL → upload-complete */
  const uploadDirect = async (file: File) => {
    // 1. Request a presigned PUT URL.
    const urlResult = await api<UploadUrlResponse>(
      `/api/v1/workspaces/${workspaceId}/datasets/upload-url`,
      {
        method: "POST",
        body: JSON.stringify({
          filename: file.name,
          size_bytes: file.size,
          content_type: file.type || "application/octet-stream",
        }),
      },
    );
    if (urlResult.error || !urlResult.data) {
      setProgress(null);
      setUploadError(urlResult.error ?? "Could not obtain an upload URL.");
      return;
    }
    const { dataset_id, upload_url, headers: putHeaders } = urlResult.data;

    // 2. PUT the file directly to the storage URL (no credentials, no CSRF).
    let storageFailed = false;
    await new Promise<void>((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", upload_url);
      Object.entries(putHeaders).forEach(([k, v]) => xhr.setRequestHeader(k, v));
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) setProgress(Math.round((event.loaded / event.total) * 90));
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          setProgress(92);
        } else {
          storageFailed = true;
          setProgress(null);
          if (xhr.status === 0 || xhr.status === 403) {
            setUploadError("Upload storage rejected the request — check bucket CORS configuration.");
          } else {
            setUploadError(`Storage returned HTTP ${xhr.status}. Please try again.`);
          }
        }
        resolve();
      };
      xhr.onerror = () => {
        storageFailed = true;
        setProgress(null);
        setUploadError("Upload storage rejected the request — check bucket CORS configuration.");
        resolve();
      };
      xhr.send(file);
    });

    if (storageFailed) return;

    // 3. Notify the backend to run ingestion.
    setProgress(95);
    const completeResult = await api<Dataset>(
      `/api/v1/workspaces/${workspaceId}/datasets/${dataset_id}/upload-complete`,
      { method: "POST" },
    );
    setProgress(null);
    if (completeResult.error) {
      setUploadError(completeResult.error);
      return;
    }
    setUploadOpen(false);
    setUploadFile(null);
    setNotice("Dataset uploaded and ingested successfully.");
    void load();
  };

  /** Legacy multipart upload — used when direct_upload is false or config not yet loaded. */
  const uploadMultipart = async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    form.append("name", file.name.replace(/\.[^.]+$/, ""));
    const request = new XMLHttpRequest();
    request.open("POST", `${API_URL}/api/v1/workspaces/${workspaceId}/datasets/upload`);
    try {
      const token = await sessionToken();
      if (!token) throw new Error();
      request.setRequestHeader("Authorization", `Bearer ${token}`);
    } catch {
      setProgress(null);
      setUploadError("Unable to authenticate the upload. Please sign in again.");
      return;
    }
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) setProgress(Math.round((event.loaded / event.total) * 100));
    };
    request.onload = () => {
      setProgress(null);
      if (request.status >= 200 && request.status < 300) {
        setUploadOpen(false);
        setUploadFile(null);
        setNotice("Dataset uploaded and ingested successfully.");
        void load();
      } else {
        let detail: string | undefined;
        try {
          const body = JSON.parse(request.responseText) as { detail?: unknown; request_id?: string };
          detail = describeHttpError(request.status, body, "/datasets/upload");
        } catch {
          detail = undefined;
        }
        const limitMb = Math.round(maxBytes / (1024 * 1024));
        if (request.status === 413) {
          setUploadError(`The file exceeds the ${limitMb} MB upload limit.`);
        } else if (request.status === 400) {
          setUploadError(detail ?? "Unsupported file format or invalid file.");
        } else if (request.status === 401) {
          setUploadError("Your session has expired. Please sign in again.");
        } else if (request.status === 0) {
          setUploadError("Upload could not reach the server. Check your connection.");
        } else {
          setUploadError(detail ?? "Upload failed. Please try again.");
        }
      }
    };
    request.onerror = () => {
      setProgress(null);
      setUploadError("Upload could not reach the server. Check your connection.");
    };
    request.send(form);
  };

  const deleteDataset = async () => {
    if (!deleteTarget) return;
    setError("");
    const result = await api(
      `/api/v1/workspaces/${workspaceId}/datasets/${deleteTarget.id}`,
      { method: "DELETE" },
    );
    if (result.error) setError(result.error);
    else {
      setNotice("Dataset deleted.");
      setLoadedDataset(null);
      router.replace(`/workspaces/${workspaceId}/data`, { scroll: false });
      setPreview(null);
      setSchema(null);
      setDeleteTarget(null);
      await load();
    }
  };

  const maxPage = Math.max(1, Math.ceil(total / pageSize));

  return (
    <main className="min-h-[calc(100vh-64px)] px-4 py-6 md:px-7 lg:px-8">
      <div className="mx-auto max-w-[1600px]">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-[var(--accent)]">Workspace data</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight">Data Explorer</h2>
            <AutopilotLink workspaceId={workspaceId} label="Plan dataset cleaning" objective="Inspect the selected dataset and propose cleaning rules. Ask me before choosing a missing-value strategy." context={{ dataset_id: selected?.id }} />
            <p className="mt-1 text-sm text-[var(--muted)]">Browse, inspect, and manage uploaded datasets.</p>
          </div>
          {canManage && (
            <div className="flex flex-wrap gap-2">
              <button onClick={() => setHfOpen(true)} className="flex h-10 items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-4 text-sm font-medium hover:border-[var(--border-strong)]">
                <Download size={16} /> Import from Hugging Face
              </button>
              <button onClick={() => setUploadOpen(true)} className="flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-foreground)]">
                <Upload size={16} /> Upload dataset
              </button>
            </div>
          )}
        </div>

        {notice && (
          <div className="mt-5 flex items-center justify-between rounded-lg border border-[color-mix(in_srgb,var(--success)_35%,transparent)] bg-[color-mix(in_srgb,var(--success)_8%,var(--surface))] px-4 py-3 text-sm">
            <span>{notice}</span>
            <button onClick={() => setNotice("")} aria-label="Dismiss"><X size={14} /></button>
          </div>
        )}
        {error && (
          <div className="mt-5 flex items-center justify-between rounded-lg border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_8%,var(--surface))] px-4 py-3 text-sm">
            <span>{error}</span>
            <button onClick={() => setError("")} aria-label="Dismiss"><X size={14} /></button>
          </div>
        )}

        <div className="mt-6 grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 md:grid-cols-[minmax(220px,1fr)_160px_160px_auto]">
          <label className="relative">
            <Search size={15} className="absolute left-3 top-3 text-[var(--muted)]" />
            <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search datasets" className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] pl-9 pr-3 text-sm outline-none focus:border-[var(--accent)]" />
          </label>
          <select value={format} onChange={(event) => { setFormat(event.target.value); setPage(1); }} className="h-10 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 text-sm">
            <option value="">All formats</option>
            <option value="csv">CSV</option>
            <option value="json">JSON</option>
            <option value="ndjson">NDJSON</option>
            <option value="parquet">Parquet</option>
            <option value="xlsx">XLSX</option>
          </select>
          <select value={sort} onChange={(event) => setSort(event.target.value)} className="h-10 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 text-sm">
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="name">Name</option>
            <option value="size">Largest</option>
          </select>
          <button onClick={() => void load()} className="grid h-10 place-items-center rounded-lg border border-[var(--border)] px-3 text-[var(--muted)] hover:text-[var(--foreground)]" aria-label="Refresh">
            <RefreshCw size={15} />
          </button>
        </div>

        <div className="mt-5 grid min-h-[620px] gap-5 xl:grid-cols-[minmax(520px,1fr)_420px]">
          <section className="min-w-0 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            <div className="flex h-12 items-center justify-between border-b border-[var(--border)] px-4">
              <span className="text-sm font-medium">{loading ? "Loading..." : `${total} datasets`}</span>
              <div className="flex items-center gap-2 text-xs text-[var(--muted)]"><Filter size={13} /> {format ? format.toUpperCase() : "All formats"}</div>
            </div>
            {loading ? (
              <div className="divide-y divide-[var(--border)]">{[0, 1, 2, 3, 4].map((item) => <div key={item} className="h-16 animate-pulse bg-[color-mix(in_srgb,var(--surface-hover)_45%,transparent)]" />)}</div>
            ) : datasets.length === 0 ? (
              <div className="grid min-h-[500px] place-items-center p-8 text-center">
                <div>
                  <div className="mx-auto grid size-12 place-items-center rounded-xl border border-[var(--border)] bg-[var(--surface-raised)]"><DatabaseIcon /></div>
                  <p className="mt-4 font-medium">No datasets found</p>
                  <p className="mt-1 text-sm text-[var(--muted)]">{search || format ? "Try changing your filters." : "Upload a dataset to get started."}</p>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] text-left">
                  <thead className="text-xs text-[var(--muted)]">
                    <tr className="h-11 border-b border-[var(--border)]">
                      <th className="px-4 font-medium">Name</th>
                      <th className="px-4 font-medium">Format</th>
                      <th className="px-4 font-medium">Rows</th>
                      <th className="px-4 font-medium">Size</th>
                      <th className="px-4 font-medium">Status</th><th className="px-4 font-medium">Trust</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {datasets.map((dataset) => {
                      const Icon = formatIcon(dataset.file_format);
                      return (
                        <tr key={dataset.id} onClick={() => router.push(`?dataset_id=${encodeURIComponent(dataset.id)}`, { scroll: false })} className={`cursor-pointer text-sm transition-colors ${selected?.id === dataset.id ? "bg-[var(--surface-hover)]" : "hover:bg-[var(--surface-raised)]"}`}>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className="grid size-9 shrink-0 place-items-center rounded-lg border border-[var(--border)] bg-[var(--surface-raised)]"><Icon size={16} /></div>
                              <div className="min-w-0"><p className="truncate font-medium">{dataset.name}</p><p className="truncate text-xs text-[var(--muted)]">{formatDate(dataset.created_at)}</p></div>
                            </div>
                          </td>
                          <td className="px-4 py-3"><span className="rounded-md border border-[var(--border)] px-2 py-1 text-xs uppercase">{dataset.file_format}</span></td>
                          <td className="px-4 py-3 text-[var(--muted)]">{dataset.row_count?.toLocaleString() ?? "—"}</td>
                          <td className="px-4 py-3 text-[var(--muted)]">{sizeLabel(dataset.file_size_bytes)}</td>
                          <td className="px-4 py-3"><IngestionStatus status={dataset.ingestion_status} /></td><td className="px-4 py-3"><TrustBadge score={trustScores[dataset.id]} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {!loading && datasets.length > 0 && (
              <div className="flex h-12 items-center justify-between border-t border-[var(--border)] px-4">
                <span className="text-xs text-[var(--muted)]">Page {page} of {maxPage}</span>
                <div className="flex gap-1">
                  <button disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))} className="grid size-8 place-items-center rounded-md border border-[var(--border)] disabled:opacity-40"><ChevronLeft size={14} /></button>
                  <button disabled={page >= maxPage} onClick={() => setPage((value) => value + 1)} className="grid size-8 place-items-center rounded-md border border-[var(--border)] disabled:opacity-40"><ChevronRight size={14} /></button>
                </div>
              </div>
            )}
          </section>

          <aside ref={detailsRef} className="min-w-0 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            {!selected ? (
              <div className="grid min-h-[620px] place-items-center p-8 text-center">
                <div><p className="font-medium">Dataset details</p><p className="mt-1 text-sm text-[var(--muted)]">Select a dataset to inspect metadata and preview data.</p></div>
              </div>
            ) : (
              <>
                <div className="border-b border-[var(--border)] p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0"><p className="truncate font-semibold">{selected.name}</p><p className="mt-1 truncate text-xs text-[var(--muted)]">{selected.original_filename}</p></div>
                    {canManage && (
                      <button onClick={() => setDeleteTarget(selected)} className="grid size-8 shrink-0 place-items-center rounded-md border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] text-[var(--danger)]" aria-label="Delete dataset"><Trash2 size={15} /></button>
                    )}
                  </div>
                  <div className="mt-4 flex gap-1 border-b border-[var(--border)]">
                    {(["overview", "preview", "schema", "trust"] as const).map((tab) => (
                      <button key={tab} onClick={() => setDetailTab(tab)} className={`border-b px-3 py-2 text-xs capitalize ${detailTab === tab ? "border-[var(--accent)] text-[var(--foreground)]" : "border-transparent text-[var(--muted)]"}`}>{tab}</button>
                    ))}
                  </div>
                </div>

                <div className="max-h-[620px] overflow-y-auto p-5">
                  {detailTab === "overview" && (
                    <div className="space-y-4">
                      <DetailRow label="Format" value={selected.file_format.toUpperCase()} />
                      <DetailRow label="Rows" value={selected.row_count?.toLocaleString() ?? "Unknown"} />
                      <DetailRow label="Columns" value={selected.column_count?.toLocaleString() ?? "Unknown"} />
                      <DetailRow label="File size" value={sizeLabel(selected.file_size_bytes)} />
                      <DetailRow label="Created" value={formatDate(selected.created_at)} />
                      <DetailRow label="Updated" value={formatDate(selected.updated_at)} />
                      <DetailRow label="Status" value={selected.ingestion_status} />
                      {selected.ingestion_error && <p className="rounded-lg border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] p-3 text-xs text-[var(--danger)]">{selected.ingestion_error}</p>}
                      <button onClick={() => void downloadFile(`/api/v1/workspaces/${workspaceId}/datasets/${selected.id}/download`, selected.original_filename).catch(() => setError("Unable to download the dataset."))} className="flex h-10 items-center justify-center gap-2 rounded-lg border border-[var(--border)] text-sm hover:border-[var(--border-strong)]">
                        <Download size={15} /> Download original
                      </button>
                      <Link href={`/workspaces/${workspaceId}/ai?dataset_id=${selected.id}`} className="flex h-10 items-center justify-center gap-2 rounded-lg border border-[var(--border)] text-sm hover:border-[var(--border-strong)]">
                        Ask Copilot about this dataset
                      </Link>
                    </div>
                  )}

                  {detailTab === "preview" && (
                    selected.ingestion_status === "COMPLETED" ? preview ? (
                      <div className="overflow-auto rounded-lg border border-[var(--border)]">
                        <table className="min-w-[600px] text-left text-xs">
                          <thead className="border-b border-[var(--border)]"><tr>{preview.columns.map((column) => <th key={column.name} className="px-3 py-2"><span>{column.name}</span><span className="ml-1 text-[var(--muted)]">{column.type}</span></th>)}</tr></thead>
                          <tbody>{preview.rows.map((row, index) => (
                            <tr key={index} className="border-b border-[var(--border)] last:border-0">{preview.columns.map((column) => <td key={column.name} className="max-w-48 truncate px-3 py-2">{row[column.name] === null || row[column.name] === undefined ? <span className="text-[var(--muted)]">null</span> : typeof row[column.name] === "object" ? JSON.stringify(row[column.name]) : String(row[column.name])}</td>)}</tr>
                          ))}</tbody>
                        </table>
                      </div>
                    ) : <p className="text-sm text-[var(--muted)]">Loading preview...</p> : (
                      <p className="text-sm text-[var(--muted)]">Preview is unavailable until ingestion completes.</p>
                    )
                  )}

                  {detailTab === "schema" && (
                    schema?.columns?.length ? (
                      <div className="space-y-2">
                        {schema.columns.map((column, index) => (
                          <div key={column.name} className="rounded-lg border border-[var(--border)] p-3">
                            <div className="flex items-center justify-between"><p className="font-mono text-xs">{column.name}</p><span className="text-xs text-[var(--muted)]">#{index + 1}</span></div>
                            <p className="mt-2 text-xs text-[var(--muted)]">{column.type}{column.nullable ? " · nullable" : " · non-nullable"}</p>
                          </div>
                        ))}
                      </div>
                    ) : <p className="text-sm text-[var(--muted)]">Schema metadata is unavailable.</p>
                  )}
                  {detailTab === "trust" && selected && <TrustPassport workspaceId={workspaceId} datasetId={selected.id} canEdit={canManage} />}
                </div>
              </>
            )}
          </aside>
        </div>
      </div>

      {uploadOpen && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/70 px-4">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div><h3 className="font-semibold">Upload dataset</h3><p className="mt-1 text-xs text-[var(--muted)]">CSV, JSON, NDJSON, Parquet or XLSX · Maximum {Math.round(maxBytes / (1024 * 1024))} MB</p></div>
              <button onClick={() => { setUploadOpen(false); setUploadFile(null); setUploadError(""); setUploadConfig(null); }} className="grid size-8 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--surface-hover)]"><X size={16} /></button>
            </div>
            <div
              onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => { event.preventDefault(); setDragging(false); const file = event.dataTransfer.files[0]; if (file) chooseFile(file); }}
              className={`mt-5 grid min-h-52 place-items-center rounded-xl border border-dashed p-6 text-center ${dragging ? "border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_6%,var(--surface))]" : "border-[var(--border-strong)]"}`}
            >
              {uploadFile ? (
                <div className="w-full">
                  <div className="mx-auto grid size-11 place-items-center rounded-xl border border-[var(--border)]"><Upload size={18} /></div>
                  <p className="mt-3 truncate font-medium">{uploadFile.name}</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">{sizeLabel(uploadFile.size)} · {uploadFile.name.split(".").pop()?.toUpperCase()}</p>
                </div>
              ) : (
                <div>
                  <div className="mx-auto grid size-11 place-items-center rounded-xl border border-[var(--border)]"><Upload size={18} /></div>
                  <p className="mt-3 text-sm">Drop a file here</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">or choose it from your device</p>
                </div>
              )}
            </div>
            <input ref={fileInput} type="file" accept=".csv,.json,.ndjson,.parquet,.xlsx" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) chooseFile(file); event.currentTarget.value = ""; }} />
            <div className="mt-4 flex items-center gap-2">
              <button onClick={() => fileInput.current?.click()} className="h-10 flex-1 rounded-lg border border-[var(--border)] text-sm">Browse files</button>
              {uploadFile && <button onClick={() => { setUploadFile(null); setUploadError(""); }} className="h-10 rounded-lg border border-[var(--border)] px-3 text-sm">Clear</button>}
            </div>
            {uploadError && <p className="mt-3 text-sm text-[var(--danger)]">{uploadError}</p>}
            {progress !== null && (
              <div className="mt-4"><div className="mb-2 flex justify-between text-xs text-[var(--muted)]"><span>Uploading</span><span>{progress}%</span></div><div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-hover)]"><div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${progress}%` }} /></div></div>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => { setUploadOpen(false); setUploadFile(null); setUploadError(""); setUploadConfig(null); }} className="h-10 rounded-lg px-4 text-sm text-[var(--muted)]">Cancel</button>
              <button disabled={!uploadFile || Boolean(uploadError) || progress !== null} onClick={upload} className="h-10 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-foreground)] disabled:opacity-40">Upload dataset</button>
            </div>
          </div>
        </div>
      )}

      {hfOpen && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/70 px-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-semibold">Import from Hugging Face</h3>
                <p className="mt-1 text-xs text-[var(--muted)]">Search public datasets, preview up to 10 rows, and import a CSV, JSON, Parquet, or XLSX file.</p>
              </div>
              <button
                disabled={hfBusy}
                onClick={() => { setHfOpen(false); setHfError(""); }}
                className="grid size-8 shrink-0 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
                aria-label="Close Hugging Face import"
              >
                <X size={16} />
              </button>
            </div>

            <form
              className="mt-5 flex gap-2"
              onSubmit={(event) => { event.preventDefault(); void searchHuggingFace(); }}
            >
              <label className="sr-only" htmlFor="hf-dataset-search">Search public Hugging Face datasets</label>
              <input
                id="hf-dataset-search"
                value={hfSearch}
                onChange={(event) => setHfSearch(event.target.value)}
                placeholder="Search datasets (for example: retail transactions)"
                maxLength={100}
                className="h-10 min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 text-sm outline-none focus:border-[var(--accent)]"
              />
              <button
                disabled={hfBusy || !hfSearch.trim()}
                className="flex h-10 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-foreground)] disabled:opacity-40"
              >
                <Search size={15} /> Search
              </button>
            </form>

            {hfBusy && (
              <div className="mt-4" role="status" aria-live="polite">
                <p className="text-xs text-[var(--muted)]">{hfStage}</p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--surface-hover)]">
                  <div className="h-full w-1/3 animate-pulse rounded-full bg-[var(--accent)]" />
                </div>
              </div>
            )}
            {hfError && <p className="mt-4 rounded-lg border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] p-3 text-sm text-[var(--danger)]">{hfError}</p>}

            {hfSelected ? (
              <div className="mt-5 space-y-4">
                <button
                  disabled={hfBusy}
                  onClick={() => { setHfSelected(null); setHfFiles([]); setHfRevision(""); setHfPreview(null); setHfError(""); }}
                  className="text-xs text-[var(--muted)] hover:text-[var(--foreground)]"
                >
                  <ChevronLeft size={13} className="mr-1 inline" /> Back to search results
                </button>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="break-all font-medium">{hfSelected.repo_id}</p>
                      {hfSelected.description && <p className="mt-1 text-sm text-[var(--muted)]">{hfSelected.description}</p>}
                    </div>
                    <a
                      href={`https://huggingface.co/datasets/${hfSelected.repo_id.split("/").map(encodeURIComponent).join("/")}`}
                      target="_blank"
                      rel="noreferrer"
                      className="shrink-0 text-xs text-[var(--accent)] underline"
                    >
                      View dataset card
                    </a>
                  </div>
                  <p className="mt-3 text-xs text-[var(--muted)]">License: {hfSelected.license ?? "not declared"} · {hfSelected.downloads?.toLocaleString() ?? "—"} downloads · revision {(hfRevision || hfSelected.sha || "latest").slice(0, 8)}</p>
                  <p className="mt-2 text-xs text-[var(--muted)]">The source is downloaded from Hugging Face and stored in this workspace. Check the dataset card and license before reuse.</p>
                </div>

                <section>
                  <h4 className="mb-2 text-sm font-medium">Available files</h4>
                  {hfFilesTruncated && <p className="mb-2 text-xs text-[var(--muted)]">Showing the first 50 supported files.</p>}
                  {hfFiles.length === 0 && !hfBusy ? (
                    <p className="rounded-lg border border-[var(--border)] p-3 text-sm text-[var(--muted)]">No supported files were found in this repository.</p>
                  ) : (
                    <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
                      {hfFiles.map((file) => (
                        <li key={file.path} className="flex flex-wrap items-center justify-between gap-3 p-3">
                          <div className="min-w-0">
                            <p className="break-all font-mono text-xs">{file.path}</p>
                            <p className="mt-1 text-xs text-[var(--muted)]">{file.format.toUpperCase()} · {file.size_bytes === null ? "Size unknown" : sizeLabel(file.size_bytes)}</p>
                          </div>
                          <button
                            disabled={hfBusy || !file.importable}
                            onClick={() => void importHuggingFaceFile(file)}
                            className="h-9 shrink-0 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-[var(--accent-foreground)] disabled:opacity-40"
                          >
                            {file.importable ? "Import file" : "Exceeds size limit"}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                {hfPreview && (
                  <section>
                    <h4 className="mb-2 text-sm font-medium">Preview · {hfPreview.config} / {hfPreview.split} · {hfPreview.num_rows_total?.toLocaleString() ?? "row count unavailable"} rows</h4>
                    {hfPreview.rows.length > 0 ? (
                      <div className="overflow-auto rounded-lg border border-[var(--border)]">
                        <table className="min-w-full text-left text-xs">
                          <thead className="border-b border-[var(--border)]"><tr>{Object.keys(hfPreview.rows[0]).slice(0, 8).map((column) => <th key={column} className="whitespace-nowrap px-3 py-2">{column}</th>)}</tr></thead>
                          <tbody>{hfPreview.rows.map((row, index) => (
                            <tr key={index} className="border-b border-[var(--border)] last:border-0">
                              {Object.keys(hfPreview.rows[0]).slice(0, 8).map((column) => {
                                const value = row[column];
                                return <td key={column} className="max-w-56 truncate px-3 py-2">{value === null || value === undefined ? "null" : typeof value === "object" ? JSON.stringify(value) : String(value)}</td>;
                              })}
                            </tr>
                          ))}</tbody>
                        </table>
                      </div>
                    ) : <p className="rounded-lg border border-[var(--border)] p-3 text-sm text-[var(--muted)]">This split contains no preview rows.</p>}
                  </section>
                )}
              </div>
            ) : hfResults.length > 0 ? (
              <ul className="mt-5 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
                {hfResults.map((dataset) => (
                  <li key={dataset.repo_id}>
                    <button
                      disabled={hfBusy}
                      onClick={() => void selectHuggingFaceDataset(dataset)}
                      className="w-full p-4 text-left transition-colors hover:bg-[var(--surface-raised)] disabled:opacity-50"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="break-all text-sm font-medium">{dataset.repo_id}</span>
                        <span className="text-xs text-[var(--muted)]">{dataset.gated ? "Gated" : dataset.license ?? "License not declared"}</span>
                      </div>
                      {dataset.description && <p className="mt-1 line-clamp-2 text-xs text-[var(--muted)]">{dataset.description}</p>}
                      <p className="mt-2 text-xs text-[var(--muted)]">{dataset.downloads?.toLocaleString() ?? "—"} downloads · {dataset.likes?.toLocaleString() ?? "—"} likes</p>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-5 rounded-lg border border-dashed border-[var(--border)] p-5 text-center text-sm text-[var(--muted)]">Search to explore public Hugging Face datasets.</p>
            )}
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/70 px-4">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl">
            <h3 className="font-semibold">Delete dataset</h3>
            <p className="mt-2 text-sm text-[var(--muted)]">Delete <span className="font-medium text-[var(--foreground)]">{deleteTarget.name}</span>? This removes the original dataset and associated storage object.</p>
            <div className="mt-6 flex justify-end gap-2">
              <button onClick={() => setDeleteTarget(null)} className="h-10 rounded-lg px-4 text-sm text-[var(--muted)]">Cancel</button>
              <button onClick={deleteDataset} className="h-10 rounded-lg bg-[color-mix(in_srgb,var(--danger)_18%,var(--surface))] px-4 text-sm font-medium text-[var(--danger)]">Delete dataset</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function DatabaseIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><ellipse cx="12" cy="5" rx="7" ry="3"/><path d="M5 5v7c0 1.7 3.1 3 7 3s7-1.3 7-3V5"/><path d="M5 12v7c0 1.7 3.1 3 7 3s7-1.3 7-3v-7"/></svg>;
}

function IngestionStatus({ status }: { status: Dataset["ingestion_status"] }) {
  const styles = status === "COMPLETED"
    ? "border-[color-mix(in_srgb,var(--success)_35%,transparent)] text-[var(--success)]"
    : status === "FAILED"
      ? "border-[color-mix(in_srgb,var(--danger)_35%,transparent)] text-[var(--danger)]"
      : "border-[var(--border)] text-[var(--muted)]";
  return <span className={`inline-flex rounded-full border px-2 py-1 text-[10px] uppercase ${styles}`}>{status}</span>;
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] pb-3 last:border-0"><span className="text-xs text-[var(--muted)]">{label}</span><span className="max-w-[220px] text-right text-xs font-medium">{value}</span></div>;
}
