// Evidence for the Design Office: the plan board's progress bars and the
// "Draft in progress" label, at 375, 768 and 1440, with contrast and the
// shared stranded-word checker. Run against `next dev` (preview pages are dev-only).
const { chromium } = require(process.cwd() + "/node_modules/playwright-core");
const fs = require("node:fs");
const path = require("node:path");

const BASE = process.env.BASE || "http://localhost:3123";
const OUT = path.join(process.cwd(), "docs/design-review/plan-progress");
const src = fs.readFileSync(path.join(process.cwd(), "scripts/design-review-whats-new.cjs"), "utf8");
const checkInPage = new Function(`${src.slice(src.indexOf("function checkInPage"), src.indexOf("async function tabToDotted"))}; return checkInPage;`)();

// WCAG contrast between two computed colours (alpha flattened onto white).
function ratioIn() {
  const parse = (c) => { const m = c.match(/[\d.]+/g).map(Number); const a = m[3] ?? 1; return m.slice(0, 3).map((v) => v * a + 255 * (1 - a)); };
  const lum = (rgb) => { const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(parse(a)), lum(parse(b))].sort((p, q) => q - p); return +((x + 0.05) / (y + 0.05)).toFixed(2); };
  const bar = document.querySelector("[role=progressbar]");
  const fill = bar.firstElementChild;
  const words = bar.nextElementSibling;
  const card = bar.closest("li");
  return {
    fillOnTrack: ratio(getComputedStyle(fill).backgroundColor, getComputedStyle(bar).backgroundColor),
    trackOnCard: ratio(getComputedStyle(bar).backgroundColor, getComputedStyle(card).backgroundColor),
    words: ratio(getComputedStyle(words).color, getComputedStyle(card).backgroundColor),
  };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome" });
  const report = { checks: {}, contrast: null, bars: [] };
  for (const w of [375, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width: w, height: w < 768 ? 812 : 900 }, deviceScaleFactor: 2 });
    await page.goto(`${BASE}/portal/preview/plans`, { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT, `board-${w}-full.png`), fullPage: true });
    await page.screenshot({ path: path.join(OUT, `board-${w}-viewport.png`) });
    const draft = page.locator("li").filter({ hasText: "Draft in progress" }).first();
    await draft.scrollIntoViewIfNeeded();
    await draft.screenshot({ path: path.join(OUT, `draft-row-${w}.png`) });
    report.checks[`board-${w}`] = await page.evaluate(checkInPage);
    if (w === 375) {
      report.contrast = await page.evaluate(ratioIn);
      report.bars = await page.evaluate(() => [...document.querySelectorAll("[role=progressbar]")].map((b) => ({ label: b.getAttribute("aria-label"), text: b.getAttribute("aria-valuetext") })));
    }
    await page.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ contrast: report.contrast, bars: report.bars, issues: Object.fromEntries(Object.entries(report.checks).map(([k, v]) => [k, Array.isArray(v) ? v.length : v])) }, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
