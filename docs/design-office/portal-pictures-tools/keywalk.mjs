// Keyboard walks for the profile pictures round.
// 1. Person page (admin editor) in each state, at 390 and 1440: the Phase 2 walk (Tab from load
//    until focus leaves the document; ring, ring contrast, clearance above the tab bar), STOP
//    copied from portal-phase-2-tools/keywalk.mjs unchanged.
// 2. The remove-confirm loop on the person page: Remove -> focus lands on "Keep it" -> Keep it ->
//    focus back on Remove; then Remove -> "Yes, remove" -> focus on "Add a picture".
// 3. The crop dialog (?state=crop on My account): where focus lands on open, every Tab stop
//    (does focus stay in the dialog), arrow and Shift+arrow move the photo, the zoom slider
//    moves by keyboard, Escape closes and returns focus.
// 4. Design Office round 1 fix wave: the same walk as 1 on /events, the directory, the forum list
//    and the admin digest page, at 390 and 1440, under reduced motion so a focus scroll lands at once.
// Usage: node keywalk.mjs <baseUrl> <outJson>
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire("/Users/dwayneholness/Corex-AI-System/10_Active_Clients/kclc/kclc-website/package.json");
const { chromium } = require("@playwright/test");
const [base, out] = process.argv.slice(2);

