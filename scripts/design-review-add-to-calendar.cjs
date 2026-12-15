/* eslint-disable @typescript-eslint/no-require-imports */
// Evidence pack for "Add to your calendar" on the event page and the portal clock:
// the event page at 375/768/1440 (full page and the card close up), the clock in the
// desktop sidebar and the phone top bar, measured contrast of every new text and
// button, the stranded-word and overflow check, and a keyboard tab-through of the card.
//   BASE=http://localhost:3123 node scripts/design-review-add-to-calendar.cjs
const { chromium } = require("playwright-core");
const fs = require("node:fs");
const path = require("node:path");
const siblingSrc = fs.readFileSync(path.join(__dirname, "design-review-whats-new.cjs"), "utf8");
const startAt = siblingSrc.indexOf("function checkInPage");
const endAt = siblingSrc.indexOf("async function tabToDotted");
if (startAt === -1 || endAt <= startAt) throw new Error("checker markers moved in design-review-whats-new.cjs");
const checkInPage = new Function(`${siblingSrc.slice(startAt, endAt)}; return checkInPage;`)();

const BASE = process.env.BASE || "http://localhost:3000";
const OUT = path.resolve(__dirname, "../docs/design-review/add-to-calendar");
const WIDTHS = [375, 768, 1440];
const EVENT = "/portal/preview/calendar/event";
const HOME = "/portal/preview";

function contrastOf(selectors) {
  const cv = document.createElement("canvas"); cv.width = cv.height = 1;
  const g = cv.getContext("2d", { willReadFrequently: true });
  const rgb = (c) => { g.clearRect(0, 0, 1, 1); g.fillStyle = "#000"; g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return +((x + 0.05) / (y + 0.05)).toFixed(2); };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.a > 0.95) return c; } return { r: 255, g: 255, b: 255, a: 1 }; };
  const blend = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
  const out = [];
  for (const [label, sel] of selectors) {
    for (const el of document.querySelectorAll(sel)) {
      const r = el.getBoundingClientRect(); if (r.width < 2) continue;
      const bg = bgOf(el); const fg = blend(rgb(getComputedStyle(el).color), bg);
      out.push({ label, text: el.textContent.trim().slice(0, 40), size: getComputedStyle(el).fontSize, weight: getComputedStyle(el).fontWeight, ratio: ratio(fg, bg) });
    }
  }
  return out;
}

// The clock is the <time> inside the sidebar or top bar. Home's own dated list
// items are <time> too, so waiting on any <time> fires before the clock mounts.
// The dev server can recompile mid-load and drop hydration; reload once before giving up.
async function waitForClock(page, attempt = 1) {
  for (let i = 0; i < 60; i++) {
    if (await page.evaluate(() => document.querySelector("aside time, header time") !== null)) return;
    await page.waitForTimeout(250);
  }
  if (attempt < 2) {
    process.stderr.write(`clock missing on ${page.url()}, reloading once\n`);
    await page.reload({ waitUntil: "networkidle" });
    return waitForClock(page, attempt + 1);
  }
  throw new Error(`clock never mounted on ${page.url()}`);
}

// Cumulative layout shift since navigation, from the browser's own layout-shift entries.
const CLS_INIT = () => {
  window.__cls = 0;
  new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
};

