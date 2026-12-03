import * as duckdb from "@duckdb/duckdb-wasm";
import "./style.css";

const SAMPLE = `order_id,region,quantity,unit_price,source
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

const app = document.querySelector("#main");
const toast = document.querySelector("#toast");
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_QUERY_CHARS = 4000;
const MAX_RESULT_ROWS = 500;
let db;
let conn;
let currentView = "overview";
let currentRows = [];
let currentColumns = [];
let datasetName = "retail_orders";
let sourceLabel = "Synthetic retail orders";
let toastTimer;

const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));

function notify(message, error = false) {
  toast.textContent = message;
  toast.classList.toggle("error", error);
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 3600);
}

function errorPanel(error) {
  const message = error instanceof Error ? error.message : String(error);
  return `<div class="error-panel" role="alert"><strong>That action could not be completed.</strong><p>${escapeHTML(message)}</p><small>No data was sent to a server.</small></div>`;
}

function tableMarkup(rows, columns = Object.keys(rows[0] ?? {})) {
  if (!rows.length) return `<div class="empty-state"><span>∅</span><strong>No rows to show</strong><small>Try another query or load a dataset.</small></div>`;
  const safeColumns = columns.slice(0, 20);
  return `<div class="table-wrap"><table><thead><tr>${safeColumns.map((column) => `<th>${escapeHTML(column)}</th>`).join("")}</tr></thead><tbody>${rows.slice(0, 100).map((row) => `<tr>${safeColumns.map((column) => `<td>${escapeHTML(row[column])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function quoteIdentifier(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

async function rowsFor(sql) {
  const result = await conn.query(sql);
  return result.toArray().map((row) => row.toJSON());
}

async function profileTable() {
  const schema = await rowsFor(`DESCRIBE ${quoteIdentifier(datasetName)}`);
  const columns = schema.map((column) => column.column_name);
  if (!columns.length) return { schema, rowCount: 0, missing: 0, uniqueOrders: null };
  const missingExpression = columns.map((column) =>
    `(COUNT(*) - COUNT(${quoteIdentifier(column)}))`,
  ).join(" + ");
  const uniqueExpression = columns.includes("order_id")
    ? `COUNT(DISTINCT ${quoteIdentifier("order_id")})`
    : "NULL";
  const [values] = await rowsFor(
    `SELECT COUNT(*) AS row_count, (${missingExpression}) AS missing_values, ${uniqueExpression} AS unique_orders FROM ${quoteIdentifier(datasetName)}`,
  );
  return {
    schema,
    rowCount: Number(values.row_count),
    missing: Number(values.missing_values ?? 0),
    uniqueOrders: values.unique_orders === null ? null : Number(values.unique_orders),
  };
}

async function initializeDuckDB() {
  const bundles = duckdb.getJsDelivrBundles();
  const bundle = await duckdb.selectBundle(bundles);
  if (!bundle.mainWorker || !bundle.mainModule) throw new Error("DuckDB-Wasm could not select a browser bundle.");
  const workerSource = `importScripts(${JSON.stringify(bundle.mainWorker)});`;
  const workerURL = URL.createObjectURL(new Blob([workerSource], { type: "text/javascript" }));
  const worker = new Worker(workerURL);
  try {
    db = new duckdb.AsyncDuckDB(new duckdb.ConsoleLogger(), worker);
    await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
    conn = await db.connect();
    await loadText(SAMPLE, "sample.csv", "csv", "retail_orders");
  } finally {
    URL.revokeObjectURL(workerURL);
  }
}

async function loadText(text, name, format, table = "uploaded_data") {
  const fileName = `pylake-${Date.now()}.${format}`;
  await db.registerFileText(fileName, text);
  const reader = format === "json"
    ? `read_json_auto('${fileName}', maximum_object_size=1000000)`
    : `read_csv_auto('${fileName}', header=true, sample_size=1000)`;
  await conn.query(`CREATE OR REPLACE TABLE "${table}" AS SELECT * FROM ${reader}`);
  const counts = await rowsFor(`SELECT COUNT(*) AS row_count FROM "${table}"`);
  if (Number(counts[0]?.row_count ?? 0) > 1_000_000) {
    await conn.query(`DROP TABLE "${table}"`);
    throw new Error("This demo limits datasets to one million rows.");
  }
  datasetName = table;
  sourceLabel = name;
  currentRows = await rowsFor(`SELECT * FROM "${datasetName}" LIMIT 100`);
  currentColumns = Object.keys(currentRows[0] ?? {});
}

function validateReadOnlyQuery(value) {
  const query = value.trim().replace(/;\s*$/, "");
  if (!query || query.length > MAX_QUERY_CHARS) throw new Error(`Enter a query of up to ${MAX_QUERY_CHARS} characters.`);
  if (!/^(select|with)\b/i.test(query)) throw new Error("Only SELECT queries and read-only CTEs are supported.");
  if (/[;]/.test(query)) throw new Error("Run one SQL statement at a time.");
  const blocked = /\b(attach|call|copy|create|delete|drop|export|import|install|load|pragma|read_csv|read_json|read_parquet|update|vacuum|writefile|httpfs|glob|parquet_scan|sqlite_scan|postgres_scan|mysql_scan|query_table|read_blob)\b/i;
  if (blocked.test(query)) throw new Error("This browser demo blocks data-changing statements and external file/network readers.");
  return query;
}

async function runQuery(sql) {
  const query = validateReadOnlyQuery(sql);
  const result = await rowsFor(`SELECT * FROM (${query}) AS pylake_result LIMIT ${MAX_RESULT_ROWS + 1}`);
  const truncated = result.length > MAX_RESULT_ROWS;
  currentRows = result.slice(0, MAX_RESULT_ROWS);
  currentColumns = Object.keys(currentRows[0] ?? {});
  return { rows: currentRows, columns: currentColumns, truncated };
}

function renderOverview() {
  return `<section class="page-head">
    <div><div class="eyebrow"><span class="pulse"></span> BROWSER-ONLY PRODUCT TOUR</div><h1>Your lakehouse,<br><span>ready to explore.</span></h1>
    <p>Start with a synthetic retail dataset. Profile it, query it, and preview a Bronze → Silver → Gold workflow — right here in your browser.</p></div>
    <div class="hero-actions"><button class="button primary" data-go="explorer">Explore sample <span>→</span></button><button class="button secondary" data-go="sql">Open SQL workspace</button></div>
  </section>
  <div class="feature-strip"><span>✳ DuckDB-Wasm</span><span>⌑ No sign-in</span><span>◉ Data stays local</span><span class="demo-label">DEMO MODE</span></div>
  <section class="stat-grid" aria-label="Dataset summary">
    <article class="stat-card"><small>ACTIVE DATASET</small><strong id="metric-name">Retail orders</strong><span>${escapeHTML(sourceLabel)}</span></article>
    <article class="stat-card"><small>DELIVERED ROWS</small><strong id="metric-rows">—</strong><span>including one duplicate</span></article>
    <article class="stat-card"><small>QUALITY SIGNALS</small><strong id="metric-nulls">—</strong><span>missing values to review</span></article>
    <article class="stat-card"><small>QUERY ENGINE</small><strong>DuckDB</strong><span>runs client-side in WASM</span></article>
  </section>
  <section class="content-grid">
    <article class="panel journey-panel"><div class="panel-heading"><div><p class="eyebrow">LAKEHOUSE FLOW</p><h2>One source. Three trusted layers.</h2></div><button class="text-button" data-go="pipeline">Preview pipeline ↗</button></div>
      <div class="layer-flow"><div class="layer bronze"><span>01</span><strong>Bronze</strong><small>Preserve the receipt</small></div><i>→</i><div class="layer silver"><span>02</span><strong>Silver</strong><small>Standardize records</small></div><i>→</i><div class="layer gold"><span>03</span><strong>Gold</strong><small>Publish useful metrics</small></div></div>
      <div class="flow-foot"><span class="status-dot"></span> Preview runs against in-memory browser tables only.</div>
    </article>
    <article class="panel prompt-panel"><div class="panel-heading"><div><p class="eyebrow">GUIDED START</p><h2>Try a question</h2></div><span class="spark">✳</span></div>
      <button class="prompt-chip" data-sql="SELECT region, SUM(quantity * unit_price) AS revenue FROM retail_orders GROUP BY region ORDER BY revenue DESC">Which region has the most revenue?</button>
      <button class="prompt-chip" data-sql="SELECT COUNT(*) AS delivered_rows, COUNT(DISTINCT order_id) AS unique_orders FROM retail_orders">How many distinct orders were delivered?</button>
      <button class="prompt-chip" data-sql="SELECT COUNT(*) AS missing_quantity FROM retail_orders WHERE quantity IS NULL">Are any quantities missing?</button>
      <p class="hint">Questions open the SQL workspace with an editable query. No AI inference is used.</p>
    </article>
  </section>
  <section class="panel preview-panel"><div class="panel-heading"><div><p class="eyebrow">DATA PREVIEW</p><h2>Recent deliveries</h2></div><button class="text-button" data-go="explorer">Open explorer ↗</button></div><div id="preview-table"></div></section>
  <section class="link-grid">
    <a class="link-card" href="https://huggingface.co/spaces/Pylake/Engineering-Arena"><span class="link-icon">◎</span><div><small>INTERACTIVE PRACTICE</small><strong>Engineering Arena</strong><p>Debug SQL, validate schemas, and investigate quality issues.</p></div><b>↗</b></a>
    <a class="link-card" href="https://huggingface.co/spaces/Pylake/Autopilot"><span class="link-icon">⤳</span><div><small>WORKFLOW PREVIEW</small><strong>Autopilot</strong><p>Turn a goal into an explainable plan with human approval.</p></div><b>↗</b></a>
    <a class="link-card" href="https://pylake.hellogaurav.me/academy"><span class="link-icon">⌂</span><div><small>LEARNING PATH</small><strong>PyLake Academy</strong><p>Explore the verified retail-ingestion course in PyLake.</p></div><b>↗</b></a>
  </section>
  <footer class="page-footer"><span>PyLake Technologies · Open-source data engineering</span><a href="https://github.com/gauravtiwarrii/pylake">Source code ↗</a></footer>`;
}

function renderExplorer() {
  return `<section class="page-head compact"><div><div class="eyebrow">WORKSPACE / DATA EXPLORER</div><h1>Inspect your data.</h1><p>Load a local CSV or JSON file (maximum 5 MB). Files are parsed in this tab and never uploaded.</p></div></section>
  <section class="panel explorer-toolbar"><div><span class="table-icon">▤</span><div><strong id="table-name">${escapeHTML(datasetName)}</strong><small id="source-name">${escapeHTML(sourceLabel)} · ${currentRows.length} rows shown</small></div></div>
    <label class="button secondary file-button">Load CSV / JSON<input id="file-input" type="file" accept=".csv,.json, text/csv, application/json" /></label></section>
  <section class="panel"><div class="panel-heading"><div><p class="eyebrow">ROW PREVIEW</p><h2>First ${Math.min(currentRows.length, 100)} rows</h2></div><span class="quiet-tag">BROWSER MEMORY</span></div><div id="data-table">${tableMarkup(currentRows, currentColumns)}</div></section>
  <section class="panel"><div class="panel-heading"><div><p class="eyebrow">PROFILE</p><h2>Quality signals</h2></div><button class="text-button" id="profile-refresh">Refresh profile ↻</button></div><div id="profile-grid" class="profile-grid"><div class="loading-inline">Calculating profile…</div></div></section>
  <div id="explorer-error"></div>`;
}

function renderSQL() {
  return `<section class="page-head compact"><div><div class="eyebrow">WORKSPACE / SQL EDITOR</div><h1>Ask the data directly.</h1><p>Read-only SQL executes locally with DuckDB-Wasm. Results are capped at ${MAX_RESULT_ROWS.toLocaleString()} rows.</p></div><span class="engine-badge"><span class="status-dot"></span> DUCKDB-WASM</span></section>
  <section class="panel sql-panel"><div class="editor-head"><span class="editor-dot"></span><strong>Query</strong><span class="editor-table">table: <code>${escapeHTML(datasetName)}</code></span></div>
    <textarea id="sql-editor" aria-label="Read-only SQL query" spellcheck="false">SELECT region, SUM(quantity * unit_price) AS revenue
FROM ${escapeHTML(datasetName)}
GROUP BY region
ORDER BY revenue DESC</textarea>
    <div class="editor-actions"><span class="hint">SELECT only · one statement · ${MAX_QUERY_CHARS.toLocaleString()} character limit</span><button class="button primary" id="run-query"><span>▶</span> Run query</button></div>
    <div id="sql-error"></div>
  </section>
  <section class="panel results-panel"><div class="panel-heading"><div><p class="eyebrow">RESULTS</p><h2>Query output</h2></div><div class="result-actions"><span id="result-count" class="quiet-tag">Not run yet</span><button class="button small secondary" id="export-csv" disabled>Export CSV</button><button class="button small secondary" id="export-parquet" disabled>Export Parquet</button></div></div><div id="query-results"><div class="empty-state"><span>⌘</span><strong>Ready when you are</strong><small>Run the sample query or edit it above.</small></div></div></section>`;
}

function renderPipeline() {
  return `<section class="page-head compact"><div><div class="eyebrow">WORKSPACE / PIPELINE PREVIEW</div><h1>From receipt to insight.</h1><p>A deterministic transformation demo using the current in-browser dataset. No API, queue, or persistent storage is involved.</p></div><button class="button primary" id="run-pipeline">▶ Run preview</button></section>
  <section class="pipeline-canvas"><div class="pipeline-edge"></div>
    <article class="pipeline-node source"><small>INGEST · COMPLETE</small><span class="node-icon">▤</span><strong>retail_orders</strong><p>Read ${currentRows.length} preview rows from ${escapeHTML(sourceLabel)}.</p><span class="node-state">SOURCE READY</span></article>
    <article class="pipeline-node transform"><small>TRANSFORM · PREVIEW</small><span class="node-icon">⌁</span><strong>silver_orders</strong><p>Normalize region; exclude records with missing or non-positive quantities.</p><span class="node-state">AWAITING RUN</span></article>
    <article class="pipeline-node output"><small>AGGREGATE · PREVIEW</small><span class="node-icon">◫</span><strong>gold_regional_sales</strong><p>Sum units and revenue by region.</p><span class="node-state">AWAITING RUN</span></article>
  </section>
  <section class="panel"><div class="panel-heading"><div><p class="eyebrow">EXECUTION REPORT</p><h2>Preview output</h2></div><span class="quiet-tag">SIMULATED PIPELINE UX</span></div><div id="pipeline-output"><div class="empty-state"><span>⌁</span><strong>No preview run yet</strong><small>Run to execute the documented transformation against this browser session.</small></div></div></section>
  <div id="pipeline-error"></div>`;
}

function renderCopilot() {
  return `<section class="page-head compact"><div><div class="eyebrow">PRODUCT PREVIEW / AI COPILOT</div><h1>Make the next step clear.</h1><p>A transparent, deterministic rule demo — not an LLM call. No prompts or data leave this browser.</p></div><span class="demo-pill">RULE-BASED PREVIEW · NOT AI INFERENCE</span></section>
  <section class="panel copilot-panel"><div class="copilot-intro"><span class="copilot-avatar">✳</span><div><strong>PyLake Copilot · Preview</strong><small>Local heuristic suggestions · sample-table fields only</small></div></div>
    <label class="field-label" for="copilot-question">What are you trying to understand?</label><textarea id="copilot-question" rows="3" placeholder="e.g. Find missing quantities and estimate revenue by region"></textarea>
    <button class="button primary" id="suggest-next">Suggest next step <span>→</span></button>
    <div id="copilot-output" aria-live="polite"></div>
    <div class="disclosure"><strong>Disclosure</strong><p>This preview uses local keyword rules. It does not call an AI model and may not understand your intent. The live platform can use a configured provider; AI is disabled by default.</p></div>
  </section>`;
}

const VIEWS = { overview: renderOverview, explorer: renderExplorer, sql: renderSQL, pipeline: renderPipeline, copilot: renderCopilot };

async function showView(name) {
  currentView = name;
  document.querySelectorAll(".nav-item[data-view]").forEach((item) => item.classList.toggle("active", item.dataset.view === name));
  app.innerHTML = VIEWS[name]();
  if (name === "overview") {
    const stats = await profileTable();
    document.querySelector("#metric-name").textContent = datasetName;
    document.querySelector("#metric-rows").textContent = String(stats.rowCount);
    document.querySelector("#metric-nulls").textContent = String(stats.missing);
    document.querySelector("#preview-table").innerHTML = tableMarkup(await rowsFor(`SELECT * FROM "${datasetName}" LIMIT 6`));
    document.querySelector(".stat-card:nth-child(3) span").textContent =
      stats.uniqueOrders === null ? "missing values across columns" : `${stats.rowCount - stats.uniqueOrders} repeated order IDs`;
    document.querySelector(".stat-card:nth-child(1) span").textContent = sourceLabel;
    document.querySelectorAll("[data-sql]").forEach((button) => button.addEventListener("click", () => {
      showView("sql").then(() => {
        document.querySelector("#sql-editor").value = button.dataset.sql.replaceAll("retail_orders", datasetName);
      });
    }));
  }
  if (name === "explorer") {
    attachExplorer();
    await refreshProfile();
  }
  if (name === "sql") attachSQL();
  if (name === "pipeline") attachPipeline();
  if (name === "copilot") attachCopilot();
  app.focus({ preventScroll: true });
}

function attachExplorer() {
  document.querySelector("#file-input").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > MAX_FILE_BYTES) throw new Error("Files in this demo must be 5 MB or smaller.");
      const extension = file.name.split(".").pop()?.toLowerCase();
      if (!["csv", "json"].includes(extension)) throw new Error("Only CSV and JSON files are supported in this demo.");
      const text = await file.text();
      const nextName = `uploaded_${Date.now()}`;
      await loadText(text, file.name, extension, nextName);
      notify(`${file.name} loaded in this browser session.`);
      await showView("explorer");
    } catch (error) {
      document.querySelector("#explorer-error").innerHTML = errorPanel(error);
    }
  });
  document.querySelector("#profile-refresh").addEventListener("click", refreshProfile);
}

