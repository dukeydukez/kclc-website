/* eslint-disable @typescript-eslint/no-require-imports */
// Evidence pack for the "What's new in the portal" (changes) design review: screenshots at
// 375/768/1440, the nav dot and icon crops, measured contrast, and the stranded-word and
// overflow check on headings and entry titles. Sibling of design-review-whats-new.cjs; the
// checker is reused from it so both packs apply the same rules.
//   BASE=http://localhost:3057 node scripts/design-review-changes.cjs
const { chromium } = require("playwright-core");
const fs = require("node:fs");
const path = require("node:path");
// Reuse the sibling pack's checker verbatim (same rules) by lifting its source text.
const siblingSrc = fs.readFileSync(path.join(__dirname, "design-review-whats-new.cjs"), "utf8");
const checkInPage = new Function(`${siblingSrc.slice(siblingSrc.indexOf("function checkInPage"), siblingSrc.indexOf("async function tabToDotted"))}; return checkInPage;`)();

const BASE = process.env.BASE || "http://localhost:3000";
const OUT = path.resolve(__dirname, "../docs/design-review/changes");
const WIDTHS = [375, 768, 1440];
const P = "/portal/preview";
const SCREENS = [
  { name: "changes-populated", url: `${P}/changes` },
  { name: "changes-empty", url: `${P}/changes?state=empty` },
  { name: "home-whatsnew-portal", url: `${P}?whatsnew=portal` },
];

