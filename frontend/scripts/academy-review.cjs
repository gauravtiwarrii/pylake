/* Run against a disposable, migrated local API, native worker and production UI. */
const { chromium } = require("playwright-core");
const { randomUUID } = require("node:crypto");
const { mkdir, readFile } = require("node:fs/promises");
const path = require("node:path");

async function main() {
  const site = process.env.REVIEW_SITE || "http://127.0.0.1:3189";
  const api = process.env.REVIEW_API || "http://127.0.0.1:8189";
  for (const origin of [site, api]) {
    if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname))
      throw Error("Use a local review environment");
  }
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const ctx = await browser.newContext({
      viewport: { width: 1400, height: 950 },
    });
    await ctx.route("**/api/v1/**", async (route) => {
      const url = new URL(route.request().url());
      await route.fulfill({
        response: await route.fetch({ url: api + url.pathname + url.search }),
      });
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    const screenshotDir = process.env.REVIEW_SCREENSHOT_DIR || path.resolve(__dirname, "../../docs/academy");
    await mkdir(screenshotDir, { recursive: true });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const link = (name) => page.getByRole("link", { name, exact: true });
    await page.goto(site + "/academy");
    await link("Start learning").waitFor();
    await page.screenshot({
      path: path.join(screenshotDir, "academy-desktop.png"),
    });
    await page.setViewportSize({ width: 390, height: 844 });
    if (
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      )
    )
      throw Error("Mobile home overflows");
    await page.screenshot({
      path: path.join(screenshotDir, "academy-mobile.png"),
    });
    await link("Explore learning paths →").click();
    await link("1. Introduction to Data Engineering →").click();
    await link("Create account").click();
    const email = randomUUID() + "@example.com",
      password = randomUUID();
    await page.getByLabel("Full name").fill("Academy Learner");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await button("Create account").click();
    await page.waitForURL("**/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await button("Sign in").click();
    await button("Enroll in course").click();
    await link("Resume learning").click();
    const lessonSlugs = ["engineering", "responsibilities", "roles", "representations", "batch-stream", "lifecycle", "stack", "architecture", "pylake", "first-pipeline"];
    for (const [i, answer] of [0, 1, 2, 0, 1, 2, 0, 1, 2, 0].entries()) {
      await page.waitForURL("**/lessons/" + lessonSlugs[i]);
      await page.getByRole("radio").nth(answer).check();
      await button("Check answer").click();
      await link("Continue →").click();
    }
    await page
      .getByLabel("SQL editor")
      .fill(
        "SELECT region, SUM(quantity*unit_price) AS revenue FROM (SELECT DISTINCT * FROM orders WHERE quantity>0) d GROUP BY region",
      );
    await button("Run SQL").click();
    await page.getByText("Query finished.", { exact: true }).waitFor();
    await button("Submit SQL").click();
    await button("Build and run pipeline").click();
    await link("Open workspace pipeline ↗").waitFor();
    const deadline = Date.now() + 90000;
    while (!(await page.getByText("SUCCEEDED", { exact: true }).isVisible())) {
      if (Date.now() > deadline) throw Error("Worker did not finish");
      await page.waitForTimeout(750);
      await button("Check or retry run").click();
    }
    await button("Verify published output").click();
    await link("Continue to assessment →").waitFor();
    await page.setViewportSize({ width: 1400, height: 950 });
    await page.screenshot({
      path: path.join(screenshotDir, "verified-lab.png"),
      fullPage: true,
    });
    await link("Continue to assessment →").click();
    for (const [index, answer] of [1, 2, 0, 1, 2].entries()) {
      await page
        .getByRole("group")
        .nth(index)
        .getByRole("radio")
        .nth(answer)
        .check();
    }
    await button("Submit assessment").click();
    await page.getByText("100%", { exact: true }).waitFor();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      button("Download certificate PDF").click(),
    ]);
    if (
      !(await readFile(await download.path()))
        .subarray(0, 4)
        .equals(Buffer.from("%PDF"))
    )
      throw Error("Invalid certificate");
    await page
      .getByRole("checkbox", { name: /Allow public verification/ })
      .click();
    const verification = await link("Public verification page →").getAttribute(
      "href",
    );
    const verifier = await browser.newContext();
    await verifier.route("**/api/v1/**", async (route) => {
      await route.fulfill({
        response: await route.fetch({
          url: api + new URL(route.request().url()).pathname,
        }),
      });
    });
    const guest = await verifier.newPage();
    await guest.goto(site + verification);
    await guest.getByRole("heading", { name: "Valid", exact: true }).waitFor();
    await link("Next course · Reconciling Order Counts →").click();
    await button("Enroll in course").click();
    await page.reload();
    await link("Resume learning").click();
    await page
      .getByRole("heading", { name: "Count at the right grain" })
      .waitFor();
    await page.goto(site + "/docs/api");
    await page.getByText("Start Lab", { exact: true }).waitFor();
    console.log(
      "Passed public discovery, mobile layout, signup, login, ten lesson checks, SQL, worker output, assessment, PDF, public verification, next-course persistence and API reference.",
    );
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
