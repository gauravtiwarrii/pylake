import * as duckdb from "@duckdb/duckdb-wasm";
import { SAMPLE_CSV, chooseWorkflow, isAllowedReadOnlySQL, validateSchema } from "./workflows.js";
import "./style.css";

const app = document.querySelector("#app");
let db;
let conn;
let plan = null;
let stage = "empty";
let approvedBy = "";
let lastResult = [];

const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));

function render() {
  const current = plan;
  app.innerHTML = `<header class="topbar"><a class="brand" href="https://huggingface.co/spaces/Pylake/PyLake"><span class="mark">P</span><span>pylake <small>AUTOPILOT PREVIEW</small></span></a><nav><a href="https://github.com/gauravtiwarrii/pylake">Source ↗</a><a href="https://pylake.hellogaurav.me/">PyLake ↗</a><button id="theme" aria-label="Switch color theme">☼</button></nav></header>
  <main class="wrap"><div class="eyebrow"><span class="pulse"></span> INTERACTIVE WORKFLOW DEMONSTRATION <span class="mode">DETERMINISTIC MODE · NO LLM</span></div>
  <section class="intro"><div><h1>Plan with clarity.<br><span>Approve with intent.</span></h1><p>Describe a data-engineering goal. Review an explainable plan, validate its inputs, and explicitly approve a browser-only execution simulation.</p></div><div class="local-note"><span>⌑</span><div><strong>Nothing leaves this tab</strong><small>Sample data · local DuckDB-Wasm</small></div></div></section>
  <section class="planner panel"><label for="goal">WORKFLOW GOAL</label><textarea id="goal" maxlength="500" placeholder="e.g. Check missing quantities and preview regional sales from the retail orders sample.">${escapeHTML(current?.goal ?? "")}</textarea><div class="planner-foot"><small>Rule-based plan templates · 500 character maximum</small><button class="primary" id="generate">Generate plan →</button></div><div id="goal-error"></div></section>
  <section class="workflow-head"><div><div class="eyebrow">PLAN REVIEW</div><h2>${current ? escapeHTML(current.title) : "Your plan will appear here"}</h2><p>${current ? escapeHTML(current.rationale) : "Choose a goal to generate a deterministic workflow preview."}</p></div>${current ? `<span class="state-chip ${stage}">${stageLabel(stage)}</span>` : ""}</section>
  ${current ? renderPlan(current) : `<section class="empty-plan"><span>⤳</span><strong>Draft a plan to begin</strong><small>Planning is local and rule-based. No language model or remote API is called.</small></section>`}
  <section class="approval panel"><div class="approval-copy"><div class="eyebrow">HUMAN CONTROL</div><h2>Review before you run.</h2><p>Approval is required before the simulation can execute. In this Space, execution is read-only and temporary; it cannot write to a PyLake workspace.</p></div><div class="approval-actions">
    ${current ? `<label class="reviewer-label" for="reviewer">Reviewer name (local record)</label><input id="reviewer" maxlength="80" placeholder="Enter your name" value="${escapeHTML(approvedBy)}" ${stage === "approved" || stage === "executed" ? "disabled" : ""}><label class="check-line"><input id="confirm-review" type="checkbox" ${stage === "approved" || stage === "executed" ? "checked disabled" : ""}><span>I reviewed the generated steps and approve this browser-only simulation.</span></label><button id="approve" class="secondary" ${stage !== "previewed" ? "disabled" : ""}>Approve plan</button><button id="execute" class="primary" ${stage !== "approved" ? "disabled" : ""}>Simulate execution →</button>` : `<span class="quiet">Generate a plan to enable review controls.</span>`}
  </div></section>
  <section class="panel execution"><div class="eyebrow">EXECUTION PREVIEW</div><h2>Observable, not magical.</h2><div id="execution-result">${current && stage === "executed" ? renderResults(lastResult) : `<div class="empty-output">Execution results will show here after explicit approval.</div>`}</div></section>
  <footer><span>PyLake Technologies · Open-source data engineering</span><a href="https://huggingface.co/spaces/Pylake/PyLake">Explore the flagship demo ↗</a></footer></main>`;
  attachHandlers();
}

function stageLabel(value) {
  return ({ draft: "DRAFT", previewed: "VALIDATED PREVIEW", approved: "HUMAN APPROVED", executed: "SIMULATION COMPLETE" })[value] ?? "NOT STARTED";
}

function renderPlan(current) {
  return `<section class="plan-grid"><article class="plan-card">
    <div class="card-title"><div><div class="eyebrow">DETERMINISTIC PLAN · ${escapeHTML(current.label.toUpperCase())}</div><h3>${escapeHTML(current.title)}</h3></div><span class="mini-badge">RULE-BASED</span></div>
    <div class="dag">${current.nodes.map(([id, title, detail], index) => `<div class="dag-node ${stage === "executed" ? "done" : index < (stage === "previewed" ? 2 : 1) ? "checked" : ""}"><span class="dag-icon">${stage === "executed" ? "✓" : index + 1}</span><div><strong>${escapeHTML(title)}</strong><small>${escapeHTML(detail)}</small></div>${index < current.nodes.length - 1 ? `<i class="connector">↓</i>` : ""}</div>`).join("")}</div>
  </article>
  <article class="plan-card details-card"><div class="eyebrow">GENERATED SQL</div><pre><code>${escapeHTML(current.sql)}</code></pre><div class="sql-status ${stage === "draft" ? "" : "checked"}">${stage === "draft" ? "Awaiting schema and SQL validation" : "✓ Read-only SQL and required schema validated"}</div><div class="detail-note"><strong>Input</strong><span>synthetic orders table · ${current.nodes.length} proposed steps</span></div><div class="detail-note"><strong>Recommendation</strong><span>Review null-handling and grain before using similar logic in a production workspace.</span></div></article></section>
  ${stage === "draft" ? `<div class="validation-actions"><button id="validate" class="secondary">Validate schema &amp; preview</button><div id="validation-error"></div></div>` : ""}
  ${stage === "previewed" || stage === "approved" || stage === "executed" ? `<div class="audit-line"><span>✓ VALIDATED</span><span>Schema: 4 required columns present</span><span>Write operations: none</span><span>Approval: ${stage === "approved" || stage === "executed" ? escapeHTML(approvedBy) : "pending"}</span></div>` : ""}`;
}

