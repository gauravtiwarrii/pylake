import test from "node:test";
import assert from "node:assert/strict";
import { chooseWorkflow, isAllowedReadOnlySQL, validateSchema } from "../src/workflows.js";

test("workflow selection is deterministic and bounded", () => {
  assert.equal(chooseWorkflow("show sales by region").type, "sales");
  assert.equal(chooseWorkflow("profile duplicate rows").type, "quality");
  assert.equal(chooseWorkflow("normalize missing quantities").type, "cleaning");
  assert.equal(chooseWorkflow("make a data pipeline").type, "quality");
  assert.throws(() => chooseWorkflow(" "), /goal first/);
  assert.throws(() => chooseWorkflow("x".repeat(501)), /500 characters/);
});

test("generated SQL allowlist rejects write and external-reader statements", () => {
  assert.equal(isAllowedReadOnlySQL("SELECT region FROM orders"), true);
  assert.equal(isAllowedReadOnlySQL("WITH x AS (SELECT 1) SELECT * FROM x"), true);
  assert.equal(isAllowedReadOnlySQL("COPY orders TO 'x.csv'"), false);
  assert.equal(isAllowedReadOnlySQL("SELECT * FROM read_csv('x.csv')"), false);
  assert.equal(isAllowedReadOnlySQL("SELECT 1; DROP TABLE orders"), false);
});

test("schema validation reports every missing required field", () => {
  assert.deepEqual(validateSchema(["order_id", "region", "quantity", "unit_price"]), { valid: true, missing: [] });
  assert.deepEqual(validateSchema(["order_id", "region"]), { valid: false, missing: ["quantity", "unit_price"] });
});
