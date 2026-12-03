export const SAMPLE_CSV = `order_id,region,quantity,unit_price,source
1001,North,4,12.5,web
1002,South,2,18.0,store
1003,North,3,7.25,web
1004,West,,9.5,store
1005,East,6,5.0,web
1006,South,1,44.0,web
1007,East,2,13.75,store
1008,North,5,8.0,web
1009,West,3,22.0,store
1010,South,4,6.5,web
1011,East,2,15.0,web
1012,North,1,32.0,store
1013,West,7,4.0,web
1014,South,3,11.0,store
1015,East,4,9.25,web
1016,North,2,18.5,store
1017,West,1,56.0,web
1018,South,5,7.0,web
1019,East,3,12.0,store
1020,North,4,6.75,web
1020,North,4,6.75,web`;

const templates = {
  quality: {
    label: "Quality triage",
    match: /quality|null|missing|duplicate|validate|profile/i,
    title: "Profile and validate retail orders",
    rationale: "The goal asks for quality or completeness checks; profile the source before deriving a result.",
    sql: "SELECT COUNT(*) AS delivered_rows, COUNT(DISTINCT order_id) AS unique_orders, COUNT(*) - COUNT(quantity) AS missing_quantities FROM orders",
    nodes: [
      ["source", "Inspect Bronze receipt", "Read source metadata; do not overwrite the receipt."],
      ["schema", "Validate expected fields", "Check order_id, region, quantity, and unit_price."],
      ["quality", "Profile nulls and duplicates", "Report missing quantity and repeated order IDs."],
      ["report", "Preview quality report", "Return counts for human review; no publish occurs."],
    ],
  },
  cleaning: {
    label: "Null-safe cleaning",
    match: /clean|standard|silver|normalize/i,
    title: "Build a null-safe Silver preview",
    rationale: "The goal mentions cleaning; preserve the source while filtering invalid measures into a derived preview.",
    sql: "SELECT LOWER(TRIM(region)) AS region, COUNT(*) AS valid_rows, SUM(quantity) AS units, ROUND(SUM(quantity * unit_price), 2) AS revenue FROM orders WHERE TRY_CAST(quantity AS DOUBLE) > 0 AND TRY_CAST(unit_price AS DOUBLE) >= 0 GROUP BY LOWER(TRIM(region)) ORDER BY revenue DESC",
    nodes: [
      ["source", "Read Bronze source", "Keep source rows unchanged and traceable."],
      ["contract", "Validate required schema", "Confirm the expected business columns exist."],
      ["silver", "Normalize and filter", "Standardize region; exclude null or non-positive quantities."],
      ["preview", "Inspect Silver metrics", "Preview derived rows without persisting a version."],
    ],
  },
  sales: {
    label: "Regional sales",
    match: /sales|revenue|region|aggregate|gold/i,
    title: "Preview revenue by region",
    rationale: "The goal requests a sales view; validate the source, then aggregate valid quantities by region.",
    sql: "SELECT region, COUNT(*) AS valid_orders, SUM(quantity) AS units, ROUND(SUM(quantity * unit_price), 2) AS revenue FROM orders WHERE quantity IS NOT NULL AND quantity > 0 GROUP BY region ORDER BY revenue DESC",
    nodes: [
      ["source", "Inspect Bronze receipt", "Confirm available delivery rows."],
      ["quality", "Check quantity completeness", "Exclude records without a measured quantity."],
      ["aggregate", "Aggregate regional sales", "Calculate units and revenue per region."],
      ["gold", "Review Gold preview", "Show result rows for approval before any publish."],
    ],
  },
};

export function chooseWorkflow(goal) {
  const text = String(goal ?? "").trim();
  if (!text) throw new Error("Describe the workflow goal first.");
  if (text.length > 500) throw new Error("Keep the demo goal under 500 characters.");
  const type = templates.cleaning.match.test(text)
    ? "cleaning"
    : templates.sales.match.test(text)
      ? "sales"
      : "quality";
  const template = templates[type];
  return {
    goal: text,
    type,
    ...template,
    generatedBy: "Deterministic keyword rules",
  };
}

export function isAllowedReadOnlySQL(value) {
  const query = String(value ?? "").trim().replace(/;\s*$/, "");
  const blocked = /\b(attach|call|copy|create|delete|drop|export|import|install|load|pragma|read_csv|read_json|read_parquet|update|httpfs|glob|parquet_scan|query_table)\b/i;
  return query.length <= 4000 && /^(select|with)\b/i.test(query) && !/[;]/.test(query) && !blocked.test(query);
}

export function validateSchema(columnNames) {
  const required = ["order_id", "region", "quantity", "unit_price"];
  const available = new Set(columnNames);
  return {
    valid: required.every((name) => available.has(name)),
    missing: required.filter((name) => !available.has(name)),
  };
}