// Contrast helpers run in the page so computed colours come from the real cascade.
function measureInPage() {
  const cv = document.createElement("canvas"); cv.width = cv.height = 1;
  const g = cv.getContext("2d", { willReadFrequently: true });
  const toRgb = (c) => { g.clearRect(0, 0, 1, 1); g.fillStyle = "#000"; g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const surface = (el) => { for (let e = el; e; e = e.parentElement) { const c = toRgb(getComputedStyle(e).backgroundColor); if (c && c.a > 0.95) return { c, tag: e.tagName.toLowerCase() + (typeof e.className === "string" ? "." + e.className.split(/\s+/)[0] : "") }; } return { c: { r: 255, g: 255, b: 255, a: 1 }, tag: "default white" }; };
  const hex = (c) => "#" + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  const out = [];
  const text = (label, el) => {
    if (!el) { out.push({ label, note: "element not found" }); return; }
    const fg = toRgb(getComputedStyle(el).color); const s = surface(el);
    const fs = parseFloat(getComputedStyle(el).fontSize);
    out.push({ label, fg: hex(fg), bg: hex(s.c), bgFrom: s.tag, fontPx: fs, ratio: +ratio(fg, s.c).toFixed(2) });
  };
  const main = document.querySelector("main") || document.body;
  text("h1", main.querySelector("h1"));
  text("entry title", main.querySelector("article h2, article h3, li h2, li h3"));
  const ps = [...main.querySelectorAll("p")].filter((p) => p.getBoundingClientRect().width > 2);
  text("body text (first paragraph)", ps[0]);
  text("body text (last paragraph)", ps[ps.length - 1]);
  const time = main.querySelector("time");
  if (time) text("date/time", time);
  const dots = [...document.querySelectorAll("[data-unread-dot]")].filter((d) => { const r = d.getBoundingClientRect(); return r.width > 0; });
  dots.forEach((d, i) => {
    const link = d.closest("a,button");
    const ring = getComputedStyle(d).getPropertyValue("--tw-ring-color");
    const bg = toRgb(getComputedStyle(d).backgroundColor);
    const s = surface(d.parentElement);
    out.push({ label: `dot ${i + 1} (${(link && link.textContent.trim().replace(/\s+/g, " ")) || "?"})`, dot: hex(bg), surface: hex(s.c), surfaceFrom: s.tag, ring, size: d.getBoundingClientRect().width, ratio: +ratio(bg, s.c).toFixed(2) });
  });
  return out;
}

async function setup(page, url) {
  await page.goto(BASE + url, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const flags = [], shots = [], notes = [], contrast = {};
  try {
    for (const width of WIDTHS) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", bypassCSP: true });
      const page = await ctx.newPage();
      for (const s of SCREENS) {
        await setup(page, s.url);
        const file = `${s.name}-${width}.png`;
        await page.screenshot({ path: path.join(OUT, file), fullPage: true });
        shots.push(file);
        for (const h of await page.evaluate(checkInPage)) flags.push({ screen: s.name, width, ...h });
        if (s.name === "changes-populated") {
          const heads = await page.evaluate(() => [...document.querySelectorAll("main h1, main h2, main h3")].map((h) => ({ tag: h.tagName, text: h.textContent.trim(), lines: Math.round(h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight)) })));
          notes.push({ headings: width, heads });
        }
      }
      // Dot for `changes` only (?unread=changes).
      await setup(page, `${P}/changes?x=1`);
      await setup(page, `${P}?unread=changes`);
      const file = `nav-dot-changes-only-${width}.png`;
      await page.screenshot({ path: path.join(OUT, file), fullPage: false });
      shots.push(file);
      contrast[`unread-changes-only-${width}`] = await page.evaluate(measureInPage);
      if (width === 1440) {
        const nav = page.locator("aside, nav").filter({ has: page.locator('a[href="/portal/changes"]') }).first();
        const box = await nav.boundingBox();
        await page.screenshot({ path: path.join(OUT, "nav-dot-sidebar-navy-1440-crop.png"), clip: { x: box.x, y: box.y, width: box.width, height: Math.min(box.height, 900) } });
        shots.push("nav-dot-sidebar-navy-1440-crop.png");
      }
      if (width === 375) {
        await page.getByRole("button", { name: /^More/ }).click();
        await page.waitForSelector('[aria-label="More sections"]');
        await page.screenshot({ path: path.join(OUT, "nav-dot-more-sheet-white-375.png"), fullPage: false });
        shots.push("nav-dot-more-sheet-white-375.png");
        contrast["more-sheet-open-375"] = await page.evaluate(measureInPage);
        const sheetLink = page.locator('[aria-label="More sections"] a[href="/portal/changes"]');
        notes.push({ moreSheetHasChangesLink: await sheetLink.count(), sheetDotCount: await page.locator('[aria-label="More sections"] [data-unread-dot]').count() });
      }
      // Page contrast (no dots needed): body text on the changes page.
      await setup(page, `${P}/changes`);
      contrast[`changes-page-${width}`] = await page.evaluate(measureInPage);
      await ctx.close();
    }
    // Icon crop at real size (1x) and magnified (4x), next to the two icons above it in the sidebar.
    for (const dsf of [1, 4]) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: dsf, reducedMotion: "reduce", bypassCSP: true });
      const page = await ctx.newPage();
      await setup(page, `${P}?unread=changes`);
      const links = page.locator('aside a, nav a').filter({ has: page.locator("svg") });
      const hrefs = await links.evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.getAttribute("href")));
      const uniq = [...new Set(hrefs)];
      const idx = uniq.indexOf("/portal/changes");
      const group = uniq.slice(Math.max(0, idx - 2), idx + 1);
      const rects = [];
      for (const h of group) { const ic = page.locator(`a[href="${h}"] svg`).first(); rects.push({ h, b: await ic.boundingBox() }); }
      const x1 = Math.min(...rects.map((r) => r.b.x)) - 12, x2 = Math.max(...rects.map((r) => r.b.x + r.b.width)) + 12;
      const y1 = Math.min(...rects.map((r) => r.b.y)) - 10, y2 = Math.max(...rects.map((r) => r.b.y + r.b.height)) + 10;
      const file = dsf === 1 ? "icon-changes-real-size.png" : "icon-changes-4x.png";
      await page.screenshot({ path: path.join(OUT, file), clip: { x: x1, y: y1, width: x2 - x1, height: y2 - y1 } });
      shots.push(file);
      notes.push({ iconCrop: file, dsf, order: group, iconSizePx: rects.map((r) => ({ href: r.h, w: r.b.width, h: r.b.height })) });
      await ctx.close();
    }
  } finally { await browser.close(); }
  fs.writeFileSync(path.join(OUT, "widow-check.json"), JSON.stringify({ flags, notes, shots }, null, 2));
  fs.writeFileSync(path.join(OUT, "contrast.json"), JSON.stringify(contrast, null, 2));
  for (const f of flags) process.stdout.write(`${f.screen} | ${f.width} | ${f.where} | ${f.el} | "${f.word}" | ${f.text}\n`);
  process.stdout.write(`SHOTS ${shots.length} FLAGS ${flags.length}\n`);
})().catch((e) => { process.stderr.write(String(e) + "\n"); process.exit(1); });
