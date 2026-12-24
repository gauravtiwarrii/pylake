import { expect, it } from "vitest";
import { formatBytes, formatDuration, parseDate, plural, timeAgo } from "./format";

it("reads timestamps without an offset as UTC", () => {
  expect(parseDate("2026-12-23T20:22:57.192609").toISOString()).toBe("2026-12-23T20:22:57.192Z");
  expect(parseDate("2026-12-23T20:22:57+05:30").toISOString()).toBe("2026-12-23T14:52:57.000Z");
  expect(parseDate("2026-12-23T20:22:57Z").toISOString()).toBe("2026-12-23T20:22:57.000Z");
});

it("formats relative time, sizes, durations and counts", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  expect(timeAgo("2026-12-23T11:59:40", now)).toBe("just now");
  expect(timeAgo("2026-12-23T09:00:00", now)).toBe("3 hours ago");
  expect(formatBytes(1536)).toBe("1.5 KB");
  expect(formatDuration(850)).toBe("850 ms");
  expect(formatDuration(null)).toBe("–");
  expect(formatDuration(62_000)).toBe("1 min 2 s");
  expect(plural(1, "table")).toBe("1 table");
  expect(plural(1200, "table")).toBe("1,200 tables");
});
