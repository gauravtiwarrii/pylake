/* Run against the disposable local API and frontend described in docs/ACADEMY_INGESTION.md. */
const { chromium } = require("playwright-core");
const { randomUUID } = require("node:crypto");
const { mkdir, writeFile } = require("node:fs/promises");
const path = require("node:path");

const site = process.env.REVIEW_SITE || "http://127.0.0.1:3197";
const api = process.env.REVIEW_API || "http://127.0.0.1:8197";
for (const origin of [site, api]) {
  if (!["localhost", "127.0.0.1"].includes(new URL(origin).hostname))
    throw Error("Capture requires disposable loopback services");
}

async function main() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const viewport = { width: 1520, height: 1020 };
    const ctx = await browser.newContext({ viewport, reducedMotion: "reduce" });
    const base = api + "/api/v1";
    const key = randomUUID();
    const account = { full_name: "Academy Learner", email: key + "@example.com", password: randomUUID() };
    await ctx.addInitScript(() => localStorage.setItem("pylake-theme", "light"));
    // Forward to the real API when using the same-origin production build.
    await ctx.route(site + "/api/v1/**", async route => {
      const url = new URL(route.request().url());
      await route.fulfill({ response: await route.fetch({ url: api + url.pathname + url.search }) });
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(30000);
    const button = name => page.getByRole("button", { name, exact: true });
    const link = name => page.getByRole("link", { name, exact: true });
    const courseRoute = "/academy/courses/receiving-retail-orders";
    await page.goto(site + "/academy/courses");
    await page.getByLabel("Search courses and lessons").fill("inferred schema");
    await link("Read a preview and an inferred schema →").waitFor();
    await page.goto(site + "/academy/paths/data-ingestion-engineering");
    await link("1. Receiving Retail Orders →").click();
    await link("Create account").click();
    await page.getByLabel("Full name").fill(account.full_name);
    await page.getByLabel("Email").fill(account.email);
    await page.getByLabel("Password").fill(account.password);
    await button("Create account").click();
    await page.waitForURL("**/login");
    await page.getByLabel("Email").fill(account.email);
    await page.getByLabel("Password").fill(account.password);
    await button("Sign in").click();
    await button("Enroll in course").click();
    await link("Resume learning").click();
    await page.waitForURL("**/lessons/receive-a-delivery");
    const firstLesson = page.url();
    await page.getByText("Academy tutor", { exact: true }).click();
    await button("Ask tutor").click();
    await page.getByText("Course guide", { exact: true }).waitFor();
    await button("Create receiving workspace").click();
    await link("Open Data Explorer").click();
    const route = "/workspaces/{workspaceId}/data";
    const directory = path.resolve(__dirname, "../public/academy/ingestion");
    const shots = [];
    const images = new Map();
    async function capture(id, lesson, title, alt, controls, sourceRoute = route) {
      const marks = [];
      for (const [target, label] of controls) {
        await target.waitFor({ state: "visible" });
        const rect = await target.boundingBox();
        if (!rect || rect.y < 0 || rect.y + rect.height > viewport.height + 1 ||
            rect.x < 0 || rect.x + rect.width > viewport.width + 1)
          throw Error("Annotation outside captured frame: " + id + " / " + label);
        marks.push({ label, ...Object.fromEntries(Object.entries(rect).map(([k,v]) => [k, Math.round(v)])) });
      }
      await page.evaluate(() => document.fonts.ready);
      images.set(id, await page.screenshot({ type: "jpeg", quality: 86,
        animations: "disabled", style: "nextjs-portal { display:none !important }" }));
      shots.push({ id, course: "receiving-retail-orders", lesson, route: sourceRoute, step: shots.length + 1,
        version: 1, theme: "light", ...viewport, title, alt, src: "/academy/ingestion/" + id + ".jpg", marks });
    }
    const upload = button("Upload dataset");
    await capture("explorer", "receive-a-delivery", "Find the receiving workspace",
      "Data Explorer in the empty workspace created for the receiving lab.", [
      [page.getByRole("heading", { name: "Data Explorer" }), "Check the workspace and open Data Explorer."],
      [upload, "Open the file chooser with Upload dataset."]]);
    await upload.click();
    const csv = await ctx.request.get(base + "/academy/datasets/orders.csv");
    if (!csv.ok()) throw Error("Academy CSV unavailable");
    await page.locator('input[type="file"]').setInputFiles({ name: "orders.csv", mimeType: "text/csv", buffer: await csv.body() });
    const submit = upload.last();
    await capture("upload", "receive-a-delivery", "Submit the retail delivery",
      "Upload dialog with the synthetic orders CSV selected and upload enabled.", [
      [page.getByText("orders.csv", { exact: true }), "Check the filename after selecting the downloaded CSV."],
      [submit, "Submit the file. PyLake inspects its contents before recording the result."]]);
    await submit.click();
    const row = page.getByRole("row").filter({ hasText: /orders/i });
    await row.waitFor();
    await row.click();
    await button("preview").click();
    const dataPane = page.locator("aside").filter({ has: button("preview") });
    await dataPane.getByText("null", { exact: true }).waitFor();
    await capture("preview", "inspect-the-contract", "Read the delivered rows",
      "Dataset preview shows repeated East orders and a West delivery with a null quantity.", [
      [button("preview"), "Select Preview to inspect individual delivered values."],
      [dataPane.getByText("null", { exact: true }), "The fifth delivery has an unknown quantity. Record it as missing."]]);
    await button("schema").click();
    await capture("schema", "inspect-the-contract", "Check the inferred contract",
      "Dataset schema lists the four columns and marks quantity as nullable.", [
      [button("schema"), "Select Schema to review the inferred types."],
      [dataPane.getByText("quantity", { exact: true }).locator("../.."), "Quantity is numeric and has at least one missing value in this delivery."]]);
    await page.goto(firstLesson);
    await page.setViewportSize({ width: 390, height: 844 });
    await button("Enlarge Find the receiving workspace").click();
    await button("Zoom in").click();
    await page.keyboard.press("Escape");
    if (await page.locator("dialog[open]").count()) throw Error("Viewer failed to dismiss");
    await button("Next image").click();
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) throw Error("Lesson overflows on mobile");
    await page.setViewportSize(viewport);
    for (const [lesson, answer] of [
      ["receive-a-delivery", 1], ["inspect-the-contract", 0],
      ["measure-completeness", 2], ["verify-the-receipt", 1],
    ]) {
      await page.waitForURL("**/lessons/" + lesson);
      await page.locator("a[aria-current=page][href$='/" + lesson + "']").waitFor();
      await page.getByRole("radio").nth(answer).check();
      await button("Check answer").click();
      await link("Continue →").click();
    }
    await page.getByLabel("SQL editor").fill("SELECT region, COUNT(*) - COUNT(quantity) AS missing_quantity FROM orders GROUP BY region ORDER BY region");
    await button("Submit SQL").click();
    await button("Build and run pipeline").click();
    const status = page.getByText("SUCCEEDED", { exact: true });
    await status.waitFor({ timeout: 90000 });
    await link("Open workspace pipeline ↗").click();
    await page.getByRole("button", { name: /regional_missing_quantity/ }).click();
    const sourceStep = page.getByText("SOURCE_DATASET · dependencies: none", { exact: true });
    const publishStep = page.getByText("MATERIALIZE · dependencies: source", { exact: true });
    await publishStep.scrollIntoViewIfNeeded();
    const pipelineRoute = "/workspaces/{workspaceId}/pipelines?pipeline={pipelineId}";
    await capture("pipeline", "verify-the-receipt", "Trace the dependency between steps",
      "Pipeline Studio displays the source step and the materialization step that depends on it.", [
      [sourceStep, "Source reads the dataset uploaded into this course workspace."],
      [publishStep, "Publish waits for Source and writes the regional result."]], pipelineRoute);
    const runButton = page.getByRole("button", { name: /SUCCEEDED.*ms/i });
    await runButton.click();
    const runLogs = page.getByRole("heading", { name: "Run logs" }).locator("..");
    await runLogs.getByText("SUCCEEDED", { exact: true }).nth(1).waitFor();
    await runLogs.scrollIntoViewIfNeeded();
    await capture("run-monitor", "verify-the-receipt", "Inspect the completed run",
      "The run monitor shows a successful run and two successful step statuses.", [
      [runButton, "Select the completed run to inspect its step outcomes."],
      [runLogs, "Both steps finished. Return to the lab to verify the output contents."]], pipelineRoute);
    await page.goto(site + courseRoute + "/lab");
    await button("Verify published output").click();
    await link("Continue to assessment →").waitFor();
    await link("Continue to assessment →").evaluate(node => node.scrollIntoView({ block: "center", behavior: "instant" }));
    await capture("verified-output", "verify-the-receipt", "Confirm the stored Gold result",
      "Course lab with a successful worker run and verified output ready for assessment.", [
      [status, "The worker finished the pipeline."],
      [link("Continue to assessment →"), "Verification opened the Gold file and checked its regional values. Continue to the assessment."]],
      courseRoute + "/lab");
    await link("Continue to assessment →").click();
    for (const [index, answer] of [1, 0, 2, 1, 0].entries()) {
      await page.getByRole("group").nth(index).getByRole("radio").nth(answer).check();
    }
    await button("Submit assessment").click();
    await button("Download certificate PDF").waitFor();
    await page.getByRole("checkbox", { name: /Allow public verification/ }).click();
    const verification = await link("Public verification page →").getAttribute("href");
    const guest = await browser.newContext();
    await guest.route(site + "/api/v1/**", async route => {
      await route.fulfill({ response: await route.fetch({ url: api + new URL(route.request().url()).pathname }) });
    });
    const verify = await guest.newPage();
    await verify.goto(site + verification);
    await verify.getByRole("heading", { name: "Valid", exact: true }).waitFor();
    if (process.argv.includes("--check")) {
      for (const shot of shots) {
        const asset = await ctx.request.get(site + shot.src);
        if (!asset.ok() || !asset.headers()["content-type"]?.startsWith("image/jpeg"))
          throw Error("Missing deployed screenshot: " + shot.id);
      }
      console.log("Verified registration through public certificate lookup and all " + shots.length + " published images.");
    } else {
      await mkdir(directory, { recursive: true });
      for (const [id, image] of images) await writeFile(path.join(directory, id + ".jpg"), image);
      await writeFile(path.resolve(__dirname, "../components/academy/ingestion-screens.json"), JSON.stringify(shots, null, 2) + "\n");
      console.log("Captured " + shots.length + " registered workflow steps.");
    }
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
