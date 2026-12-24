import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RevisionEditor, WorkflowInspector } from "./WorkflowInspector";
import type { AutopilotPlan, PlanStep } from "./types";
import { api } from "@/lib/api";

vi.mock("@/lib/api", () => ({ api: vi.fn() }));
const step: PlanStep = {
  id: "create", step_order: 1, action_key: "create_pipeline", title: "Revenue",
  arguments_json: {}, status: "RUNNING", risk_level: "MEDIUM", requires_approval: true,
  rationale: null, evidence_json: null, preview_json: null, error_message: null, started_at: null,
  completed_at: null, result_json: { pipeline_id: "pipeline", run_id: "run" },
};
describe("workflow review", () => {
  it("renders measured rows and duration from the worker", async () => {
    vi.mocked(api).mockImplementation(async url => url.endsWith("/logs") ? { data: {
      run: {status: "SUCCEEDED"}, steps: [{id:"s", pipeline_step_id:"node", status:"SUCCEEDED",
        duration_ms: 31, rows_processed: 2, output_metadata_json:{dataset_id:"output"}}],
    }} : { data: { steps: [{id:"node", step_key:"sales"}] } });
    const finished = vi.fn();
    render(<WorkflowInspector workspaceId="workspace" step={step} onFinished={finished} />);
    const row = (await screen.findByText("sales")).closest("li")!;
    expect(row).toHaveTextContent(/Successful.*31 ms, 2 rows/);
    expect(screen.getByRole("link", {name:"View dataset"})).toHaveAttribute("href","/workspaces/workspace/data?dataset_id=output");
    expect(finished).toHaveBeenCalled();
  });
  it("saves changes against the revision being reviewed", async () => {
    const plan = { id:"plan", workspace_id:"workspace", revision:2, goal:"Review sales", steps:[step] } as AutopilotPlan;
    vi.mocked(api).mockResolvedValue({ data: {...plan, revision:3, status:"DRAFT"} });
    const saved = vi.fn();
    render(<RevisionEditor plan={plan} saved={saved}/>);
    fireEvent.change(screen.getByLabelText("Objective"), {target:{value:"Review orders"}});
    fireEvent.click(screen.getByText("Save draft and require fresh approval"));
    await waitFor(() => expect(saved).toHaveBeenCalled());
    const [, options] = vi.mocked(api).mock.calls.at(-1)!;
    expect(JSON.parse(String(options?.body))).toMatchObject({revision:2, goal:"Review orders"});
  });
});
