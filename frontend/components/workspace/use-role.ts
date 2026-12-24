"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { api } from "@/lib/api";

/** The signed-in person's role here. The API enforces it; the interface only uses it to hide what would be refused. */
export function useRole(workspaceId: string) {
  const { user } = useAuth();
  const userId = user?.id;
  const [role, setRole] = useState("");
  useEffect(() => {
    if (!userId) return;
    let active = true;
    void api<{ user_id: string; role: string }[]>(`/api/v1/workspaces/${workspaceId}/members`).then((result) => {
      if (active && Array.isArray(result.data)) setRole(result.data.find((member) => member.user_id === userId)?.role ?? "");
    });
    return () => { active = false; };
  }, [userId, workspaceId]);
  return { role, canEdit: ["OWNER", "ADMIN", "EDITOR"].includes(role), canManage: ["OWNER", "ADMIN"].includes(role) };
}
