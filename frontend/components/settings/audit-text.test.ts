import { expect, it } from "vitest";
import { describeAction, describeMetadata, targetLink } from "./audit-text";

it("describes known events and still reads unknown ones", () => {
  expect(describeAction("DATASET_VERSION_PROMOTED")).toBe("Promoted a table version");
  expect(describeAction("REGION_ARCHIVED")).toBe("Region archived");
});

it("summarises metadata without identifiers or hashes", () => {
  expect(describeMetadata({ status: "SUCCEEDED", run_id: "abc", revision: 1 })).toBe("Successful");
  expect(describeMetadata({ role: "EDITOR" })).toBe("Now editor");
  expect(describeMetadata({ plan_hash: "89ac" })).toBe("");
  expect(describeMetadata(null)).toBe("");
});

it("links to the affected item only while it exists", () => {
  expect(targetLink("w", { action: "PIPELINE_CREATED", target_type: "pipeline", target_id: "p" })).toBe("/workspaces/w/pipelines?pipeline=p");
  expect(targetLink("w", { action: "PIPELINE_DELETED", target_type: "pipeline", target_id: "p" })).toBeUndefined();
  expect(targetLink("w", { action: "PIPELINE_SCHEDULE_CREATED", target_type: "schedule", target_id: null })).toBeUndefined();
});
