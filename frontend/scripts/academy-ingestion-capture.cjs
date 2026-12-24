/*
 * Walks the receiving course end to end and retakes its annotated screenshots in both themes.
 * Run it against the disposable local services described in docs/ACADEMY_INGESTION.md.
 *
 * Sign-in belongs to Clerk, so pass REVIEW_STATE: a Playwright storage-state file for a signed-in
 * test learner who has not joined "Receiving Retail Orders" yet.
 *
 *   node scripts/academy-ingestion-capture.cjs           take the screenshots and update the registry
 *   node scripts/academy-ingestion-capture.cjs --check   repeat the journey without writing files
 */
const { chromium } = require("playwright-core");
const { mkdir, writeFile } = require("node:fs/promises");
const path = require("node:path");

const site = process.env.REVIEW_SITE || "http://127.0.0.1:3197";
const api = process.env.REVIEW_API || "http://127.0.0.1:8197";
const check = process.argv.includes("--check");
for (const origin of [site, api]) {
  if (!["localhost", "127.0.0.1"].includes(new URL(origin).hostname))
    throw Error("Capture requires disposable loopback services");
}
if (!process.env.REVIEW_STATE) throw Error("Set REVIEW_STATE to the storage state of a signed-in test learner");

const viewport = { width: 1200, height: 800 };
const course = "/academy/courses/receiving-retail-orders";
const directory = path.resolve(__dirname, "../public/academy/ingestion");

