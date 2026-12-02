/* Local browser review against a disposable API and its own real workspace. */
const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { chromium } = require("playwright-core");

const stage = process.argv[2] || "after";
if (!["before", "after"].includes(stage)) throw Error("Expected before or after");
const site = process.env.REVIEW_SITE || "http://127.0.0.1:3074";
const api = process.env.REVIEW_API || "http://127.0.0.1:8074";
for (const url of [site, api]) {
  if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname)) throw Error("Use local review servers");
}
const dest = path.resolve(__dirname, "../../docs/black-diamond", stage);
const routes = ["home", "login", "register", "workspaces", "overview", "data", "lakehouse", "sql", "pipelines", "catalog", "ask", "impact", "ai", "autopilot", "audit"];
if (stage === "after") routes.push("quality", "settings");

async function seed(browser) {
  const ctx = await browser.newContext();
  const base = api + "/api/v1";
  const key = randomUUID();
  const account = { email: key + "@example.com", password: randomUUID(), full_name: "Alex Rivera" };
  let headers = {};
  async function post(route, options) {
    const res = await ctx.request.post(base + route, { headers, ...options });
    if (!res.ok()) throw Error(route + " returned " + res.status() + ": " + (await res.text()).slice(0,220));
    return res.json();
  }
  await post("/auth/register", { data: account });
  await post("/auth/login", { data: account });
  headers = { "X-CSRF-Token": (await ctx.cookies()).find(c => c.name === "pylake_csrf").value };
  const { id } = await post("/workspaces", { data: { name: "Field Operations", slug: "field-" + key, description: "Field telemetry and station operations." } });
  const prefix = "/workspaces/" + id;
  const csv = "station,region,observations\nNorth Pier,Coast,18\nJuniper Ridge,Highlands,27\nOrchard Point,Valley,35\n";
  const data = await post(prefix + "/datasets/upload", { multipart: { name: "station_readings", file: {name: "stations.csv", mimeType: "text/csv", buffer: Buffer.from(csv)} } });
  const query = "SELECT 1 AS observation";
  await post(prefix + "/sql/saved", {data:{name:"Observation check", sql_text: query}});
  await post(prefix + "/sql/execute", {data:{sql:query}});
  const pipe = await post(prefix + "/pipelines", {data:{name:"Station observations",steps:[{step_key:"source",name:"Read stations",step_type:"SOURCE_DATASET",configuration:{dataset_id:data.id},execution_order:1},{step_key:"quality",name:"Check readings",step_type:"DATA_QUALITY",dependencies:["source"],execution_order:2}]}});
  const state = await ctx.storageState();
  await ctx.close();
  return { id, state, pipeline:pipe.id };
}

async function main() {
  await fs.mkdir(dest, {recursive:true});
  const browser = await chromium.launch({channel:process.env.REVIEW_BROWSER || "chrome", headless:true});
  try {
    const {id,state} = await seed(browser);
    const results = [];
    for (const [size,width,height] of [["desktop",1440,900],["mobile",390,844]]) {
      for (const theme of ["dark","light"]) {
        const options = {viewport:{width,height},colorScheme:theme,reducedMotion:"reduce"};
        const publicCtx = await browser.newContext(options);
        const signed = await browser.newContext({...options,storageState:state});
        for (const ctx of [publicCtx,signed]) await ctx.addInitScript(t => localStorage.setItem("pylake-theme",t),theme);
        for (const [index,route] of routes.entries()) {
          const page = await (index < 3 ? publicCtx : signed).newPage();
          const url = index < 4 ? (index === 0 ? "/" : "/" + route) : "/workspaces/" + id + (route === "overview" ? "" : "/" + route);
          const errors = [];
          const record = e => errors.push(e.message);
          page.on("pageerror",record);
          const response = await page.goto(site + url,{waitUntil:"domcontentloaded",timeout:120000});
          await page.waitForLoadState("networkidle",{timeout:10000}).catch(()=>{});
          await page.evaluate(() => document.fonts.ready);
          await page.locator("nextjs-portal").evaluateAll(el => el.forEach(e => e.style.display="none"));
          const actual = new URL(page.url()).pathname;
          if (actual !== url || response.status() >= 400) throw Error(route + " redirected or failed: " + actual + " " + response.status());
          const checks = await page.evaluate(() => ({
            overflow:document.documentElement.scrollWidth - innerWidth,
            headings:[...document.querySelectorAll("main h1,main h2")].slice(0,4).map(e=>e.textContent),
            theme:document.documentElement.dataset.theme
          }));
          await page.screenshot({path:path.join(dest,[route,size,theme].join("-")+".jpg"),type:"jpeg",quality:80,animations:"disabled"});
          if (route==="home" && size==="desktop" && theme==="dark") await page.screenshot({path:path.join(dest,"home-full.jpg"),fullPage:true,type:"jpeg",quality:76,animations:"disabled"});
          page.off("pageerror",record);
          results.push({route,size,theme,...checks,errors});
          console.log(stage,size,theme,route,checks.overflow);
          await page.close();
        }
        await Promise.all([publicCtx.close(),signed.close()]);
      }
    }
    await fs.writeFile(path.join(dest,"observations.json"), JSON.stringify(results,null,2));
  } finally {await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
