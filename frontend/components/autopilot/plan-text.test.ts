import { describe, expect, it } from "vitest";
import { actionTemplate, planProgress, planTitle, withResource } from "./plan-text";

describe("plan text", () => {
  it("names a plan by its first request, not the whole exchange", () => {
    expect(planTitle("user: Clean orders\nassistant: Which rules?\nKeep the first row")).toBe("Clean orders");
    expect(planTitle("Profile sales")).toBe("Profile sales");
  });
  it("never shows a run as done unless it succeeded", () => {
    expect(planProgress("SUCCEEDED")).toEqual({ done: 4, stopped: false });
    for (const status of ["RUNNING", "FAILED", "CANCELLED"] as const) expect(planProgress(status).done).toBeLessThan(4);
    expect(planProgress("REJECTED")).toEqual({ done: 1, stopped: true });
  });
  it("writes the chosen resource where each action expects it", () => {
    expect(withResource("promote_table", actionTemplate("promote_table").values, "t1")).toMatchObject({ table_id: "t1", target_layer: "SILVER" });
    expect(withResource("create_pipeline", actionTemplate("create_pipeline").values, "d1")).toMatchObject({ steps: [{ configuration: { dataset_id: "d1" } }] });
    expect(withResource("run_readonly_sql", { sql: "SELECT 1" }, "x")).toEqual({ sql: "SELECT 1" });
  });
});