const STOP = () => {
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return { left: true };
  const parse = (c) => { const m = c && c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (start) => { for (let a = start; a; a = a.parentElement) { const c = parse(getComputedStyle(a).backgroundColor); if (c && c.a === 1) return c; } return { r: 255, g: 255, b: 255, a: 1 }; };
  const cs = getComputedStyle(el);
  const hasOutline = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0;
  const shadow = cs.boxShadow !== "none" ? parse(cs.boxShadow) : null;
  const ringColor = hasOutline ? parse(cs.outlineColor) : shadow;
  const behind = cs.position === "fixed" ? (() => { const b = el.getBoundingClientRect(); return document.elementsFromPoint(b.left - 3, b.top - 3).find((x) => x !== el && !el.contains(x)); })() : null;
  const bg = bgOf(behind ?? el.parentElement);
  const ratio = ringColor ? (() => { const L1 = lum(ringColor), L2 = lum(bg); return Math.round(((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)) * 100) / 100; })() : null;
  const r = el.getBoundingClientRect();
  const bar = document.querySelector("nav[aria-label='Portal'].fixed");
  const barTop = bar && getComputedStyle(bar).display !== "none" ? bar.getBoundingClientRect().top : innerHeight;
  const inBar = !!el.closest("nav[aria-label='Portal'].fixed");
  return {
    left: false,
    name: `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") || el.textContent || el.getAttribute("name") || "").trim().replace(/\s+/g, " ").slice(0, 40)}"`,
    ring: hasOutline ? `outline ${cs.outlineWidth} ${cs.outlineColor} offset ${cs.outlineOffset}` : shadow ? `ring ${cs.boxShadow.slice(0, 60)}` : "NONE",
    ratio, inBar, inDialog: !!el.closest("dialog[open]"), top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height), clearance: inBar ? null : Math.round(barTop - r.bottom),
  };
};
const settleScroll = (page) => page.waitForFunction(() => new Promise((done) => { let last = scrollY; let still = 0; const tick = () => { if (scrollY === last) still++; else [still, last] = [0, scrollY]; if (still > 5) done(true); else requestAnimationFrame(tick); }; tick(); }));
async function open(browser, route, w, h) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  try { await page.goto(base + route, { waitUntil: "networkidle", timeout: 30000 }); } catch { await page.goto(base + route, { waitUntil: "load" }); await page.waitForTimeout(3000); }
  await page.evaluate(() => document.fonts.ready);
  return page;
}
const focused = (page) => page.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName.toLowerCase()} "${(a.getAttribute("aria-label") || a.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40)}"` : null; });

const browser = await chromium.launch();
const results = { walks: {}, confirm: {}, crop: {} };

// 1. Person page walks (and, in 4, the other routes)
async function walk(route, w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  try { await page.goto(base + route, { waitUntil: "networkidle", timeout: 30000 }); } catch { await page.goto(base + route, { waitUntil: "load" }); await page.waitForTimeout(3000); }
  await page.evaluate(() => document.fonts.ready);
  const stops = []; let left = false;
  for (let i = 0; i < 300; i++) {
    await page.keyboard.press("Tab"); await settleScroll(page);
    const s = await page.evaluate(STOP); if (s.left) { left = true; break; } stops.push(s);
  }
  const content = stops.filter((s) => !s.inBar);
  results.walks[`${route} @${w}`] = {
    stops: stops.length, leftDocument: left, noIndicator: stops.filter((s) => s.ring === "NONE").map((s) => s.name),
    minRing: Math.min(...stops.filter((s) => s.ratio != null).map((s) => s.ratio)),
    minClearance: Math.min(...content.map((s) => s.clearance)), hiddenUnderBar: content.filter((s) => s.clearance < 0).map((s) => s.name),
    under44: stops.filter((s) => s.w < 44 || s.h < 44).map((s) => `${s.name} ${s.w}x${s.h}`), list: stops,
  };
  console.log("walk", route, w, results.walks[`${route} @${w}`].stops, "left", left, "minRing", results.walks[`${route} @${w}`].minRing, "noRing", results.walks[`${route} @${w}`].noIndicator.length, "minClear", results.walks[`${route} @${w}`].minClearance);
  await ctx.close();
}
const PERSON = ["/portal/preview/admin/person", "/portal/preview/admin/person?state=none", "/portal/preview/admin/person?state=broken", "/portal/preview/admin/person?state=missing"];
const MORE = ["/events", "/portal/preview/directory", "/portal/preview/forum", "/portal/preview/admin/digest"];
for (const route of [...PERSON, ...MORE]) for (const [w, h] of [[390, 844], [1440, 900]]) await walk(route, w, h);

// 2. Remove confirm loop (picture state)
for (const [w, h] of [[390, 844], [1440, 900]]) {
  const page = await open(browser, "/portal/preview/admin/person", w, h);
  const r = {};
  await page.getByRole("button", { name: /^Remove picture/ }).focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(300);
  r.afterRemove = await focused(page);
  r.confirmText = await page.locator("text=Remove Jordan Clarke’s picture?").count();
  await page.keyboard.press("Enter"); await page.waitForTimeout(300);
  r.afterKeep = await focused(page);
  await page.keyboard.press("Enter"); await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Yes, remove" }).focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(500);
  r.afterYes = await focused(page);
  // Every status region, empty ones left out: the editor also keeps a (usually empty) picture-note region.
  r.status = await page.evaluate(() => [...document.querySelectorAll("[role=status]")].map((s) => s.textContent.trim()).filter(Boolean).join(" | ") || null);
  results.confirm[w] = r; console.log("confirm", w, r);
  await page.close();
}

// 3. Crop dialog
for (const [w, h] of [[390, 844], [1440, 900]]) {
  const page = await open(browser, "/portal/preview/account?state=crop", w, h);
  await page.waitForSelector("dialog[open]"); await page.waitForTimeout(400);
  const canvasHash = () => page.evaluate(() => { const c = document.querySelector("dialog[open] canvas"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let hsh = 0; for (let i = 0; i < d.length; i += 97) hsh = (hsh * 31 + d[i]) >>> 0; return hsh; });
  const r = { onOpen: await focused(page) };
  r.onOpenStop = await page.evaluate(STOP);
  const h0 = await canvasHash();
  // At zoom 1 the crop is the full short side, so only left/right can move on a 4:3 image.
  await page.keyboard.press("ArrowLeft"); await page.waitForTimeout(100); const h1 = await canvasHash();
  await page.keyboard.press("Shift+ArrowRight"); await page.waitForTimeout(100); const h2 = await canvasHash();
  r.arrowMoves = h1 !== h0; r.shiftArrowMoves = h2 !== h1;
  const stops = [];
  for (let i = 0; i < 8; i++) { await page.keyboard.press("Tab"); await page.waitForTimeout(100); stops.push(await page.evaluate(STOP)); }
  r.tabStops = stops.map((s) => s.left ? "LEFT DOCUMENT" : `${s.name} ring=${s.ring} ratio=${s.ratio} inDialog=${s.inDialog} ${s.w}x${s.h}`);
  r.allInDialog = stops.every((s) => s.left || s.inDialog);
  // Zoom by keyboard
  await page.locator("dialog[open] input[type=range]").focus();
  const z0 = await page.locator("dialog[open] input[type=range]").getAttribute("aria-valuetext");
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(100);
  const z1 = await page.locator("dialog[open] input[type=range]").getAttribute("aria-valuetext");
  r.zoom = `${z0} -> ${z1}`;
  // Up and Down now move the photo too (crop smaller than the short side)
  await page.locator("dialog[open] [role=group]").focus(); const h3 = await canvasHash();
  await page.keyboard.press("ArrowUp"); await page.waitForTimeout(100); r.arrowUpMovesAfterZoom = (await canvasHash()) !== h3;
  await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  r.afterEscape = { open: await page.locator("dialog[open]").count(), focus: await focused(page) };
  results.crop[w] = r; console.log("crop", w, JSON.stringify(r, null, 0));
  await page.close();
}
await browser.close();
fs.writeFileSync(out, JSON.stringify(results, null, 1));
