import test from "node:test";
import assert from "node:assert/strict";
import { CHALLENGES, matchesExpectedRows, validateChoice } from "../src/challenges.js";

test("SQL benchmark accepts equivalent numeric results within rounding tolerance", () => {
  const challenge = CHALLENGES.find((item) => item.id === "sql-revenue");
  assert.equal(matchesExpectedRows([{ region: "North", revenue: 234.751 }], challenge.expected), true);
  assert.equal(matchesExpectedRows([{ region: "North", revenue: 234.8 }], challenge.expected), false);
  assert.equal(matchesExpectedRows([{ region: "South", revenue: 234.75 }], challenge.expected), false);
  assert.equal(matchesExpectedRows([], challenge.expected), false);
});

test("choice benchmarks have one verified correct option", () => {
  const choices = CHALLENGES.filter((challenge) => challenge.kind === "choice");
  assert.equal(choices.length, 7);
  for (const challenge of choices) {
    const correct = challenge.choices.flatMap((choice, index) => choice.correct ? [index] : []);
    assert.equal(correct.length, 1, `${challenge.id} should have one verified answer`);
    assert.equal(validateChoice(challenge, correct[0]), true);
    assert.equal(validateChoice(challenge, (correct[0] + 1) % challenge.choices.length), false);
  }
});