async function refreshProfile() {
  const target = document.querySelector("#profile-grid");
  target.innerHTML = `<div class="loading-inline">Calculating profile…</div>`;
  try {
    const profile = await profileTable();
    target.innerHTML = `<div class="profile-card"><small>ROWS</small><strong>${escapeHTML(profile.rowCount)}</strong><span>in current dataset</span></div><div class="profile-card"><small>MISSING VALUES</small><strong>${escapeHTML(profile.missing)}</strong><span>across all columns</span></div><div class="profile-card"><small>UNIQUE ORDER IDS</small><strong>${profile.uniqueOrders === null ? "—" : escapeHTML(profile.uniqueOrders)}</strong><span>${profile.uniqueOrders === null ? "no order_id column" : "business-key check"}</span></div><div class="profile-card schema-card"><small>OBSERVED SCHEMA</small><strong>${profile.schema.map((column) => escapeHTML(column.column_name)).join(" · ")}</strong><span>${profile.schema.length} columns</span></div>`;
    document.querySelector("#table-name").textContent = datasetName;
    document.querySelector("#source-name").textContent = `${sourceLabel} · ${currentRows.length} rows shown`;
    document.querySelector("#data-table").innerHTML = tableMarkup(currentRows, currentColumns);
  } catch (error) {
    target.innerHTML = errorPanel(error);
  }
}

