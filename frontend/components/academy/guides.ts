export const guides = [
  {
    slug: "retail-ingestion",
    title: "Receive and inspect a retail CSV",
    summary: "Upload the Academy fixture, inspect field types and identify the source used by the receiving lab.",
    sections: [
      ["Create the receiving workspace", "Enroll in Receiving Retail Orders. Select Create receiving workspace in the lesson or lab. Open Data Explorer takes you to the dedicated course workspace. Download orders.csv and keep its filename."],
      ["Inspect the receipt", "Choose Upload dataset, browse to the downloaded file and submit. Select the completed dataset. Overview contains its metadata and original download. Preview shows a bounded sample. Schema lists the observed field names, types and nullability."],
      ["Source selection", "When you build the pipeline, the lab checks the latest completed orders.csv uploaded by your account in the assigned workspace. The four headers and the five supplied rows must match, including the repeat and the missing field. The worker consumes that dataset. Reupload a fresh copy in the course workspace if source validation fails."],
      ["Expected report", "Grouping all deliveries gives East three delivered and three measured quantities, and West two delivered and one measured. Gold should contain East with zero missing quantities and West with one. Verify the stored result after the worker succeeds."],
    ],
  },
  {
    slug: "getting-started",
    title: "Start your first course",
    summary: "Create an account and resume a lesson.",
    sections: [
      [
        "Choose your starting point",
        "Open Academy, select Learning paths, then Data Engineering Foundations. Preview a lesson to see its objective, source example and practice task. Introduction to Data Engineering has no course prerequisite.",
      ],
      [
        "Save progress",
        "Use Create account or Sign in from the course. Select Enroll in course, then Resume learning. Work through the example and answer the knowledge check. A correct answer saves completion and unlocks the next check.",
      ],
      [
        "Return to your work",
        "My learning lists your enrolled courses. Resume learning opens the first unfinished lesson. Saved notes and bookmarks live with each lesson and follow your account across sessions.",
      ],
    ],
  },
  {
    slug: "orders-dataset",
    title: "Understand the orders dataset",
    summary: "Read the source contract and reason about delivery retries.",
    sections: [
      [
        "Schema and grain",
        "Each row represents a delivery of one order. order_id identifies the business order, region is the reporting group, quantity is a nullable integer, and unit_price is a whole-number unit price. The five-row fixture contains one repeated delivery and one unknown quantity.",
      ],
      [
        "Check the business rule",
        "For regional revenue, remove duplicate deliveries before multiplying a positive quantity by its price. Two different order IDs can have identical line values. For reconciliation, count valid unique order IDs per region.",
      ],
      [
        "Inspect a source",
        "Run SELECT order_id, COUNT(*) AS deliveries FROM orders GROUP BY order_id in the course SQL editor. Order 1 has two deliveries. Compare the quantity field of order 4 with a positive quantity before deciding which records enter the published metric.",
      ],
    ],
  },
  {
    slug: "pipeline-lab",
    title: "Run and verify a pipeline",
    summary: "Follow the native worker from Bronze input to Gold Parquet.",
    sections: [
      [
        "Practice and submit",
        "Open the SQL and pipeline lab. Run SQL displays results from DuckDB. Submit SQL also grades alternate source rows. Use a single SELECT against orders. Nested SELECTs support deduplication before aggregation.",
      ],
      [
        "Queue the work",
        "After SQL passes, choose Build and run pipeline. PyLake provisions a private course workspace and a Bronze orders dataset, then queues a source and materialization step. Open workspace pipeline to inspect the graph, step status and run history.",
      ],
      [
        "Verify the file",
        "Choose Check or retry run to refresh. When the worker reports SUCCEEDED, select Verify published output. The grader opens the resulting Gold Parquet version and compares its keyed values. An accepted or queued run alone earns no lab credit.",
      ],
      [
        "Diagnose a queued run",
        "A queued job needs a PyLake worker connected to the same application database and storage as the API. Start the worker following the repository setup instructions, then refresh the run status. Inspect failed step details in the workspace before retrying.",
      ],
    ],
  },
  {
    slug: "certificates",
    title: "Earn and verify a certificate",
    summary: "Check scoring, privacy and the issuer record.",
    sections: [
      [
        "Eligibility",
        "Pass every lesson check and verify the lab result before submitting the five-question assessment. Four correct answers reach the 80% threshold. The attempt history records your score and topics to revisit.",
      ],
      [
        "Download and share",
        "A passing attempt issues one certificate for your enrollment and curriculum version. Download the PDF in Assessment and certificate. Turn on public verification to share your name, course and issue date through a unique URL or the QR code.",
      ],
      [
        "Withdraw sharing",
        "Clear the public verification checkbox to withdraw the public record. Your account retains its progress and PDF. A private or unknown identifier returns the same unavailable message.",
      ],
    ],
  },
];
