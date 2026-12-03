import * as duckdb from "@duckdb/duckdb-wasm";
import { CHALLENGES, SAMPLE_CSV, matchesExpectedRows, validateChoice } from "./challenges.js";
import "./style.css";

const app = document.querySelector("#app");
const storageKey = "pylake-arena-progress-v1";
let currentFilter = "All";
let selectedId = CHALLENGES[0].id;
let db;
let conn;

function readProgress() {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) || "{}");
    return {
      solved: Array.isArray(parsed.solved) ? parsed.solved : [],
      score: Number.isFinite(parsed.score) ? parsed.score : 0,
      hints: Array.isArray(parsed.hints) ? parsed.hints : [],
    };
  } catch {
    return { solved: [], score: 0, hints: [] };
  }
}

let progress = readProgress();
const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));

function saveProgress() {
  try { localStorage.setItem(storageKey, JSON.stringify(progress)); } catch { /* Progress is optional. */ }
}

function activeChallenge() {
  return CHALLENGES.find((challenge) => challenge.id === selectedId) ?? CHALLENGES[0];
}

function visibleChallenges() {
  return currentFilter === "All" ? CHALLENGES : CHALLENGES.filter((challenge) => challenge.difficulty === currentFilter);
}

function render() {
  const challenge = activeChallenge();
  const solved = progress.solved.includes(challenge.id);
  const hintSeen = progress.hints.includes(challenge.id);
  app.innerHTML = `<header class="topbar"><a class="brand" href="https://huggingface.co/spaces/Pylake/PyLake"><span class="mark">P</span><span>pylake <small>ENGINEERING ARENA</small></span></a><nav><a href="https://github.com/gauravtiwarrii/pylake">Source ↗</a><a href="https://pylake.hellogaurav.me/">PyLake ↗</a><button id="theme" class="theme" aria-label="Switch color theme">☼</button></nav></header>
  <main class="layout"><aside class="sidebar"><div class="sidebar-title">CHALLENGE BOARD</div><div class="filters" aria-label="Difficulty filter">${["All", "Foundation", "Intermediate", "Advanced"].map((item) => `<button class="filter ${item === currentFilter ? "selected" : ""}" data-filter="${item}">${item}</button>`).join("")}</div><div class="challenge-list">${visibleChallenges().map((item, index) => `<button class="challenge-link ${item.id === challenge.id ? "active" : ""} ${progress.solved.includes(item.id) ? "solved" : ""}" data-challenge="${item.id}"><span class="challenge-index">${String(CHALLENGES.indexOf(item) + 1).padStart(2, "0")}</span><span class="challenge-name"><strong>${escapeHTML(item.title)}</strong><small>${escapeHTML(item.track)} · ${escapeHTML(item.difficulty)}</small></span><span class="challenge-points">${progress.solved.includes(item.id) ? "✓" : `${item.points} XP`}</span></button>`).join("")}</div><div class="progress-card"><small>LOCAL PROGRESS</small><strong>${progress.solved.length} <span>/ ${CHALLENGES.length}</span></strong><div class="progress-track"><i style="width:${(progress.solved.length / CHALLENGES.length) * 100}%"></i></div><p>${progress.score} points earned on this browser.</p></div></aside>
  <section class="content"><div class="eyebrow"><span class="pulse"></span> SYNTHETIC SCENARIOS · LOCAL SCORING</div><div class="title-row"><div><p class="track">${escapeHTML(challenge.track)} <span>·</span> ${escapeHTML(challenge.difficulty)}</p><h1>${escapeHTML(challenge.title)}</h1></div><div class="points">${solved ? "✓ COMPLETE" : `${challenge.points} XP`}</div></div>
  <p class="prompt">${escapeHTML(challenge.prompt)}</p>
  ${challenge.kind === "sql" ? `<div class="editor-card"><div class="editor-head"><span class="editor-dot"></span><span>DuckDB-Wasm · orders</span><span class="read-only">READ-ONLY SQL</span></div><textarea id="answer-sql" aria-label="SQL answer" spellcheck="false">${escapeHTML(challenge.starter)}</textarea><div class="editor-foot"><small>One SELECT statement · executed locally in this tab</small><button class="primary" id="submit-sql" ${solved ? "disabled" : ""}>${solved ? "Solved" : "Run & submit →"}</button></div><div id="sql-feedback"></div></div>` :
    `<fieldset class="choices"><legend>Choose the safest engineering response</legend>${challenge.choices.map((option, index) => `<label class="choice"><input type="radio" name="answer" value="${index}" ${solved ? "disabled" : ""}><span class="radio"></span><span>${escapeHTML(option.text)}</span></label>`).join("")}</fieldset><button class="primary" id="submit-choice" ${solved ? "disabled" : ""}>${solved ? "Solved" : "Submit answer →"}</button><div id="choice-feedback"></div>`}
  <div class="hint-row"><button id="hint" class="hint-button">${hintSeen ? "Hint viewed ✓" : "Show hint"}</button><span id="hint-text" ${hintSeen ? "" : "hidden"}>${escapeHTML(challenge.hint)}</span></div>
  <div id="solution" class="solution" ${solved ? "" : "hidden"}><div class="solution-head"><span>✓ VERIFIED EXPLANATION</span><span>+${hintSeen ? Math.floor(challenge.points / 2) : challenge.points} XP</span></div><p>${escapeHTML(challenge.explanation)}</p></div>
  <section class="dataset-note"><span class="note-icon">▤</span><div><strong>Fixture: retail orders (synthetic)</strong><small>21 delivered rows · 20 order IDs · one null quantity · fixed seed 20261203</small></div><button id="reset-progress">Reset progress</button></section>
  <footer>All challenge answers are reproducible against a fixed synthetic fixture. Progress is stored locally in this browser.</footer></section></main>`;
  attachHandlers();
}