function attachSQL() {
  const editor = document.querySelector("#sql-editor");
  document.querySelectorAll("[data-sql]").forEach((button) => button.addEventListener("click", () => {
    editor.value = button.dataset.sql.replaceAll("retail_orders", datasetName);
    showView("sql");
  }));
  const run = async () => {
    const errorTarget = document.querySelector("#sql-error");
    const output = document.querySelector("#query-results");
    errorTarget.innerHTML = "";
    output.innerHTML = `<div class="loading-inline">Running in DuckDB-Wasm…</div>`;
    try {
      const result = await runQuery(editor.value);
      output.innerHTML = tableMarkup(result.rows, result.columns);
      document.querySelector("#result-count").textContent = `${result.rows.length}${result.truncated ? "+" : ""} rows`;
      document.querySelector("#export-csv").disabled = !result.rows.length;
      document.querySelector("#export-parquet").disabled = !result.rows.length;
      if (result.truncated) notify(`Showing the first ${MAX_RESULT_ROWS} rows.`);
    } catch (error) {
      output.innerHTML = `<div class="empty-state"><strong>Query not run</strong><small>Fix the SQL and try again.</small></div>`;
      errorTarget.innerHTML = errorPanel(error);
      document.querySelector("#result-count").textContent = "Query failed";
      document.querySelector("#export-csv").disabled = true;
      document.querySelector("#export-parquet").disabled = true;
    }
  };
  document.querySelector("#run-query").addEventListener("click", run);
  editor.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") run();
  });
  document.querySelector("#export-csv").addEventListener("click", exportCSV);
  document.querySelector("#export-parquet").addEventListener("click", exportParquet);
}