function renderResults(rows) {
  if (!rows.length) return `<div class="empty-output">The read-only query returned no rows.</div>`;
  const columns = Object.keys(rows[0]);
  return `<div class="result-summary"><span class="ok">✓</span><div><strong>Browser simulation completed</strong><small>${rows.length} result row${rows.length === 1 ? "" : "s"} · no persistent changes made</small></div></div><div class="table-wrap"><table><thead><tr>${columns.map((column) => `<th>${escapeHTML(column)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${columns.map((column) => `<td>${escapeHTML(row[column])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function attachHandlers() {
  document.querySelector("#generate").addEventListener("click", () => {
    try {
      plan = chooseWorkflow(document.querySelector("#goal").value);
      stage = "draft";
      approvedBy = "";
      lastResult = [];
      render();
    } catch (error) {
      document.querySelector("#goal-error").innerHTML = `<p class="error" role="alert">${escapeHTML(error.message)}</p>`;
    }
  });
  document.querySelector("#theme").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("pylake-autopilot-theme", next); } catch { /* Theme is optional. */ }
  });
  const validate = document.querySelector("#validate");
  if (validate) validate.addEventListener("click", validatePlan);
  const approve = document.querySelector("#approve");
  if (approve) approve.addEventListener("click", approvePlan);
  const execute = document.querySelector("#execute");
  if (execute) execute.addEventListener("click", executePlan);
}

async function validatePlan() {
  const schema = await conn.query("DESCRIBE orders");
  const names = schema.toArray().map((row) => row.toJSON().column_name);
  const check = validateSchema(names);
  if (!check.valid || !isAllowedReadOnlySQL(plan.sql)) {
    document.querySelector("#validation-error").innerHTML = `<p class="error" role="alert">Validation failed. Missing columns: ${escapeHTML(check.missing.join(", ") || "none")}. Only bounded, read-only SQL is allowed.</p>`;
    return;
  }
  try {
    await conn.query(`EXPLAIN ${plan.sql}`);
    stage = "previewed";
    render();
  } catch (error) {
    document.querySelector("#validation-error").innerHTML = `<p class="error" role="alert">SQL validation failed: ${escapeHTML(error.message)}</p>`;
  }
}

function approvePlan() {
  const name = document.querySelector("#reviewer").value.trim();
  if (!name || !document.querySelector("#confirm-review").checked) return;
  approvedBy = name;
  stage = "approved";
  render();
}

async function executePlan() {
  const output = document.querySelector("#execution-result");
  output.innerHTML = `<div class="empty-output"><span class="spinner"></span>Running the read-only simulation…</div>`;
  try {
    if (!isAllowedReadOnlySQL(plan.sql)) throw new Error("This plan is not read-only.");
    const result = await conn.query(`SELECT * FROM (${plan.sql}) AS pylake_result LIMIT 100`);
    lastResult = result.toArray().map((row) => row.toJSON());
    stage = "executed";
    render();
  } catch (error) {
    stage = "approved";
    render();
    document.querySelector("#execution-result").innerHTML = `<p class="error" role="alert">Simulation failed: ${escapeHTML(error.message)}</p>`;
  }
}

async function startEngine() {
  const bundles = duckdb.getJsDelivrBundles();
  const bundle = await duckdb.selectBundle(bundles);
  if (!bundle.mainWorker || !bundle.mainModule) throw new Error("DuckDB-Wasm browser bundle was unavailable.");
  const workerURL = URL.createObjectURL(new Blob([`importScripts(${JSON.stringify(bundle.mainWorker)});`], { type: "text/javascript" }));
  const worker = new Worker(workerURL);
  try {
    db = new duckdb.AsyncDuckDB(new duckdb.ConsoleLogger(), worker);
    await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
    conn = await db.connect();
    await db.registerFileText("autopilot-orders.csv", SAMPLE_CSV);
    await conn.query("CREATE TABLE orders AS SELECT * FROM read_csv_auto('autopilot-orders.csv', header=true)");
  } finally { URL.revokeObjectURL(workerURL); }
}

try { document.documentElement.dataset.theme = localStorage.getItem("pylake-autopilot-theme") || "dark"; }
catch { document.documentElement.dataset.theme = "dark"; }

startEngine().then(render).catch((error) => {
  app.innerHTML = `<main class="boot error"><h1>Workflow preview unavailable</h1><p>${escapeHTML(error.message)}</p><small>Refresh the page or use PyLake documentation.</small></main>`;
});
