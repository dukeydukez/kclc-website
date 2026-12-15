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
const START_MARK = "function checkInPage";
const END_MARK = "async function tabToDotted";
const startAt = siblingSrc.indexOf(START_MARK);
const endAt = siblingSrc.indexOf(END_MARK);
if (startAt === -1 || endAt === -1 || endAt <= startAt) {
  throw new Error(`design-review-changes: could not find "${START_MARK}" ... "${END_MARK}" in design-review-whats-new.cjs; the sibling script changed, update the markers.`);
}
const checkInPage = new Function(`${siblingSrc.slice(startAt, endAt)}; return checkInPage;`)();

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
    if (!el) return; // not on this screen: leave no row rather than a stale "not found"
    const s = surface(el); const raw = toRgb(getComputedStyle(el).color);
    // Composite a translucent text colour (for example white at 80%) over the surface it sits on.
    const fg = raw.a < 1 ? { r: raw.r * raw.a + s.c.r * (1 - raw.a), g: raw.g * raw.a + s.c.g * (1 - raw.a), b: raw.b * raw.a + s.c.b * (1 - raw.a), a: 1 } : raw;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    out.push({ label, fg: hex(fg), bg: hex(s.c), bgFrom: s.tag, fontPx: fs, ratio: +ratio(fg, s.c).toFixed(2) });
  };
  const main = document.querySelector("main") || document.body;
  const byText = (root, sel, t) => [...root.querySelectorAll(sel)].find((e) => e.textContent.trim() === t && e.getBoundingClientRect().width > 0);
  text("h1 (page title)", main.querySelector("h1"));
  text("eyebrow above h1 (Portal updates)", byText(main, "p", "Portal updates"));
  text("date heading (h2 time)", main.querySelector("h2 time"));
  text("entry title (first h3)", main.querySelector("li h3"));
  text("first list-item paragraph (entry body on the changes page; row meta line on Home)", main.querySelector("li p"));
  text("Try it link (first)", main.querySelector('li a[aria-label^="Try it"]'));
  text("primary button label (Ask for a feature)", byText(main, "a", "Ask for a feature"));
  text("ask line under the button", [...main.querySelectorAll("header p")].find((p) => p.textContent.startsWith("Tell us")));
  text("staff-idea line under the day heading", [...main.querySelectorAll("section p")].find((p) => /began as/.test(p.textContent)));
  text("empty state body", [...main.querySelectorAll("div")].find((d) => d.textContent.trim() === "New portal features will be listed here." && d.children.length === 0));
  text("Home eyebrow (New in the portal)", byText(main, "span", "New in the portal"));
  text("Home Portal row link", (() => { const sp = byText(main, "span", "New in the portal"); return sp && sp.closest("li") && sp.closest("li").querySelector("a"); })());
  const navLink = [...document.querySelectorAll("aside a")].find((a) => a.getBoundingClientRect().width > 0 && /What/.test(a.textContent));
  const leaf = (a) => a && ([...a.querySelectorAll("*")].find((e) => e.children.length === 0 && e.textContent.trim().length > 0) || a);
  text("nav label on navy sidebar (What’s new)", leaf(navLink));
  const navHome = [...document.querySelectorAll("aside a")].find((a) => a.getBoundingClientRect().width > 0 && /Home/.test(a.textContent));
  text("nav label on navy sidebar (Home)", leaf(navHome));
  const tab = [...document.querySelectorAll("nav a, nav button")].find((a) => a.getBoundingClientRect().width > 0 && a.getBoundingClientRect().top > window.innerHeight - 100 && /Home/.test(a.textContent));
  text("tab bar label (Home)", leaf(tab));
  const time = main.querySelector("li time");
  if (time) text("Home item date/time", time);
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