function download(filename, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function exportCSV() {
  if (!currentRows.length) return;
  const csvValue = [currentColumns, ...currentRows.map((row) => currentColumns.map((column) => row[column]))]
    .map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(","))
    .join("\r\n");
  download("pylake-query-results.csv", new Blob([csvValue], { type: "text/csv;charset=utf-8" }));
}

async function exportParquet() {
  const button = document.querySelector("#export-parquet");
  button.disabled = true;
  try {
    const query = validateReadOnlyQuery(document.querySelector("#sql-editor").value);
    const path = "pylake-query-results.parquet";
    await conn.query(`COPY (${query}) TO '${path}' (FORMAT PARQUET)`);
    const bytes = await db.copyFileToBuffer(path);
    download(path, new Blob([bytes], { type: "application/vnd.apache.parquet" }));
    await db.dropFile(path);
  } catch (error) {
    document.querySelector("#sql-error").innerHTML = errorPanel(error);
  } finally {
    button.disabled = false;
  }
}

function attachPipeline() {
  document.querySelector("#run-pipeline").addEventListener("click", async () => {
    const output = document.querySelector("#pipeline-output");
    const error = document.querySelector("#pipeline-error");
    error.innerHTML = "";
    output.innerHTML = `<div class="loading-inline">Validating schema and running local transforms…</div>`;
    try {
      const columns = await rowsFor(`DESCRIBE "${datasetName}"`);
      const names = new Set(columns.map((column) => column.column_name));
      for (const required of ["order_id", "region", "quantity", "unit_price"]) {
        if (!names.has(required)) throw new Error(`Pipeline requires a "${required}" column; this dataset does not have one.`);
      }
      await conn.query(`CREATE OR REPLACE TEMP TABLE silver_orders AS SELECT CAST(order_id AS VARCHAR) AS order_id, LOWER(TRIM(CAST(region AS VARCHAR))) AS region, TRY_CAST(quantity AS DOUBLE) AS quantity, TRY_CAST(unit_price AS DOUBLE) AS unit_price FROM "${datasetName}" WHERE TRY_CAST(quantity AS DOUBLE) > 0 AND TRY_CAST(unit_price AS DOUBLE) >= 0`);
      await conn.query("CREATE OR REPLACE TEMP TABLE gold_regional_sales AS SELECT region, COUNT(*) AS valid_orders, SUM(quantity) AS units, ROUND(SUM(quantity * unit_price), 2) AS revenue FROM silver_orders GROUP BY region ORDER BY revenue DESC");
      const [metrics] = await rowsFor(`SELECT (SELECT COUNT(*) FROM "${datasetName}") AS source_rows, (SELECT COUNT(*) FROM silver_orders) AS silver_rows`);
      const result = await rowsFor("SELECT * FROM gold_regional_sales");
      document.querySelectorAll(".pipeline-node").forEach((node) => {
        node.classList.add("complete");
        node.querySelector(".node-state").textContent = "PREVIEW COMPLETE";
      });
      output.innerHTML = `<div class="run-summary"><span class="success-mark">✓</span><div><strong>Preview completed in browser memory</strong><small>${escapeHTML(metrics.silver_rows)} rows retained from ${escapeHTML(metrics.source_rows)} source rows. Original data was not modified.</small></div></div>${tableMarkup(result)}<div class="disclosure"><strong>Preview only</strong><p>These temporary tables disappear when this tab closes. The production PyLake platform persists immutable lakehouse versions and records pipeline runs separately.</p></div>`;
    } catch (errorValue) {
      output.innerHTML = `<div class="empty-state"><strong>Preview stopped before publishing</strong><small>Check the dataset schema and retry.</small></div>`;
      error.innerHTML = errorPanel(errorValue);
    }
  });
}

