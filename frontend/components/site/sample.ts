/** Ten delivered lines, two of them repeats. Every number on the public site is worked out from these. */
export type Order = { order_id: number; region: string; amount: number; ordered_at: string };

export const delivered: Order[] = [
  { order_id: 1001, region: "West", amount: 210, ordered_at: "2026-03-02" },
  { order_id: 1002, region: "North", amount: 180, ordered_at: "2026-03-02" },
  { order_id: 1002, region: "North", amount: 180, ordered_at: "2026-03-02" },
  { order_id: 1003, region: "East", amount: 150, ordered_at: "2026-03-03" },
  { order_id: 1004, region: "West", amount: 310, ordered_at: "2026-03-03" },
  { order_id: 1005, region: "South", amount: 185, ordered_at: "2026-03-04" },
  { order_id: 1006, region: "North", amount: 260, ordered_at: "2026-03-04" },
  { order_id: 1006, region: "North", amount: 260, ordered_at: "2026-03-04" },
  { order_id: 1007, region: "East", amount: 165, ordered_at: "2026-03-05" },
  { order_id: 1008, region: "West", amount: 230, ordered_at: "2026-03-05" },
];
export const isRepeat = (order: Order, index: number, all: Order[]) => all.findIndex((item) => item.order_id === order.order_id) < index;
export const orders = delivered.filter((order, index, all) => !isRepeat(order, index, all));
export const repeats = delivered.length - orders.length;
export const csv = ["Order ID,Region,Amount,Ordered At", ...delivered.map((order) => Object.values(order).join(","))].join("\n");

export function byRegion(measure: (amounts: number[]) => number, rows: Order[] = orders) {
  const regions = new Map<string, number[]>();
  for (const { region, amount } of rows) regions.set(region, [...(regions.get(region) ?? []), amount]);
  return [...regions].map(([region, amounts]) => ({ region, orders: amounts.length, value: measure(amounts) }))
    .sort((a, b) => b.value - a.value || a.region.localeCompare(b.region));
}
export const total = (amounts: number[]) => amounts.reduce((sum, amount) => sum + amount, 0);
export const revenue = byRegion(total);