function attachHandlers() {
  document.querySelectorAll("[data-filter]").forEach((button) => button.addEventListener("click", () => {
    currentFilter = button.dataset.filter;
    if (!visibleChallenges().some((challenge) => challenge.id === selectedId)) selectedId = visibleChallenges()[0]?.id ?? CHALLENGES[0].id;
    render();
  }));
  document.querySelectorAll("[data-challenge]").forEach((button) => button.addEventListener("click", () => {
    selectedId = button.dataset.challenge;
    render();
  }));
  document.querySelector("#hint").addEventListener("click", () => {
    if (!progress.hints.includes(selectedId)) progress.hints.push(selectedId);
    saveProgress();
    render();
  });
  document.querySelector("#theme").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("pylake-arena-theme", next); } catch { /* Theme is optional. */ }
  });
  document.querySelector("#reset-progress").addEventListener("click", () => {
    progress = { solved: [], score: 0, hints: [] };
    saveProgress();
    render();
  });
  const submitSQL = document.querySelector("#submit-sql");
  if (submitSQL) submitSQL.addEventListener("click", submitSqlAnswer);
  const submitChoice = document.querySelector("#submit-choice");
  if (submitChoice) submitChoice.addEventListener("click", submitChoiceAnswer);
}

async function submitSqlAnswer() {
  const feedback = document.querySelector("#sql-feedback");
  const sql = document.querySelector("#answer-sql").value.trim().replace(/;\s*$/, "");
  const blocked = /\b(attach|call|copy|create|delete|drop|export|import|install|load|pragma|read_csv|read_json|read_parquet|update|httpfs|glob|parquet_scan|query_table)\b/i;
  if (!/^select\b/i.test(sql) || sql.length > 2000 || /[;]/.test(sql) || blocked.test(sql)) {
    feedback.innerHTML = `<p class="feedback incorrect" role="alert">Use one bounded SELECT statement only. Writes and external readers are disabled.</p>`;
    return;
  }
  try {
    const result = await conn.query(`SELECT * FROM (${sql}) AS answer LIMIT 50`);
    const rows = result.toArray().map((row) => row.toJSON());
    if (matchesExpectedRows(rows, activeChallenge().expected)) {
      award();
      feedback.innerHTML = `<p class="feedback correct" role="status">Correct — result verified against the fixed fixture.</p>`;
    } else {
      feedback.innerHTML = `<p class="feedback incorrect" role="alert">Query ran, but its result does not match the expected value. Check the source, filter, grain, and calculation.</p>`;
    }
  } catch (error) {
    feedback.innerHTML = `<p class="feedback incorrect" role="alert">SQL error: ${escapeHTML(error.message)}</p>`;
  }
}

function submitChoiceAnswer() {
  const checked = document.querySelector('input[name="answer"]:checked');
  const feedback = document.querySelector("#choice-feedback");
  if (!checked) {
    feedback.innerHTML = `<p class="feedback incorrect" role="alert">Select an answer before submitting.</p>`;
    return;
  }
  if (validateChoice(activeChallenge(), Number(checked.value))) {
    award();
    feedback.innerHTML = `<p class="feedback correct" role="status">Correct — review the explanation below.</p>`;
  } else {
    feedback.innerHTML = `<p class="feedback incorrect" role="alert">Not quite. Revisit the evidence and try again.</p>`;
  }
}

function award() {
  if (progress.solved.includes(selectedId)) return;
  const challenge = activeChallenge();
  const points = progress.hints.includes(selectedId) ? Math.floor(challenge.points / 2) : challenge.points;
  progress.solved.push(selectedId);
  progress.score += points;
  saveProgress();
  render();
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
    await db.registerFileText("arena-orders.csv", SAMPLE_CSV);
    await conn.query("CREATE TABLE orders AS SELECT * FROM read_csv_auto('arena-orders.csv', header=true)");
  } finally {
    URL.revokeObjectURL(workerURL);
  }
}

try {
  document.documentElement.dataset.theme = localStorage.getItem("pylake-arena-theme") || "dark";
} catch { document.documentElement.dataset.theme = "dark"; }

startEngine().then(render).catch((error) => {
  app.innerHTML = `<main class="boot error"><h1>Challenge engine unavailable</h1><p>${escapeHTML(error.message)}</p><small>Refresh the page or use the learning material in the repository.</small></main>`;
});
