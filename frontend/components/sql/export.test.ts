import { expect, test } from "vitest";
import { csvCell, toCsv, toTsv } from "./export";

test("neutralises spreadsheet formulas in text without touching numbers", () => {
  expect(csvCell("=HYPERLINK(1)")).toBe(`"'=HYPERLINK(1)"`);
  expect(csvCell("-5")).toBe(`"'-5"`);
  expect(csvCell(-5)).toBe(`"-5"`);
  expect(csvCell('say "hi"')).toBe('"say ""hi"""');
  expect(csvCell(null)).toBe('""');
});

test("keeps column order and structured values", () => {
  const table = { columns: [{ name: "b" }, { name: "a" }], rows: [{ a: 1, b: { x: [1] } }, { a: null, b: "two\tparts" }] };
  expect(toCsv(table)).toBe('"b","a"\r\n"{""x"":[1]}","1"\r\n"two\tparts",""');
  expect(toTsv(table)).toBe('b\ta\n{"x":[1]}\t1\ntwo parts\t');
});
