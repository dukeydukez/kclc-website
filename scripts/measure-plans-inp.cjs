// Interaction latency (INP) for the ministry Plans screens on a production build.
// Lighthouse cannot measure INP, so this records PerformanceObserver "event" entries
// (the same data web-vitals uses) with 4x CPU slowdown and Slow 4G, on a mobile viewport.
// Needs the preview routes reachable in the build under test (see EVIDENCE.md for how).
//   BASE=http://localhost:3055 node scripts/measure-plans-inp.cjs
const { chromium } = require("playwright-core");

const BASE = process.env.BASE || "http://localhost:3055";
const P = "/portal/preview/plans";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const OBSERVER = `
  window.__inp = [];
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.interactionId) window.__inp.push({ id: e.interactionId, type: e.name, duration: e.duration, start: e.startTime });
    }
  }).observe({ type: "event", buffered: true, durationThreshold: 16 });
`;

// One interaction = all entries sharing an interactionId; its latency is the longest entry.
async function collect(page, label) {
  await page.waitForTimeout(500);
  const raw = await page.evaluate(() => window.__inp.splice(0));
  const byId = new Map();
  for (const e of raw) byId.set(e.id, Math.max(byId.get(e.id) ?? 0, e.duration));
  const worst = Math.max(0, ...byId.values());
  return { label, interactions: byId.size, worst };
}

async function open(browser, url, viewport = { width: 412, height: 823 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.addInitScript(OBSERVER);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1638.4 * 1024) / 8, uploadThroughput: (675 * 1024) / 8 });
  await page.goto(BASE + url, { waitUntil: "load" });
  await page.waitForTimeout(2500); // hydrate before interacting
  return { ctx, page };
}

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const out = [];

  let { ctx, page } = await open(browser, `${P}/editor?state=budget`);
  await page.locator('input[type="text"], input:not([type])').first().click();
  await page.waitForTimeout(300);
  await page.keyboard.type("Grace Adeyemi-Williamson (Kings Kidz)", { delay: 60 });
  out.push(await collect(page, "editor budget: type in text field"));
  await ctx.close();

  // Sections are buttons at desktop width (a native select on mobile); real clicks only.
  ({ ctx, page } = await open(browser, `${P}/editor?state=budget`, { width: 1280, height: 900 }));
  for (const name of [/^7\. Budget/, /^1\./, /^4\./]) {
    await page.getByRole("button", { name }).first().click();
    await page.waitForTimeout(400);
  }
  out.push(await collect(page, "editor budget (desktop): switch section x3"));
  await ctx.close();

  ({ ctx, page } = await open(browser, `${P}/reader?state=reviewer`));
  await page.getByRole("button", { name: "Add a comment" }).first().click();
  out.push(await collect(page, "reader: open comment form"));
  await page.locator("textarea").first().click();
  await page.keyboard.type("Please confirm the venue deposit.", { delay: 60 });
  out.push(await collect(page, "reader: type in comment"));
  await ctx.close();

  await browser.close();
  console.log(JSON.stringify(out, null, 2));
  console.log("worst interaction (ms):", Math.max(...out.map((r) => r.worst)).toFixed(0));
})().catch((e) => { console.error(e); process.exit(1); });
