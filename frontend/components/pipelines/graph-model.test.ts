import { expect, test } from "vitest";
import { orderSteps, stepProblem, wouldCycle, type Step } from "./graph-model";

const step = (key: string, order: number, dependencies: string[] = [], change: Partial<Step> = {}): Step => ({
  id: key, step_key: key, name: key, step_type: "SQL_QUERY", execution_order: order, configuration_json: { sql: "SELECT 1" }, dependencies_json: dependencies, ...change,
});

test("refuses connections that would close a loop", () => {
  const steps = [step("a", 1), step("b", 2, ["a"]), step("c", 3, ["b"]), step("d", 4)];
  expect(wouldCycle(steps, "c", "a")).toBe(true);
  expect(wouldCycle(steps, "a", "a")).toBe(true);
  expect(wouldCycle(steps, "a", "c")).toBe(false);
  expect(wouldCycle(steps, "d", "a")).toBe(false);
});

test("numbers steps so dependencies always run first", () => {
  const ordered = orderSteps([step("late", 1, ["early"]), step("early", 2), step("other", 3)]);
  expect(ordered.map((item) => [item.step_key, item.execution_order])).toEqual([["early", 1], ["late", 2], ["other", 3]]);
});

test("names what a step still needs", () => {
  expect(stepProblem(step("a", 1, [], { configuration_json: { sql: " " } }))).toBe("Write a query");
  expect(stepProblem(step("a", 1, [], { step_type: "TRANSFORM", configuration_json: { table_name: "t", operation: "sort" } }))).toBe("Choose columns");
  expect(stepProblem(step("a", 1, [], { step_type: "TRANSFORM", configuration_json: { table_name: "t", operation: "deduplicate" } }))).toBe("");
  const output = { sql: "SELECT * FROM input_rows", input_step: "src", output_name: "clean", target_layer: "SILVER" };
  expect(stepProblem(step("a", 1, [], { step_type: "MATERIALIZE", configuration_json: output }))).toBe("Choose an input step");
  expect(stepProblem(step("a", 1, ["src"], { step_type: "MATERIALIZE", configuration_json: output }))).toBe("");
  expect(stepProblem(step("a", 1, ["src"], { step_type: "MATERIALIZE", configuration_json: { ...output, output_name: "2 bad" } }))).toBe("Name the output table");
});
