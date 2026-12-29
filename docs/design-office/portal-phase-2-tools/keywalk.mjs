// Full keyboard walks at 390 (screen-motion r1 item 1): Tab from load until focus
// leaves the document. Per stop: name, focus indicator (outline or ring shadow),
// its contrast against the background behind the control, and clearance above
// the fixed tab bar. A walk that never leaves the document (300 stops) is a trap.
// Usage: node keywalk.mjs <baseUrl> <outJson>
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire("/Users/dwayneholness/Corex-AI-System/10_Active_Clients/kclc/kclc-website/package.json");
const { chromium } = require("@playwright/test");
const [base, out] = process.argv.slice(2);

const ROUTES = [
  "/portal/preview/forum", "/portal/preview/forum/thread?as=admin", "/portal/preview/forum/new?category=prayer-and-needs",
  "/portal/preview/plans?as=lead",
  "/portal/preview/admin/offboard", "/portal/preview/admin/offboard?state=done", "/portal/preview/admin/offboard?state=retry",
  "/portal/preview/admin/offboard?state=unknown", "/portal/preview/admin/offboard?state=clear",
  "/portal/preview/admin/ministries", "/portal/preview/account",
];
// Wave 2 (screen-motion r2 item 3): the same walk at 1440, where the sidebar replaces the tab bar.
const WIDE = ["/portal/preview/forum", "/portal/preview/forum/thread?as=admin", "/portal/preview/admin/ministries"];
const WALKS = [...ROUTES.map((r) => [r, 390, 844]), ...WIDE.map((r) => [r, 1440, 900])];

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
  // An offset outline sits on the background around the control; an inset or zero-offset ring on the parent's background too.
  // A fixed control (the skip link) sits over whatever is under it, not over its DOM parent.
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
    ratio, inBar, top: Math.round(r.top), bottom: Math.round(r.bottom), clearance: inBar ? null : Math.round(barTop - r.bottom),
  };
};

const browser = await chromium.launch();
const results = {};
for (const [route, w, h] of WALKS) {
  const key = w === 390 ? route : `${route} @${w}`;
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  try { await page.goto(base + route, { waitUntil: "networkidle", timeout: 30000 }); } catch { await page.goto(base + route, { waitUntil: "load" }); await page.waitForTimeout(3000); }
  await page.evaluate(() => document.fonts.ready);
  const stops = []; let left = false; const seen = new Map();
  for (let i = 0; i < 300; i++) {
    await page.keyboard.press("Tab");
    // Let any smooth focus scroll settle (same wait as e2e/overflow.spec.ts).
    await page.waitForFunction(() => new Promise((done) => { let last = scrollY; let still = 0; const tick = () => { if (scrollY === last) still++; else [still, last] = [0, scrollY]; if (still > 5) done(true); else requestAnimationFrame(tick); }; tick(); }));
    const s = await page.evaluate(STOP);
    if (s.left) { left = true; break; }
    stops.push(s);
  }
  const content = stops.filter((s) => !s.inBar);
  results[key] = {
    stops: stops.length, leftDocument: left, trap: !left,
    noIndicator: stops.filter((s) => s.ring === "NONE").map((s) => s.name),
    minRing: Math.min(...stops.filter((s) => s.ratio != null).map((s) => s.ratio)),
    hiddenUnderBar: content.filter((s) => s.clearance < 0).map((s) => `${s.name} ${s.clearance}px`),
    minClearance: Math.min(...content.map((s) => s.clearance)),
    list: stops,
  };
  console.log(key, results[key].stops, "left:", left, "minRing:", results[key].minRing, "minClear:", results[key].minClearance, "noRing:", results[key].noIndicator.length, "hidden:", results[key].hiddenUnderBar.length);
  await page.close();
}
await browser.close();
fs.writeFileSync(out, JSON.stringify(results, null, 1));