// Keyboard tab-through: records each focus stop, whether it shows a visible outline, and a screenshot of key focused states.
async function keyboardPass(browser, notes, shots) {
  const probe = () => { const e = document.activeElement; if (!e || e === document.body) return null; const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); return { tag: e.tagName.toLowerCase(), name: (e.getAttribute("aria-label") || e.textContent || "").trim().replace(/\s+/g, " ").slice(0, 60), href: e.getAttribute("href"), outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth, outlineColor: cs.outlineColor, outlineOffset: cs.outlineOffset, box: { w: Math.round(r.width), h: Math.round(r.height) } }; };
  const visible = (p) => p && p.outlineStyle !== "none" && parseFloat(p.outlineWidth) >= 2;
  const log = { page: [], sidebar: null, moreSheet: null };
  // Desktop: tab through the page.
  let ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", bypassCSP: true });
  let page = await ctx.newPage();
  await setup(page, `${P}/changes`);
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    const p = await page.evaluate(probe);
    if (!p) continue;
    const onPage = p.name === "Ask for a feature" || p.name.startsWith("Try it") || p.href === "/portal/changes";
    if (p.href === "/portal/changes") { log.sidebar = { ...p, visibleRing: visible(p) }; const f = "focus-sidebar-whats-new-1440.png"; await page.screenshot({ path: path.join(OUT, f), clip: { x: 0, y: 0, width: 320, height: 900 } }); shots.push(f); }
    if (p.name === "Ask for a feature" || p.name.startsWith("Try it")) {
      log.page.push({ ...p, visibleRing: visible(p) });
      if (log.page.length === 1 || log.page.length === 2) { const f = `focus-page-${log.page.length === 1 ? "ask-button" : "first-try-it"}-1440.png`; const el = page.locator(":focus"); const b = await el.boundingBox(); await page.screenshot({ path: path.join(OUT, f), clip: { x: Math.max(0, b.x - 24), y: Math.max(0, b.y - 24), width: Math.min(640, b.width + 300), height: b.height + 48 } }); shots.push(f); }
    }
    void onPage;
  }
  await ctx.close();
  // Phone: open More, tab to What’s new.
  ctx = await browser.newContext({ viewport: { width: 375, height: 800 }, reducedMotion: "reduce", bypassCSP: true });
  page = await ctx.newPage();
  await setup(page, `${P}?unread=changes`);
  const more = page.getByRole("button", { name: /^More/ });
  await more.focus();
  const moreProbe = await page.evaluate(probe);
  await page.keyboard.press("Enter");
  await page.waitForSelector('[aria-label="More sections"]');
  let found = null;
  for (let i = 0; i < 30 && !found; i++) { await page.keyboard.press("Tab"); const p = await page.evaluate(probe); if (p && p.href === "/portal/changes") found = { ...p, visibleRing: visible(p) }; }
  const f = "focus-more-sheet-whats-new-375.png";
  await page.screenshot({ path: path.join(OUT, f), fullPage: false }); shots.push(f);
  log.moreSheet = { moreButton: moreProbe && { ...moreProbe, visibleRing: visible(moreProbe) }, whatsNewLink: found };
  await ctx.close();
  notes.push({ keyboard: log });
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
        if (width === 375) {
          // Full-page shot with fixed bars hidden so no card is cut, then stitched viewport slices (bar kept) so the bar is seen where it really sits.
          await page.addStyleTag({ content: "[data-shoot-hide]{display:none !important}" });
          await page.evaluate(() => document.querySelectorAll("*").forEach((e) => { if (getComputedStyle(e).position === "fixed") e.setAttribute("data-shoot-hide", "1"); }));
          await page.screenshot({ path: path.join(OUT, file), fullPage: true });
          shots.push(file);
          await page.evaluate(() => document.querySelectorAll("[data-shoot-hide]").forEach((e) => e.removeAttribute("data-shoot-hide")));
          const total = await page.evaluate(() => document.documentElement.scrollHeight);
          for (let i = 0, y = 0; y < total; i++, y += 800) {
            await page.evaluate((yy) => window.scrollTo(0, yy), y);
            const f = `${s.name}-375-slice${i + 1}.png`;
            await page.screenshot({ path: path.join(OUT, f), fullPage: false });
            shots.push(f);
          }
          await page.evaluate(() => window.scrollTo(0, 0));
          const vf = `${s.name}-375-viewport-with-tabbar.png`;
          await page.screenshot({ path: path.join(OUT, vf), fullPage: false });
          shots.push(vf);
        } else {
          await page.screenshot({ path: path.join(OUT, file), fullPage: true });
          shots.push(file);
        }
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
      await setup(page, `${P}/changes?state=empty`);
      contrast[`changes-empty-${width}`] = await page.evaluate(measureInPage);
      await setup(page, `${P}?whatsnew=portal`);
      contrast[`home-portal-row-${width}`] = await page.evaluate(measureInPage);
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
    await keyboardPass(browser, notes, shots);
  } finally { await browser.close(); }
  fs.writeFileSync(path.join(OUT, "widow-check.json"), JSON.stringify({ flags, notes, shots }, null, 2));
  fs.writeFileSync(path.join(OUT, "contrast.json"), JSON.stringify(contrast, null, 2));
  for (const f of flags) process.stdout.write(`${f.screen} | ${f.width} | ${f.where} | ${f.el} | "${f.word}" | ${f.text}\n`);
  process.stdout.write(`SHOTS ${shots.length} FLAGS ${flags.length}\n`);
})().catch((e) => { process.stderr.write(String(e) + "\n"); process.exit(1); });
