import { describe, expect, it } from "vitest";
import { byRegion, csv, delivered, orders, repeats, revenue, total } from "./sample";

describe("public sample data", () => {
  it("drops the repeated order lines and nothing else", () => {
    expect(repeats).toBe(2);
    expect(orders).toHaveLength(8);
    expect(new Set(orders.map((order) => order.order_id)).size).toBe(8);
  });
  it("computes the revenue shown on the landing page", () => {
    expect(revenue.map(({ region, orders: count, value }) => [region, count, value])).toEqual([["West", 3, 750], ["North", 2, 440], ["East", 2, 315], ["South", 1, 185]]);
    expect(byRegion(total, delivered).find((row) => row.region === "North")?.value).toBe(880);
  });
  it("prints the raw file with one header line", () => {
    expect(csv.split("\n")).toHaveLength(delivered.length + 1);
  });
});
