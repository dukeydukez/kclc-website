// Evidence for the Design Office: the plan board's segmented progress bars (one per section), the
// "Draft in progress" label, at 375, 768 and 1440, with contrast and the
// shared stranded-word checker. Run against `next dev` (preview pages are dev-only).
const { chromium } = require(process.cwd() + "/node_modules/playwright-core");
const fs = require("node:fs");
const path = require("node:path");

const BASE = process.env.BASE || "http://localhost:3123";
const OUT = path.join(process.cwd(), "docs/design-review/plan-progress");
const src = fs.readFileSync(path.join(process.cwd(), "scripts/design-review-whats-new.cjs"), "utf8");
const checkInPage = new Function(`${src.slice(src.indexOf("function checkInPage"), src.indexOf("async function tabToDotted"))}; return checkInPage;`)();

// WCAG contrast, alpha flattened onto white (every surface here sits on a white card).
function measure() {
  const parse = (c) => { const m = c.match(/[\d.]+/g).map(Number); const a = m[3] ?? 1; return m.slice(0, 3).map((v) => v * a + 255 * (1 - a)); };
  const lum = (rgb) => { const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(parse(a)), lum(parse(b))].sort((p, q) => q - p); return +((x + 0.05) / (y + 0.05)).toFixed(2); };
  const css = (el) => getComputedStyle(el);
  const rowWith = (t) => [...document.querySelectorAll("li")].find((li) => li.textContent.includes(t));
  const pill = (t) => [...document.querySelectorAll("span")].find((s) => s.textContent.trim() === t && s.className.includes("rounded-full"));
  const bar = document.querySelector("[role=progressbar]");
  const card = bar.closest("li");
  const cardBg = css(card).backgroundColor;
  const lit = document.querySelector("[role=progressbar] [data-done=true]");
  const empty = document.querySelector("[role=progressbar] [data-done=false]");
  // Tailwind stacks several shadows; the ring is the one with a spread, the rest are transparent.
  const ringColour = (css(empty).boxShadow.match(/rgba?\([^)]+\)(?= 0px 0px 0px 1px)/) || [])[0];
  const out = {
    litSegmentOnCard: ratio(css(lit).backgroundColor, cardBg),
    litSegmentOnEmptyFill: ratio(css(lit).backgroundColor, css(empty).backgroundColor),
    emptyOutlineOnCard: ringColour ? ratio(ringColour, cardBg) : null,
    emptyFillOnCard: ratio(css(empty).backgroundColor, cardBg),
    segment: { width: Math.round(lit.getBoundingClientRect().width), height: Math.round(lit.getBoundingClientRect().height), gap: parseFloat(css(bar).columnGap) },
  };
  for (const [key, t] of [["countUnfinished", "Prayer"], ["countComplete", "Worship"]]) {
    const w = rowWith(t)?.querySelector("[role=progressbar]")?.nextElementSibling;
    if (w) out[key] = { text: w.textContent, weight: css(w).fontWeight, ratio: ratio(css(w).color, cardBg) };
  }
  for (const t of ["Draft in progress", "Not started", "Late", "Final"]) {
    const p = pill(t);
    if (p) out[`pill ${t}`] = ratio(css(p).color, css(p).backgroundColor);
  }
  const grey = [...document.querySelectorAll("p")].find((p) => /^(Last submitted|Draft saved|Not submitted)/.test(p.textContent));
  out.submittedLine = { text: grey.textContent, ratio: ratio(css(grey).color, cardBg) };
  return out;
}

const HIDE_DEV = "nextjs-portal, [data-nextjs-toast], [data-next-badge-root] { display: none !important; }";

async function open(browser, w, url) {
  const page = await browser.newPage({ viewport: { width: w, height: w < 768 ? 812 : 900 }, deviceScaleFactor: 2 });
  await page.goto(`${BASE}${url}`, { waitUntil: "networkidle" });
  await page.addStyleTag({ content: HIDE_DEV });
  await page.waitForTimeout(600);
  return page;
}

async function shotRow(page, text, file) {
  const row = page.locator("li").filter({ hasText: text }).first();
  await row.scrollIntoViewIfNeeded();
  await row.screenshot({ path: path.join(OUT, file) });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome" });
  const report = { checks: {}, contrast: null, bars: [], tab: [] };
  for (const w of [375, 768, 1440]) {
    const page = await open(browser, w, "/portal/preview/plans");
    await page.screenshot({ path: path.join(OUT, `board-${w}-full.png`), fullPage: true });
    await page.screenshot({ path: path.join(OUT, `board-${w}-viewport.png`) });
    await shotRow(page, "Draft in progress", `draft-row-${w}.png`);
    if (w !== 768) {
      await shotRow(page, "Prayer", `empty-row-${w}.png`);
      await shotRow(page, "Worship", `final-row-${w}.png`);
    }
    report.checks[`board-${w}`] = await page.evaluate(checkInPage);
    if (w === 375) {
      report.contrast = await page.evaluate(measure);
      report.bars = await page.evaluate(() => [...document.querySelectorAll("[role=progressbar]")].map((b) => ({ label: b.getAttribute("aria-label"), text: b.getAttribute("aria-valuetext") })));
    }
    if (w === 1440) {
      // Tab through the board: the bars must not take focus; every stop should be a link.
      await page.evaluate(() => window.scrollTo(0, 0));
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press("Tab");
        const stop = await page.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName.toLowerCase()}${a.getAttribute("role") ? `[${a.getAttribute("role")}]` : ""}: ${(a.textContent || "").trim().slice(0, 50)}` : null; });
        report.tab.push(stop);
        if (i === 20) await page.screenshot({ path: path.join(OUT, "tab-focus-1440.png") });
      }
    }
    await page.close();
  }
  for (const w of [375, 1440]) {
    let page = await open(browser, w, "/portal/preview?plan=1");
    const card = page.getByRole("region", { name: "2027 plan" });
    await card.scrollIntoViewIfNeeded();
    await card.screenshot({ path: path.join(OUT, `home-card-${w}.png`) });
    report.checks[`home-${w}`] = await page.evaluate(checkInPage);
    await page.close();
    page = await open(browser, w, "/portal/preview/plans/editor?state=budget");
    await page.locator("header").filter({ hasText: "2027 ministry plan" }).first().screenshot({ path: path.join(OUT, `plan-page-pill-${w}.png`) });
    await page.screenshot({ path: path.join(OUT, `plan-page-${w}-viewport.png`) });
    report.checks[`plan-page-${w}`] = await page.evaluate(checkInPage);
    await page.close();
    page = await open(browser, w, "/portal/preview/changes");
    const entry = page.locator("li, article").filter({ hasText: "See how far each plan has come" }).last();
    await entry.scrollIntoViewIfNeeded();
    await entry.screenshot({ path: path.join(OUT, `whats-new-entry-${w}.png`) });
    report.checks[`whats-new-${w}`] = await page.evaluate(checkInPage);
    await page.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 2));
  const progressbarFocus = report.tab.filter((t) => t && t.includes("[progressbar]")).length;
  console.log(JSON.stringify({ contrast: report.contrast, bars: report.bars, progressbarFocus, tab: report.tab.slice(0, 40), issues: Object.fromEntries(Object.entries(report.checks).map(([k, v]) => [k, Array.isArray(v) ? v.length : v])) }, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
