import { expect, test } from "vitest";
import { buildTransform, emptyDraft } from "./transform";

const columns = [{ name: "id", type: "Int64" }, { name: "price", type: "Float64" }, { name: "paid", type: "Boolean" }, { name: "city", type: "String" }];
const build = (change: Partial<typeof emptyDraft>) => buildTransform({ ...emptyDraft, ...change }, columns);

test("sends filter values as the column's own type", () => {
  expect(build({ operation: "filter", column: "id", filterOperator: "gte", value: "10" }).configuration).toEqual({ expression: { column: "id", operator: "gte", value: 10 } });
  expect(build({ operation: "filter", column: "price", value: "9.5" }).configuration).toEqual({ expression: { column: "price", operator: "eq", value: 9.5 } });
  expect(build({ operation: "filter", column: "paid", value: "TRUE" }).configuration).toEqual({ expression: { column: "paid", operator: "eq", value: true } });
  expect(build({ operation: "filter", column: "city", value: "10" }).configuration).toEqual({ expression: { column: "city", operator: "eq", value: "10" } });
});

test("explains what is missing instead of sending an invalid request", () => {
  expect(build({ operation: "filter", column: "id", value: "1.5" }).error).toMatch(/whole number/);
  expect(build({ operation: "filter", column: "id", value: "ten" }).error).toMatch(/whole number/);
  expect(build({ operation: "calculated", column: "price", newName: "tax" }).error).toBeTruthy();
  expect(build({ operation: "rename", column: "id", newName: "city" }).error).toMatch(/already exists/);
  expect(build({ operation: "drop", columns: ["id", "price", "paid", "city"] }).error).toMatch(/at least one/);
  expect(build({ operation: "select" }).error).toBeTruthy();
});

test("keeps the request shape of every operation", () => {
  expect(build({}).configuration).toEqual({});
  expect(build({ columns: ["id", "gone"] }).configuration).toEqual({ columns: ["id"] });
  expect(build({ operation: "sort", columns: ["id"], descending: true }).configuration).toEqual({ columns: ["id"], descending: true });
  expect(build({ operation: "cast", column: "id", castType: "string" }).configuration).toEqual({ columns: { id: "string" } });
  expect(build({ operation: "fill_null", column: "price", value: "0" }).configuration).toEqual({ columns: ["price"], value: 0 });
  expect(build({ operation: "calculated", column: "price", newName: "tax", operand: "0.2", calculatedOperator: "multiply" }).configuration).toEqual({ name: "tax", source_column: "price", operator: "multiply", operand: 0.2 });
});
