// Captures the real (non-preview) routes, for the harness-vs-real-build pixel diff.
// Usage: node realroutes.mjs <baseUrl> <outDir>
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
const require = createRequire("/Users/dwayneholness/Corex-AI-System/10_Active_Clients/kclc/kclc-website/package.json");
const { chromium } = require("@playwright/test");
const [base, outDir] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const ROUTES = ["/portal/sign-in", "/portal/sign-up", "/portal/forgot", "/portal/pending", "/this-page-does-not-exist"];
const browser = await chromium.launch();
const status = {};
for (const [w, h] of [[390, 844], [1440, 900]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  for (const r of ROUTES) {
    const resp = await page.goto(base + r, { waitUntil: "networkidle", timeout: 90000 });
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(1200);
    const s = r.replace(/^\//, "").replace(/\//g, "-");
    (status[r] ??= {})[w] = { status: resp?.status(), url: page.url().replace(base, "") };
    await page.screenshot({ path: path.join(outDir, `${s}-${w}.png`), fullPage: true });
  }
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(status));