function attachCopilot() {
  document.querySelector("#suggest-next").addEventListener("click", () => {
    const question = document.querySelector("#copilot-question").value.trim().toLowerCase();
    const target = document.querySelector("#copilot-output");
    if (!question) {
      target.innerHTML = errorPanel(new Error("Enter a question first."));
      return;
    }
    let response;
    if (/missing|null|incomplete|quality/.test(question)) {
      response = ["Profile nulls before aggregation", `SELECT COUNT(*) AS missing_quantity FROM "${datasetName}" WHERE quantity IS NULL`, "The request mentions missing values; this query counts missing quantities in the active table."];
    } else if (/duplicate|unique|distinct/.test(question)) {
      response = ["Check business-key duplicates", `SELECT order_id, COUNT(*) AS records FROM "${datasetName}" GROUP BY order_id HAVING COUNT(*) > 1 ORDER BY records DESC`, "The request mentions duplicates; this query surfaces repeated order identifiers."];
    } else if (/revenue|sales|region|total/.test(question)) {
      response = ["Aggregate revenue by region", `SELECT region, ROUND(SUM(quantity * unit_price), 2) AS revenue FROM "${datasetName}" WHERE quantity IS NOT NULL GROUP BY region ORDER BY revenue DESC`, "The request mentions a sales metric; this query groups the sample by region."];
    } else {
      response = ["Inspect the current table", `SELECT * FROM "${datasetName}" LIMIT 20`, "No matching local rule was found, so the preview suggests a bounded sample query."];
    }
    target.innerHTML = `<article class="suggestion"><small>DETERMINISTIC RULE MATCH</small><strong>${escapeHTML(response[0])}</strong><p>${escapeHTML(response[2])}</p><pre>${escapeHTML(response[1])}</pre><button class="button secondary" id="use-suggestion">Open query in SQL workspace ↗</button></article>`;
    document.querySelector("#use-suggestion").addEventListener("click", () => {
      showView("sql").then(() => { document.querySelector("#sql-editor").value = response[1]; });
    });
  });
}

document.querySelectorAll(".nav-item[data-view]").forEach((item) => item.addEventListener("click", () => showView(item.dataset.view)));
document.querySelector("#theme-toggle").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("pylake-theme", next); } catch { /* Optional preference storage. */ }
});
document.querySelectorAll("[data-go]").forEach((button) => button.addEventListener("click", () => showView(button.dataset.go)));
try { document.documentElement.dataset.theme = localStorage.getItem("pylake-theme") || "dark"; }
catch { document.documentElement.dataset.theme = "dark"; }

initializeDuckDB()
  .then(() => showView("overview"))
  .catch((error) => {
    app.innerHTML = `<section class="page-head"><div><div class="eyebrow">STARTUP ERROR</div><h1>Could not start the browser engine.</h1><p>Check that your browser can load WebAssembly and Web Workers, then refresh.</p>${errorPanel(error)}</div></section>`;
  });
