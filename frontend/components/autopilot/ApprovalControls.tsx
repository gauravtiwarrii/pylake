import { ShieldCheck } from "lucide-react";
import { Spinner } from "@/components/ui/feedback";
import type { AutopilotPlan } from "./types";

export function ApproveButton({ plan, busy, onApprove }: { plan: AutopilotPlan; busy: boolean; onApprove: () => void }) {
  return <button type="button" className="btn btn-primary" onClick={onApprove} disabled={busy || plan.status !== "PREVIEWED"}>
    {busy ? <Spinner /> : <ShieldCheck size={15} aria-hidden />}Approve plan
  </button>;
}
