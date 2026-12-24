/* Browser acceptance against disposable local API, worker, and production frontend. */
const { chromium } = require("playwright-core");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

async function main() {
  const site = process.env.REVIEW_SITE || "http://127.0.0.1:3084";
  const api = process.env.REVIEW_API || "http://127.0.0.1:8078";
  for (const url of [site, api]) {
    if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname)) throw Error("Use disposable local review servers");
  }
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const account = { email: randomUUID() + "@example.com", password: randomUUID(), full_name: "Workflow reviewer" };
    let headers = {};
    async function post(route, options) {
      const res = await ctx.request.post(api + "/api/v1" + route, { headers, ...options });
      if (!res.ok()) throw Error(route + " returned " + res.status());
      return res.json();
    }
    await post("/auth/register", { data: account });
    await post("/auth/login", { data: account });
    headers = { "X-CSRF-Token": (await ctx.cookies()).find(c => c.name === "pylake_csrf").value };
    const workspace = await post("/workspaces", { data: { name: "Retail analytics", slug: "review-" + randomUUID() } });
    const prefix = "/workspaces/" + workspace.id;
    const dataset = await post(prefix + "/datasets/upload", { multipart: { name: "orders",
      file: { name: "orders.csv", mimeType: "text/csv", buffer: Buffer.from("region,quantity,price\nEast,3,10\nEast,2,6\n") } } });
    const goal = "Calculate regional revenue from orders";
    const nodes = [
      { step_key: "orders", name: "Read orders", step_type: "SOURCE_DATASET", dependencies: [], execution_order: 1,
        configuration: { dataset_id: dataset.id } },
      { step_key: "sales", name: "Regional sales", step_type: "MATERIALIZE", dependencies: ["orders"], execution_order: 2,
        configuration: { input_step: "orders", target_layer: "GOLD", output_name: "regional_sales",
          sql: "SELECT region, SUM(quantity * price) AS revenue FROM input_rows GROUP BY region" } },
    ];
    await post(prefix + "/ai/autopilot/plans", { data: { goal, steps: [{ action_key: "create_pipeline",
      arguments: { name: "Regional revenue", queue_run: true, steps: nodes } }] } });
    const page = await ctx.newPage();
    // Mirror a production reverse proxy while keeping both services on loopback.
    await page.route("**/api/v1/**", async route => {
      const url = new URL(route.request().url());
      const res = await route.fetch({ url: api + url.pathname + url.search });
      await route.fulfill({ response: res });
    });
    await page.goto(site + prefix + "/autopilot");
    await page.getByRole("button", { name: new RegExp(goal) }).click();
    await page.getByRole("button", { name: "Preview changes" }).click();
    await page.getByRole("button", { name: "Approve plan" }).click();
    await page.getByRole("button", { name: /Run approved plan|Queue approved workflow/ }).click();
    await page.getByRole("region", { name: "Execution report" }).getByText("Successful", { exact: true }).first().waitFor({ timeout: 90000 });
    await page.getByRole("link", {name: "View dataset"}).last().waitFor();
    const dir = path.resolve(__dirname, "../../docs/autopilot");
    await fs.mkdir(dir, { recursive: true });
    for (const [name, width, height] of [["desktop", 1440, 1000], ["mobile", 390, 844]]) {
      await page.setViewportSize({ width, height });
      const panel = page.getByRole("region", { name: "Selected Autopilot plan" });
      await panel.scrollIntoViewIfNeeded();
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) throw Error(name + " horizontal overflow");
      await panel.screenshot({ path: path.join(dir, name + ".png") });
    }
    console.log("Passed desktop and mobile worker workflow.");
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
