"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, BookMarked, Database, Search, Workflow, type LucideIcon } from "lucide-react";
import { api } from "@/lib/api";

export type Command = { label: string; group: string; icon?: LucideIcon; run: () => void };
type Resource = { id: string; name: string };

export function CommandPalette({ commands, workspaceId, close }: { commands: Command[]; workspaceId?: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [resources, setResources] = useState<Command[]>([]);
  const [datasets, setDatasets] = useState<Command[]>([]);
  const [failure, setFailure] = useState("");
  const base = "/api/v1/workspaces/" + workspaceId;

  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close(); }, []);
  useEffect(() => {
    if (!workspaceId) return;
    const controller = new AbortController();
    void Promise.all([
      api<Resource[]>(base + "/pipelines", { signal: controller.signal }),
      api<Resource[]>(base + "/sql/saved", { signal: controller.signal }),
    ]).then(([pipelines, saved]) => {
      if (controller.signal.aborted) return;
      setResources([
        ...(pipelines.data ?? []).map((item) => ({ label: item.name, group: "Pipeline", icon: Workflow, run: () => router.push(`/workspaces/${workspaceId}/pipelines?pipeline=${item.id}`) })),
        ...(saved.data ?? []).map((item) => ({ label: item.name, group: "Saved query", icon: BookMarked, run: () => router.push(`/workspaces/${workspaceId}/sql?saved=${item.id}`) })),
      ]);
      if (pipelines.error || saved.error) setFailure("Some workspace resources could not be loaded.");
    });
    return () => controller.abort();
  }, [workspaceId, base, router]);
  useEffect(() => {
    if (!workspaceId) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const result = await api<{ items: Resource[] }>(base + "/datasets?page_size=20&search=" + encodeURIComponent(query.trim()), { signal: controller.signal });
      if (controller.signal.aborted) return;
      setDatasets((result.data?.items ?? []).map((item) => ({ label: item.name, group: "Dataset", icon: Database, run: () => router.push(`/workspaces/${workspaceId}/data?dataset_id=${item.id}`) })));
      if (result.error) setFailure("Dataset search is unavailable.");
    }, 140);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [workspaceId, base, query, router]);

  const matches = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return [...commands, ...datasets, ...resources].filter((item) => {
      const text = (item.label + " " + item.group).toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [commands, datasets, resources, query]);
  const current = Math.max(0, Math.min(index, matches.length - 1));
  useEffect(() => { document.getElementById("command-option-" + current)?.scrollIntoView({ block: "nearest" }); }, [current]);
  const select = (item?: Command) => { if (item) { close(); item.run(); } };

  return <dialog className="dialog command" ref={dialog} onCancel={close} onClick={(event) => { if (event.target === dialog.current) close(); }} aria-label="Command center">
    <div className="command-head"><Search size={18} aria-hidden />
      <input autoFocus aria-label="Search workspace commands and resources" role="combobox" aria-expanded="true" aria-controls="command-results"
        aria-activedescendant={matches.length ? "command-option-" + current : undefined} value={query}
        placeholder={workspaceId ? "Search pages, datasets, pipelines and queries" : "Search workspaces and commands"}
        onChange={(event) => { setQuery(event.target.value); setIndex(0); }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setIndex((current + (event.key === "ArrowDown" ? 1 : -1) + matches.length) % Math.max(1, matches.length));
          }
          if (event.key === "Enter") { event.preventDefault(); select(matches[current]); }
        }} />
      <button type="button" onClick={close} aria-label="Close commands"><kbd className="kbd">Esc</kbd></button>
    </div>
    <div id="command-results" role="listbox" aria-label="Search results" className="command-results">
      {matches.map((item, position) => {
        const Icon = item.icon ?? ArrowRight;
        return <button key={item.group + "-" + item.label + "-" + position} type="button" tabIndex={-1} role="option" id={"command-option-" + position}
          aria-selected={current === position} onMouseMove={() => setIndex(position)} onClick={() => select(item)}>
          <Icon size={16} strokeWidth={1.7} aria-hidden /><span className="truncate-1">{item.label}</span><small>{item.group}</small>
        </button>;
      })}
      {!matches.length && <p role="status">Nothing matches “{query}”. Try a page, dataset or pipeline name.</p>}
    </div>
    <footer><span><kbd className="kbd">↑</kbd><kbd className="kbd">↓</kbd>Move</span><span><kbd className="kbd">↵</kbd>Open</span><span>{failure || `${matches.length} result${matches.length === 1 ? "" : "s"}`}</span></footer>
  </dialog>;
}