async function main() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const context = await browser.newContext({ viewport, reducedMotion: "reduce", storageState: process.env.REVIEW_STATE });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    const button = (name) => page.getByRole("button", { name, exact: true });
    const link = (name) => page.getByRole("link", { name, exact: true });
    const shots = [], images = new Map();

    /** Records where each control is, then photographs the same moment in the dark and light themes. */
    async function capture(id, lesson, title, alt, controls, route) {
      const marks = [];
      await page.getByRole("button", { name: "Dismiss" }).first().click({ timeout: 400 }).catch(() => {});
      for (const [target, label] of controls) {
        await target.waitFor({ state: "visible" });
        const rect = await target.boundingBox();
        if (!rect || rect.y < 0 || rect.y + rect.height > viewport.height + 1 || rect.x < 0 || rect.x + rect.width > viewport.width + 1)
          throw Error(`Annotation outside captured frame: ${id} / ${label}`);
        marks.push({ label, ...Object.fromEntries(Object.entries(rect).map(([key, value]) => [key, Math.round(value)])) });
      }
      await page.evaluate(() => document.fonts.ready);
      const original = await page.evaluate(() => document.documentElement.dataset.theme);
      for (const theme of ["dark", "light"]) {
        await page.evaluate((next) => { document.documentElement.dataset.theme = next; }, theme);
        images.set(`${id}-${theme}`, await page.screenshot({ type: "jpeg", quality: 86, animations: "disabled", style: "nextjs-portal { display: none !important }" }));
      }
      await page.evaluate((next) => { document.documentElement.dataset.theme = next; }, original);
      shots.push({ id, course: "receiving-retail-orders", lesson, route, step: shots.length + 1, version: 2, ...viewport, title, alt, src: `/academy/ingestion/${id}-{theme}.jpg`, marks });
    }

    await page.goto(site + "/academy/courses");
    await page.getByLabel("Search courses and lessons").fill("inferred schema");
    await page.getByRole("link", { name: /Read a preview and an inferred schema/ }).waitFor();
    await page.goto(site + "/academy/paths/data-ingestion-engineering");
    await page.getByRole("link", { name: /Receiving Retail Orders/ }).click();
    await button("Enroll in course").click();
    await link("Resume learning").click();
    await page.waitForURL("**/lessons/receive-a-delivery");
    await button("Ask tutor").click();
    await page.getByText("Course guide", { exact: true }).waitFor();
    await button("Create receiving workspace").click();
    await link("Open Data Explorer").click();
    await page.waitForURL("**/workspaces/*/data");

    const data = "/workspaces/{workspaceId}/data", pipelines = "/workspaces/{workspaceId}/pipelines?pipeline={pipelineId}";
    await page.getByRole("heading", { name: "Upload your first dataset" }).waitFor();
    await capture("explorer", "receive-a-delivery", "Find the receiving workspace", "Data Explorer in the empty workspace created for the receiving lab.", [
      [page.getByRole("heading", { name: "Data Explorer" }), "Check the workspace and open Data Explorer."],
      [button("Upload dataset").first(), "Open the file chooser with Upload dataset."]], data);
    await button("Upload dataset").first().click();
    const csv = await context.request.get(api + "/api/v1/academy/datasets/orders.csv");
    if (!csv.ok()) throw Error("Academy CSV unavailable");
    const dialog = page.getByRole("dialog");
    await dialog.locator('input[type="file"]').setInputFiles({ name: "orders.csv", mimeType: "text/csv", buffer: await csv.body() });
    const submit = dialog.getByRole("button", { name: "Upload dataset" });
    await capture("upload", "receive-a-delivery", "Submit the retail delivery", "Upload dialog with the synthetic orders CSV selected and upload enabled.", [
      [dialog.getByText("orders.csv", { exact: true }), "Check the filename after selecting the downloaded CSV."],
      [submit, "Submit the file. PyLake inspects its contents before recording the result."]], data);
    await submit.click();
    const tab = (name) => page.getByRole("tab", { name });
    await tab("Preview").waitFor();
    const missing = page.getByRole("tabpanel").getByText("null", { exact: true });
    await missing.waitFor();
    await capture("preview", "inspect-the-contract", "Read the delivered rows", "Dataset preview shows repeated East orders and a West delivery with a null quantity.", [
      [tab("Preview"), "Select Preview to inspect individual delivered values."],
      [missing, "The fifth delivery has an unknown quantity. Record it as missing."]], data);
    await tab("Columns").click();
    const quantity = page.getByRole("tabpanel").getByRole("row", { name: /quantity/ });
    await quantity.waitFor();
    await page.getByText("Measuring columns").waitFor({ state: "detached" });
    await capture("schema", "inspect-the-contract", "Check the inferred contract", "Dataset columns lists the four fields and shows a missing value in quantity.", [
      [tab("Columns"), "Select Columns to review the inferred types."],
      [quantity, "Quantity is numeric and has at least one missing value in this delivery."]], data);

    for (const [lesson, answer] of [["receive-a-delivery", 1], ["inspect-the-contract", 0], ["measure-completeness", 2], ["verify-the-receipt", 1]]) {
      await page.goto(`${site}${course}/lessons/${lesson}`);
      await page.getByRole("radio").nth(answer).check();
      await button("Check answer").click();
      await page.getByText("Correct. Lesson complete.").waitFor();
    }
    await page.goto(site + course + "/lab");
    await page.locator(".monaco-editor").first().click();
    await page.keyboard.press("Control+A");
    await page.keyboard.insertText("SELECT region, COUNT(*) - COUNT(quantity) AS missing_quantity FROM orders GROUP BY region ORDER BY region");
    await button("Submit SQL").click();
    await page.getByText("Your SQL passed the sample and the grading cases.").waitFor();
    await button("Build and run pipeline").click();
    const status = page.getByRole("region", { name: "Publish the Gold table" }).getByText("Successful", { exact: true });
    await status.waitFor({ timeout: 90000 });
    await button("Verify published output").click();
    const onward = link("Continue to assessment");
    await onward.waitFor();
    await onward.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
    const verified = () => capture("verified-output", "verify-the-receipt", "Confirm the stored Gold result", "Course lab with a successful worker run and verified output ready for assessment.", [
      [status, "The worker finished the pipeline."],
      [onward, "Verification opened the Gold file and checked its regional values. Continue to the assessment."]], course + "/lab");

    await link("Open workspace pipeline").click();
    await page.getByRole("button", { name: /regional_missing_quantity/ }).or(page.getByRole("link", { name: /regional_missing_quantity/ })).first().click();
    const graph = page.getByRole("group", { name: /Pipeline dependency graph/ });
    const source = graph.getByRole("button", { name: /^Source,/ }), publish = graph.getByRole("button", { name: /^Publish,/ });
    await publish.waitFor();
    await page.waitForTimeout(500);
    await capture("pipeline", "verify-the-receipt", "Trace the dependency between steps", "The pipeline page shows the source step and the materialize step that depends on it.", [
      [source, "Source reads the dataset uploaded into this course workspace."],
      [publish, "Publish waits for Source and writes the regional result."]], pipelines);
    const run = page.getByRole("button", { name: /^Successful.*ms$/ }), steps = page.getByRole("table").filter({ hasText: "Publish" });
    await capture("run-monitor", "verify-the-receipt", "Inspect the completed run", "The run list shows a successful run beside the result of each step.", [
      [run, "Select the completed run to inspect its step outcomes."],
      [steps, "Both steps finished. Return to the lab to verify the output contents."]], pipelines);
    await page.goto(site + course + "/lab");
    await button("Verify published output").click();
    await page.getByRole("heading", { name: "Verify the published output" }).waitFor();
    await page.getByText(/^Gold version/).waitFor();
    await onward.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
    await verified();

    await onward.click();
    for (const [index, answer] of [1, 0, 2, 1, 0].entries()) await page.getByRole("group").filter({ has: page.getByRole("radio") }).nth(index).getByRole("radio").nth(answer).check();
    await button("Submit assessment").click();
    await button("Download certificate PDF").waitFor();
    await page.getByRole("checkbox", { name: /Allow public verification/ }).check();
    const verification = await link("Public verification page").getAttribute("href");
    const guest = await (await browser.newContext()).newPage();
    await guest.goto(site + verification);
    await guest.getByRole("heading", { name: "Valid", exact: true }).waitFor();

    if (check) {
      for (const id of images.keys()) {
        const asset = await context.request.get(`${site}/academy/ingestion/${id}.jpg`);
        if (!asset.ok() || !asset.headers()["content-type"]?.startsWith("image/jpeg")) throw Error("Missing deployed screenshot: " + id);
      }
      console.log(`Verified enrollment through public certificate lookup and all ${images.size} published images.`);
    } else {
      await mkdir(directory, { recursive: true });
      for (const [id, image] of images) await writeFile(path.join(directory, id + ".jpg"), image);
      await writeFile(path.resolve(__dirname, "../components/academy/ingestion-screens.json"), JSON.stringify(shots, null, 2) + "\n");
      console.log(`Captured ${shots.length} workflow steps in both themes.`);
    }
  } catch (error) {
    if (process.env.REVIEW_DEBUG) await browser.contexts()[0]?.pages()[0]?.screenshot({ path: process.env.REVIEW_DEBUG });
    throw error;
  } finally { await browser.close(); }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
