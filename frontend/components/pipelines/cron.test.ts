import { expect, test } from "vitest";
import { describeCron, toCron, wallClock } from "./cron";

const draft = { time: "06:05", day: 1, cron: "*/15 9-17 * * *" };

test("writes and reads back every friendly schedule", () => {
  expect(toCron({ ...draft, frequency: "hourly" })).toBe("5 * * * *");
  expect(describeCron(toCron({ ...draft, frequency: "hourly" }))).toBe("Every hour at :05");
  expect(describeCron(toCron({ ...draft, frequency: "daily" }))).toBe("Every day at 06:05");
  expect(describeCron(toCron({ ...draft, frequency: "weekdays" }))).toBe("Weekdays at 06:05");
  expect(describeCron(toCron({ ...draft, frequency: "weekly" }))).toBe("Every Monday at 06:05");
  expect(describeCron(toCron({ ...draft, frequency: "monthly" }))).toBe("Monthly on day 1 at 06:05");
});

test("shows an unusual expression as written instead of guessing", () => {
  expect(describeCron(toCron({ ...draft, frequency: "custom" }))).toBe("*/15 9-17 * * *");
  expect(describeCron("0 6 1 * 1")).toBe("0 6 1 * 1");
});

test("shows the stored wall-clock time without shifting it", () => {
  expect(wallClock("2026-12-24T06:00:00")).toMatch(/0?6:00/);
  expect(wallClock(null)).toBe("Not scheduled");
});
