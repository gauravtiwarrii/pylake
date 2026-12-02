"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { api } from "@/lib/api";
import { useUser } from "@clerk/nextjs";

type Workspace = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  owner_id: string;
};

export default function WorkspacesPage() {
  const { user, isLoaded } = useUser();
  const loading = !isLoaded;
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [error, setError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");

  const load = async () => {
    const result = await api<Workspace[]>("/api/v1/workspaces");
    if (result.error) setError(result.error);
    else setWorkspaces(result.data ?? []);
  };

  useEffect(() => {
    if (!user) return;
    const timeout = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [user]);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const result = await api<Workspace>("/api/v1/workspaces", {
      method: "POST",
      body: JSON.stringify({ name, slug, description: description || null }),
    });
    if (result.error) {
      setError(result.error);
      return;
    }
    setCreateOpen(false);
    setName("");
    setSlug("");
    setDescription("");
    await load();
  };

  if (loading) return <main className="p-8 text-[var(--muted)]">Loading workspace...</main>;

  return (
    <main className="min-h-[calc(100vh-64px)] px-4 py-8 md:px-7 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-[var(--accent)]">Your data environment</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">Workspaces</h1>
          </div>
          <button onClick={() => setCreateOpen(true)} className="flex h-10 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-foreground)]">
            <Plus size={16} /> New workspace
          </button>
        </div>

        {error && <div className="mt-6 rounded-lg border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_8%,var(--surface))] px-4 py-3 text-sm text-[var(--danger)]">{error}</div>}

        {workspaces.length === 0 ? (
          <div className="mt-8 rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-10 text-center">
            <p className="font-medium">No workspaces yet</p>
            <p className="mt-2 text-sm text-[var(--muted)]">Create your first workspace to organize data and pipelines.</p>
          </div>
        ) : (
          <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {workspaces.map((workspace) => (
              <Link key={workspace.id} href={`/workspaces/${workspace.id}`}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-soft)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-raised)]">
                <p className="font-medium">{workspace.name}</p>
                <p className="mt-1 text-sm text-[var(--muted)]">{workspace.slug}</p>
                {workspace.description && <p className="mt-4 text-sm text-[var(--muted)]">{workspace.description}</p>}
              </Link>
            ))}
          </div>
        )}
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 px-6">
          <form onSubmit={create} className="w-full max-w-lg rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-6 shadow-[var(--shadow-soft)]">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Create workspace</h2>
              <button type="button" onClick={() => setCreateOpen(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <label className="mt-6 block text-sm">Name
              <input required value={name} onChange={(event) => setName(event.target.value)}
                className="mt-2 h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 outline-none focus:border-[var(--accent)]" />
            </label>
            <label className="mt-4 block text-sm">Slug
              <input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={slug} onChange={(event) => setSlug(event.target.value.toLowerCase())}
                className="mt-2 h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 outline-none focus:border-[var(--accent)]" />
            </label>
            <label className="mt-4 block text-sm">Description
              <textarea value={description} onChange={(event) => setDescription(event.target.value)}
                className="mt-2 min-h-24 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3 outline-none focus:border-[var(--accent)]" />
            </label>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setCreateOpen(false)} className="h-10 rounded-lg px-4 text-sm text-[var(--muted)]">Cancel</button>
              <button className="h-10 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-foreground)] hover:bg-[var(--accent-strong)]">Create workspace</button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