async function focusCardButton(page, w, name = "google") {
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    const inCard = await page.evaluate(() => !!document.activeElement?.closest("[aria-labelledby='add-to-calendar-heading']"));
    if (inCard) break;
  }
  const focused = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? "");
  if (!focused.startsWith("Google Calendar")) throw new Error(`focus landed on "${focused}" at ${w}`);
  // An element shot scrolls the card into view itself, so the ring is always in frame.
  await page.locator("[aria-labelledby='add-to-calendar-heading']").first().screenshot({ path: path.join(OUT, `focus-${w}-${name}.png`) });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome" });
  const report = { checks: {}, contrast: {}, keyboard: [] };
  for (const w of WIDTHS) {
    const page = await browser.newPage({ viewport: { width: w, height: w < 768 ? 812 : 900 }, deviceScaleFactor: 2 });
    page.on("pageerror", (e) => process.stderr.write(`pageerror ${w}: ${e.message.slice(0, 200)}\n`));
    await page.goto(`${BASE}${EVENT}`, { waitUntil: "networkidle" });
    await waitForClock(page);
    await page.screenshot({ path: path.join(OUT, `event-${w}-full.png`), fullPage: true });
    const card = page.locator("section[aria-labelledby='add-to-calendar-heading'], [aria-labelledby='add-to-calendar-heading']").first();
    await card.scrollIntoViewIfNeeded();
    await card.screenshot({ path: path.join(OUT, `card-${w}.png`) });
    await page.screenshot({ path: path.join(OUT, `event-${w}-viewport-card.png`) });
    report.checks[`event-${w}`] = await page.evaluate(checkInPage);
    report.contrast[`event-${w}`] = await page.evaluate(contrastOf, [
      ["card button", "[aria-labelledby='add-to-calendar-heading'] a"],
      ["card note", "[aria-labelledby='add-to-calendar-heading'] p"],
      ["clock", "time, time span"],
    ]);
    await page.goto(`${BASE}${HOME}`, { waitUntil: "networkidle" });
    await waitForClock(page);
    await page.screenshot({ path: path.join(OUT, `home-${w}-viewport.png`) });
    const clock = page.locator("time").filter({ visible: true }).first();
    const box = await clock.boundingBox();
    if (box) await page.screenshot({ path: path.join(OUT, `clock-${w}-closeup.png`), clip: { x: 0, y: 0, width: Math.min(w, w < 1024 ? w : 280), height: Math.min(260, box.y + box.height + 40) } });
    report.checks[`home-${w}`] = await page.evaluate(checkInPage);
    await page.close();
  }
  report.cls = {};
  report.repeating = {};
  for (const w of [375, 1440]) {
    const page = await browser.newPage({ viewport: { width: w, height: w < 768 ? 812 : 900 }, deviceScaleFactor: 2 });
    await page.addInitScript(CLS_INIT);
    for (const [name, url] of [["home", HOME], ["event", EVENT]]) {
      await page.goto(`${BASE}${url}`, { waitUntil: "networkidle" });
      await waitForClock(page);
      await page.waitForTimeout(1500);
      report.cls[`${name}-${w}`] = +(await page.evaluate(() => window.__cls)).toFixed(4);
    }
    await page.goto(`${BASE}${EVENT}`, { waitUntil: "networkidle" });
    await waitForClock(page);
    await focusCardButton(page, w);
    report.keyboard = await page.evaluate(() => [...document.querySelectorAll("[aria-labelledby='add-to-calendar-heading'] a")].map((a) => a.textContent.trim()));
    await page.goto(`${BASE}${EVENT}?kind=repeating`, { waitUntil: "networkidle" });
    await waitForClock(page);
    await page.screenshot({ path: path.join(OUT, `repeating-${w}-full.png`), fullPage: true });
    const card = page.locator("[aria-labelledby='add-to-calendar-heading']").first();
    await card.scrollIntoViewIfNeeded();
    await card.screenshot({ path: path.join(OUT, `repeating-card-${w}.png`) });
    const google = await page.getAttribute("[aria-labelledby='add-to-calendar-heading'] a[target='_blank']", "href");
    const q = new URL(google).searchParams;
    report.repeating[w] = { text: q.get("text"), dates: q.get("dates"), ctz: q.get("ctz"), recur: q.get("recur") };
    report.checks[`repeating-${w}`] = await page.evaluate(checkInPage);
    await page.goto(`${BASE}${EVENT}?kind=repeating`, { waitUntil: "networkidle" });
    await waitForClock(page);
    await focusCardButton(page, w, "repeating");
    // The What’s New entry that announces the feature, as staff will read it.
    await page.goto(`${BASE}/portal/preview/changes`, { waitUntil: "networkidle" });
    await waitForClock(page);
    const entry = page.locator("li, article").filter({ hasText: "Add an event to your own calendar" }).first();
    await entry.scrollIntoViewIfNeeded();
    await entry.screenshot({ path: path.join(OUT, `whats-new-entry-${w}.png`) });
    report.checks[`whats-new-${w}`] = await page.evaluate(checkInPage);
    await page.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ cls: report.cls, repeating: report.repeating, keyboard: report.keyboard, contrast: report.contrast["event-1440"], issues: Object.fromEntries(Object.entries(report.checks).map(([k, v]) => [k, Array.isArray(v) ? v.length : v])) }, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
