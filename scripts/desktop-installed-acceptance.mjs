// Exercise the packaged Tauri interface over WebView2 CDP in an isolated CI runner.
// The debug port is enabled only for this test process, never in release binaries.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, "../frontend/package.json"));
const { chromium } = require("playwright-core");
const binary = process.env.PYLAKE_INSTALLED_EXE;
const fixtureDir = process.env.PYLAKE_ACCEPTANCE_FIXTURES;
const outputDir = process.env.PYLAKE_ACCEPTANCE_OUTPUT;
assert(binary && fixtureDir && outputDir, "Installed binary, fixtures, and output directory are required");
fs.mkdirSync(outputDir, { recursive: true });

const steps = [];
let app;
let browser;
let page;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const record = (name, detail = "") => { steps.push({ name, status: "passed", detail }); console.log(`PASS ${name}${detail ? `: ${detail}` : ""}`); };
const screenshot = async name => {
  if (page && !page.isClosed()) await page.screenshot({ path: path.join(outputDir, `${name}.png`), fullPage: true });
};
const ps = command => execFileSync("pwsh", ["-NoProfile", "-Command", command], { encoding: "utf8", timeout: 30000 }).trim();
const sidecarPid = parent => Number(ps(`$p = Get-CimInstance Win32_Process | Where-Object { $_.ParentProcessId -eq ${parent} -and $_.Name -like 'pylake-sidecar*' } | Select-Object -First 1; if ($p) { $p.ProcessId }`));

async function attach() {
  const appEnv = { ...process.env };
  for (const key of Object.keys(appEnv)) {
    if (["PATH", "PYTHONHOME", "PYTHONPATH", "NODE_PATH", "VIRTUAL_ENV"].includes(key.toUpperCase())) delete appEnv[key];
  }
  appEnv.Path = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32");
  app = spawn(binary, [], {
    env: {
      ...appEnv,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=9222 --remote-debugging-address=127.0.0.1",
      WEBVIEW2_USER_DATA_FOLDER: path.join(process.env.RUNNER_TEMP ?? outputDir, "pylake-acceptance-webview-profile"),
    },
    stdio: "ignore",
    windowsHide: false,
  });
  let lastError;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (app.exitCode !== null) throw new Error(`Installed app exited before WebView2 attachment: ${app.exitCode}`);
    try {
      browser = await chromium.connectOverCDP("http://127.0.0.1:9222", { timeout: 1000 });
      page = browser.contexts()[0]?.pages()[0];
      if (page) break;
      await browser.close();
    } catch (error) { lastError = error; }
    await delay(500);
  }
  if (!page) throw new Error(`Could not attach to installed WebView2: ${lastError}`);
  await page.getByText("LOCAL ENGINE READY", { exact: true }).waitFor({ timeout: 90000 });
  record("installed_app_ready", `PID ${app.pid}`);
  record("bundled_runtime_without_developer_path");
}

