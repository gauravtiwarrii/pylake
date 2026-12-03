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

export const CHALLENGES = [
  {
    id: "sql-revenue",
    track: "SQL debugging",
    difficulty: "Foundation",
    points: 20,
    title: "Repair the revenue query",
    prompt: "The query below is missing a source relation. Fix it and calculate North's revenue as quantity × unit price. Missing quantities should not be imputed.",
    kind: "sql",
    starter: "SELECT region, SUM(quantity * unit_price) AS revenue\nWHERE region = 'North'\nGROUP BY region",
    expected: [{ region: "North", revenue: 234.75 }],
    hint: "A SELECT needs a FROM clause. Use the provided `orders` table.",
    explanation: "The fixed query reads from `orders`, filters North, and sums the row-level product. The one null quantity contributes no revenue; it is not silently replaced with zero.",
  },
  {
    id: "data-cleaning",
    track: "Data cleaning",
    difficulty: "Foundation",
    points: 10,
    title: "Handle a missing quantity",
    prompt: "A supplier row has a missing quantity. What is the safest receiving action before the business meaning is confirmed?",
    kind: "choice",
    choices: [
      { text: "Replace every missing value with zero, then publish revenue.", correct: false },
      { text: "Preserve the null, flag the row for review, and keep source provenance.", correct: true },
      { text: "Drop the entire source file without recording the discrepancy.", correct: false },
    ],
    hint: "A missing measurement and a measured zero communicate different facts.",
    explanation: "Preserve source evidence and the null until the producer or business contract clarifies meaning. Any imputation needs an explicit, reviewed rule.",
  },
  {
    id: "schema-contract",
    track: "Schema validation",
    difficulty: "Foundation",
    points: 10,
    title: "Catch a type drift",
    prompt: "The published contract says `quantity` is an integer. A new batch sends `unknown` in that field. What should the ingestion check do?",
    kind: "choice",
    choices: [
      { text: "Coerce it silently to zero so the pipeline can continue.", correct: false },
      { text: "Record the contract violation and quarantine or reject the affected batch for review.", correct: true },
      { text: "Rename the field to `quantity_text` and report success.", correct: false },
    ],
    hint: "A successful parser is not proof that the producer honored the data contract.",
    explanation: "Validate the observed schema and values against the declared contract. Keep the source and actionable failure evidence; do not disguise an invalid value as a valid measurement.",
  },
  {
    id: "pipeline-failure",
    track: "Pipeline diagnosis",
    difficulty: "Intermediate",
    points: 15,
    title: "Trace a failed transform",
    prompt: "The Bronze receipt exists, but a Silver step failed with `column source not found`. The latest supplier batch renamed `source` to `channel`. What is the best next action?",
    kind: "choice",
    choices: [
      { text: "Publish the previous Silver table under the latest run ID.", correct: false },
      { text: "Inspect the new schema, compare it with the contract, and make an approved mapping or reject the drift.", correct: true },
      { text: "Retry the same SQL indefinitely until the column reappears.", correct: false },
    ],
    hint: "The error points to a structural mismatch, not a transient worker outage.",
    explanation: "Compare the source schema with the versioned contract and preserve the Bronze receipt. A reviewed mapping can migrate the field; otherwise fail closed rather than publish a misleading result.",
  },
  {
    id: "quality-investigation",
    track: "Quality investigation",
    difficulty: "Intermediate",
    points: 15,
    title: "Separate deliveries from orders",
    prompt: "The file has 21 delivered rows and 20 distinct `order_id` values. Before deduplicating, what should you investigate?",
    kind: "choice",
    choices: [
      { text: "Whether the repeated order is a legitimate line/retry and what the agreed table grain is.", correct: true },
      { text: "Which row appears last in a spreadsheet and can be deleted.", correct: false },
      { text: "Whether the duplicate count should be subtracted from every monetary total.", correct: false },
    ],
    hint: "A repeated business identifier is not enough to prove two records are identical or disposable.",
    explanation: "Inspect the business grain, full-row values, source delivery metadata, and producer semantics. Preserve the raw receipt and document any deterministic deduplication rule.",
  },
  {
    id: "lakehouse-layers",
    track: "Lakehouse transformation",
    difficulty: "Intermediate",
    points: 15,
    title: "Promote without losing evidence",
    prompt: "Which layer should preserve the original uploaded source bytes before standardization?",
    kind: "choice",
    choices: [
      { text: "Bronze — immutable receipt with source metadata.", correct: true },
      { text: "Silver — overwrite the original with normalized values.", correct: false },
      { text: "Gold — keep only the latest aggregate.", correct: false },
    ],
    hint: "Start with a traceable copy of what the producer delivered.",
    explanation: "Bronze preserves the source receipt. Silver and Gold are derived, versioned products, so transformations can be audited and repeated.",
  },
  {
    id: "etl-recovery",
    track: "ETL troubleshooting",
    difficulty: "Advanced",
    points: 20,
    title: "Avoid a partial publish",
    prompt: "An ETL run writes two staging partitions, then fails on the third. The report table still points at the previous successful release. What should happen next?",
    kind: "choice",
    choices: [
      { text: "Point the report at the two new partitions and mark the run successful.", correct: false },
      { text: "Keep the last known-good release visible, mark the run failed, and reconcile or clean up staging before retry.", correct: true },
      { text: "Delete the previous release before retrying.", correct: false },
    ],
    hint: "Consumers should not see a mixture of run versions.",
    explanation: "Publish atomically after validation. Keep the last known-good output, record the failed attempt, and make recovery idempotent and observable.",
  },
  {
    id: "data-model-grain",
    track: "Data modeling",
    difficulty: "Advanced",
    points: 20,
    title: "Choose the table grain",
    prompt: "A delivery file can contain multiple product lines for one order. Your table stores one record per line. Which identifier is unsafe as the sole row key?",
    kind: "choice",
    choices: [
      { text: "`order_id` alone, because it identifies an order rather than a unique line.", correct: true },
      { text: "A composite key such as `(order_id, line_number)` when its contract guarantees uniqueness.", correct: false },
      { text: "A stable source row identifier when it is retained with provenance.", correct: false },
    ],
    hint: "Make the key match the declared grain.",
    explanation: "State the grain first. A line-level fact table needs a key that distinguishes lines; order ID alone can repeat without violating the model.",
  },
];

export function matchesExpectedRows(actual, expected) {
  if (!Array.isArray(actual) || actual.length !== expected.length) return false;
  return expected.every((wanted, index) => {
    const row = actual[index];
    return Object.entries(wanted).every(([key, value]) => {
      const actualValue = row?.[key];
      if (typeof value === "number") return typeof actualValue === "number" && Math.abs(actualValue - value) < 0.005;
      return actualValue === value;
    });
  });
}

export function validateChoice(challenge, answerIndex) {
  return challenge.kind === "choice" && challenge.choices[answerIndex]?.correct === true;
}
