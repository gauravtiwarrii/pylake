"use client";

import { ErrorView } from "@/components/site/error-view";

export default function WorkspaceError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorView error={error} retry={retry} home="/workspaces" homeLabel="All workspaces" />;
}