async function selectNativeFile(button, file) {
  const helper = spawn("python", [path.join(here, "desktop-native-dialog.py"), "--pid", String(app.pid), "--path", file], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  helper.stdout.on("data", chunk => { stdout += chunk; });
  helper.stderr.on("data", chunk => { stderr += chunk; });
  const exited = new Promise((resolve, reject) => {
    helper.on("error", reject);
    helper.on("exit", code => code === 0 ? resolve() : reject(new Error(`Native file selection failed (${code}): ${stdout}\n${stderr}`)));
  });
  await button.click();
  await exited;
  console.log(stdout.trim());
}

async function stopApp() {
  if (!app || app.exitCode !== null) return;
  if (browser) { await browser.close(); browser = undefined; }
  ps(`$p = Get-Process -Id ${app.pid} -ErrorAction Stop; if (-not $p.CloseMainWindow()) { throw 'Desktop window refused close request' }`);
  for (let attempt = 0; attempt < 40 && app.exitCode === null; attempt++) await delay(250);
  assert.notEqual(app.exitCode, null, "Desktop did not exit after closing its window");
  app = undefined;
  page = undefined;
}

try {
  await attach();
  await screenshot("01-ready");
  await page.getByRole("button", { name: "About PyLake Desktop" }).click();
  await page.getByRole("dialog", { name: "About PyLake Desktop" }).getByText(/Version 0\.1\.0-alpha\.1/).waitFor();
  await page.getByRole("dialog", { name: "About PyLake Desktop" }).getByRole("button", { name: "Close" }).click();
  record("alpha_version_in_installed_app");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("combobox", { name: "Theme" }).selectOption("light");
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  await page.getByRole("combobox", { name: "Theme" }).selectOption("dark");
  await page.keyboard.press("Control+k");
  await page.getByRole("dialog", { name: "Command palette" }).waitFor();
  await page.keyboard.press("Escape");
  record("theme_and_command_palette");
  await page.getByRole("button", { name: "Workspaces", exact: true }).click();
  await page.getByRole("textbox", { name: "New workspace name" }).fill("Alpha Acceptance");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.getByRole("heading", { name: "Data Explorer" }).waitFor();
  record("create_workspace");

  await selectNativeFile(page.getByRole("button", { name: /Import CSV or Parquet/ }), path.join(fixtureDir, "orders.csv"));
  await page.locator(".dataset-list button", { hasText: "orders" }).waitFor({ timeout: 60000 });
  record("import_csv");
  await selectNativeFile(page.getByRole("button", { name: /Import CSV or Parquet/ }), path.join(fixtureDir, "customers.parquet"));
  await page.locator(".dataset-list button", { hasText: "customers" }).waitFor({ timeout: 60000 });
  record("import_parquet");

  await page.locator(".dataset-list button", { hasText: "orders" }).click();
  await page.getByRole("heading", { name: "Schema" }).waitFor();
  await page.getByRole("region", { name: "Query results" }).getByText("20").waitFor();
  record("inspect_csv_schema_and_preview");
  await page.locator(".dataset-list button", { hasText: "customers" }).click();
  await page.getByRole("region", { name: "Query results" }).getByText("Alice").waitFor();
  record("inspect_parquet_schema_and_preview");
  await screenshot("02-data-explorer");

  await page.getByRole("button", { name: "SQL Studio", exact: true }).click();
  const sql = "SELECT c.name, SUM(o.amount) AS total FROM orders o JOIN customers c ON o.customer_id = c.customer_id WHERE o.amount >= 10 GROUP BY c.name ORDER BY c.name";
  await page.getByRole("textbox", { name: "SQL query" }).fill(sql);
  await page.getByRole("button", { name: /Run query/ }).click();
  const rows = page.getByRole("region", { name: "Query results" }).locator("tbody tr:not([aria-hidden])");
  await rows.filter({ hasText: "Alice" }).waitFor({ timeout: 60000 });
  const values = await rows.evaluateAll(items => items.map(item => Array.from(item.querySelectorAll("td"), cell => cell.textContent?.trim())));
  assert.deepEqual(values, [["Alice", "10"], ["Bob", "20"]]);
  record("join_filter_aggregation", JSON.stringify(values));
  await screenshot("03-sql-results");

  await selectNativeFile(page.getByRole("button", { name: /Export CSV/ }), path.join(outputDir, "accepted-results.csv"));
  await page.getByRole("status", { name: /Exporting results/ }).waitFor({ state: "hidden", timeout: 90000 }).catch(() => {});
  for (let attempt = 0; attempt < 60 && !fs.existsSync(path.join(outputDir, "accepted-results.csv")); attempt++) await delay(500);
  assert(fs.existsSync(path.join(outputDir, "accepted-results.csv")), `CSV export missing; alert=${await page.getByRole("alert").allTextContents()}; output=${fs.readdirSync(outputDir).join(", ")}; nearby=${ps(`Get-ChildItem -LiteralPath '${fixtureDir}' -File | Select-Object -ExpandProperty Name | Out-String`)}`);
  assert(!fs.existsSync(path.join(fixtureDir, "pylake-results.csv")), "Export ignored the selected destination");
  assert.match(fs.readFileSync(path.join(outputDir, "accepted-results.csv"), "utf8"), /Alice,10/);
  record("export_csv_contents");
  await selectNativeFile(page.getByRole("button", { name: /Export Parquet/ }), path.join(outputDir, "accepted-results.parquet"));
  for (let attempt = 0; attempt < 60 && !fs.existsSync(path.join(outputDir, "accepted-results.parquet")); attempt++) await delay(500);
  assert(fs.existsSync(path.join(outputDir, "accepted-results.parquet")), `Parquet export missing; alert=${await page.getByRole("alert").allTextContents()}; output=${fs.readdirSync(outputDir).join(", ")}`);
  record("export_parquet_file");

  const firstSidecar = sidecarPid(app.pid);
  assert(firstSidecar > 0, "Sidecar process missing before shutdown");
  await stopApp();
  assert.equal(ps(`if (Get-Process -Id ${firstSidecar} -ErrorAction SilentlyContinue) { 'alive' } else { 'stopped' }`), "stopped");
  record("graceful_shutdown_and_sidecar_exit");

  await attach();
  await page.getByRole("button", { name: "Workspaces", exact: true }).click();
  await page.getByRole("button", { name: /Alpha Acceptance/ }).waitFor();
  await page.getByRole("button", { name: /Alpha Acceptance/ }).click();
  await page.locator(".dataset-list button", { hasText: "orders" }).waitFor();
  await page.locator(".dataset-list button", { hasText: "customers" }).waitFor();
  record("workspace_and_datasets_persist_after_restart");
  await page.getByRole("button", { name: "SQL Studio", exact: true }).click();
  await page.getByRole("textbox", { name: "SQL query" }).fill("SELECT COUNT(*) AS n FROM orders");
  await page.getByRole("button", { name: /Run query/ }).click();
  await page.getByRole("region", { name: "Query results" }).getByText("3", { exact: true }).waitFor();
  record("query_after_restart");
  const crashedSidecar = sidecarPid(app.pid);
  assert(crashedSidecar > 0, "Sidecar process missing before crash recovery");
  ps(`Stop-Process -Id ${crashedSidecar} -Force -ErrorAction Stop`);
  let recoveredSidecar = 0;
  for (let attempt = 0; attempt < 60; attempt++) {
    recoveredSidecar = sidecarPid(app.pid);
    if (recoveredSidecar > 0 && recoveredSidecar !== crashedSidecar) break;
    await delay(500);
  }
  assert(recoveredSidecar > 0 && recoveredSidecar !== crashedSidecar, "Bundled sidecar did not restart after crash");
  await delay(1500);
  await page.getByText("LOCAL ENGINE READY", { exact: true }).waitFor({ timeout: 60000 });
  await page.getByRole("textbox", { name: "SQL query" }).fill("SELECT SUM(amount) AS total FROM orders");
  await page.getByRole("button", { name: /Run query/ }).click();
  await page.getByRole("region", { name: "Query results" }).getByText("35", { exact: true }).waitFor({ timeout: 60000 });
  record("sql_after_sidecar_crash_recovery");
  await screenshot("04-restarted");
  await stopApp();
} catch (error) {
  steps.push({ name: "acceptance", status: "failed", detail: String(error?.stack ?? error) });
  console.error(error);
  try { await screenshot("failure"); } catch { /* preserve original failure */ }
  process.exitCode = 1;
} finally {
  fs.writeFileSync(path.join(outputDir, "results.json"), JSON.stringify({ build: process.env.GITHUB_SHA, steps }, null, 2));
  if (browser) await browser.close().catch(() => {});
  if (app && app.exitCode === null) app.kill();
}
