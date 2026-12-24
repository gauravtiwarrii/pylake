"use client";

import { use } from "react";
import { AICopilotChat } from "@/components/ai-copilot-chat";

export default function AICopilotPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = use(params);
  return <main className="page page-fill"><AICopilotChat workspaceId={workspaceId} /></main>;
}
