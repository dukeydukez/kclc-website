// Maker capture + measure script for the KCLC portal Phase 2 review.
// Copied from the Phase 1 pack's portal-launch-tools/capture.mjs. MEASURE adds `strands`
// (canon r1): lines ending on "·" or a bare count, and dates split across lines.
// Usage: node capture.mjs <baseUrl> <outDir> <emailDir>
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
const require = createRequire("/Users/dwayneholness/Corex-AI-System/10_Active_Clients/kclc/kclc-website/package.json");
const { chromium } = require("@playwright/test");

const [base, outDir, emailArg] = process.argv.slice(2);
const emailDir = path.resolve(emailArg);
fs.mkdirSync(outDir, { recursive: true });

const ROUTES = [
  "/portal/preview/forum",
  "/portal/preview/forum?category=general", "/portal/preview/forum?category=prayer-and-needs", "/portal/preview/forum?category=ideas",
  "/portal/preview/forum?category=upcoming", "/portal/preview/forum?category=help-and-questions",
  "/portal/preview/forum?state=empty", "/portal/preview/forum?as=admin",
  "/portal/preview/forum/new?category=prayer-and-needs", "/portal/preview/forum/new?category=prayer-and-needs&state=error",
  "/portal/preview/forum/new?category=prayer-and-needs&as=admin",
  "/portal/preview/forum/thread", "/portal/preview/forum/thread?state=locked", "/portal/preview/forum/thread?state=removed",
  "/portal/preview/forum/thread?state=attachments", "/portal/preview/forum/thread?state=limit",
  // admin moderation states (staff is the default nav; ?as=admin shows the Admin tab and moderation tools)
  "/portal/preview/forum/thread?as=admin", "/portal/preview/forum/thread?state=locked&as=admin",
  "/portal/preview/plans", "/portal/preview/plans?as=lead", "/portal/preview/plans?form=none",
  "/portal/preview/admin/offboard", "/portal/preview/admin/offboard?state=done", "/portal/preview/admin/offboard?state=clear",
  "/portal/preview/admin/offboard?state=retry", "/portal/preview/admin/offboard?state=unknown",
  // fix-wave previews
  "/portal/preview/admin/ministries", "/portal/preview/account", "/portal/preview/account?digest=off",
  "/portal/preview/calendar/new?as=leadership",
  // merged shell regression: Phase 1 screens now carry the Phase 2 nav
  "/portal/preview", "/portal/preview/ministries",
  // wave 2: theme line pinned to March 2027 (Murray r2)
  "/portal/preview/forum?date=2027-03-15", "/portal/preview/plans?date=2027-03-15",
];

function slug(route) {
  let s = route.replace(/^\/portal\//, "");
  s = s.replace(/\?/, "-").replace(/=/g, "-").replace(/[\/&]/g, "-");
  s = s.replace(/-+/g, "-");
  return s.replace(/-$/, "");
}

const MEASURE = () => {
  const vw = window.innerWidth;
  const inPortal = (el) => el.closest("nextjs-portal");
  const visible = (el) => {
    if (inPortal(el)) return false;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && !el.closest(".sr-only");
  };
  // clipped text (same test as e2e/overflow.spec.ts)
  const clipped = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode; const text = (node.textContent ?? "").trim(); const el = node.parentElement;
    // Same exemption as e2e/overflow.spec.ts: aria-hidden separators marked data-clip-ok are cut off on purpose.
    if (!text || !el || el.closest(".sr-only, [aria-hidden='true'][data-clip-ok]") || inPortal(el)) continue;
    const range = document.createRange(); range.selectNodeContents(node);
    for (const r of range.getClientRects()) {
      if (r.width === 0 || r.height === 0) continue;
      if (r.left < -1 || r.right > vw + 1) { clipped.push(text.slice(0, 60) + " [viewport]"); break; }
      for (let a = el; a && a !== document.body; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
        const b = a.getBoundingClientRect();
        if (r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 1 || r.bottom > b.bottom + 1) { clipped.push(text.slice(0, 60) + ` [clipped by ${a.tagName.toLowerCase()}]`); break; }
      }
    }
  }
  // stranded words: last rendered line holds one word, text spans 2+ lines, 3+ words
  const lines = (el) => {
    const words = []; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const n = w.currentNode; const t = n.textContent; const re = /\S+/g; let m;
      if (n.parentElement.closest(".sr-only") || getComputedStyle(n.parentElement).display === "none") continue;
      while ((m = re.exec(t))) { const rg = document.createRange(); rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length); const rc = rg.getClientRects()[0]; if (rc && rc.width) words.push({ top: Math.round(rc.top), w: m[0] }); }
    }
    const groups = []; for (const x of words) { const g = groups.find((g) => Math.abs(g.top - x.top) <= 4); g ? g.words.push(x.w) : groups.push({ top: x.top, words: [x.w] }); }
    groups.sort((a, b) => a.top - b.top); return { groups, total: words.length };
  };
  const widows = []; const widowsPara = [];
  const hb = document.querySelectorAll("h1,h2,h3,h4,button,a[class*='rounded'],a[class*='inline-flex'],[role=button]");
  for (const el of hb) { if (!visible(el)) continue; const { groups, total } = lines(el); if (total >= 3 && groups.length >= 2 && groups[groups.length - 1].words.length === 1) widows.push(`${el.tagName.toLowerCase()}: "${el.textContent.trim().slice(0, 50)}" last="${groups[groups.length - 1].words[0]}"`); }
  for (const el of document.querySelectorAll("p,li,dd")) { if (!visible(el)) continue; if (el.querySelector("p,li,div")) continue; const { groups, total } = lines(el); if (total >= 4 && groups.length >= 2 && groups[groups.length - 1].words.length === 1) widowsPara.push(`${el.tagName.toLowerCase()}: "${el.textContent.trim().slice(0, 50)}" last="${groups[groups.length - 1].words[0]}"`); }
  // line-break strands (canon r1 process note): a line ending on "·" or on a bare
  // count (1 to 3 digits) with more text below, or a date split across lines
  // (month | day, or "day," | year). Checked on every leaf text block.
  const MONTH = /^(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?$/;
  const strands = [];
  const inlineOnly = (el) => [...el.querySelectorAll("*")].every((c) => /^inline/.test(getComputedStyle(c).display) || getComputedStyle(c).display === "contents");
  for (const el of document.body.querySelectorAll("*")) {
    if (["SCRIPT", "STYLE", "NOSCRIPT", "svg"].includes(el.tagName) || !visible(el)) continue;
    if (/^inline/.test(getComputedStyle(el).display) || !inlineOnly(el)) continue;
    const { groups } = lines(el); if (groups.length < 2) continue;
    for (let i = 0; i < groups.length - 1; i++) {
      const end = groups[i].words[groups[i].words.length - 1]; const next = groups[i + 1].words[0];
      const why = end === "·" ? "line ends on ·" : /^\d{1,3}$/.test(end) ? "bare number at line end" : MONTH.test(end) && /^\d{1,2}\b/.test(next) ? "date split (month | day)" : /^\d{1,2},$/.test(end) && /^\d{4}/.test(next) ? "date split (day | year)" : null;
      if (why) strands.push(`${el.tagName.toLowerCase()}: "...${groups[i].words.slice(-3).join(" ")} / ${groups[i + 1].words.slice(0, 2).join(" ")}..." (${why})`);
    }
  }
  // tap targets
  const taps = []; const inline = [];
  for (const el of document.querySelectorAll("a,button,input:not([type=hidden]),select,textarea,summary,[role=button]")) {
    if (!visible(el) && !(el.tagName === "INPUT")) continue; if (inPortal(el)) continue;
    let r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0) continue;
    const label = el.tagName === "INPUT" && /checkbox|radio/.test(el.type) ? (el.closest("label") ?? (el.id && document.querySelector(`label[for="${el.id}"]`))) : null;
    const lr = label ? label.getBoundingClientRect() : null;
    const name = (el.getAttribute("aria-label") || el.textContent || el.name || "").trim().slice(0, 28);
    const entry = `${Math.round(r.width * 10) / 10}x${Math.round(r.height * 10) / 10} ${el.tagName.toLowerCase()} "${name}"` + (lr ? ` (label ${Math.round(lr.width)}x${Math.round(lr.height)})` : "");
    const effW = lr ? Math.max(r.width, lr.width) : r.width; const effH = lr ? Math.max(r.height, lr.height) : r.height;
    if (effW >= 44 && effH >= 44) continue;
    const isInline = el.tagName === "A" && getComputedStyle(el).display === "inline" && el.parentElement && (el.parentElement.textContent.trim().length > el.textContent.trim().length + 3);
    (isInline ? inline : taps).push({ area: effW * effH, entry });
  }
  // contrast
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
  const over = (top, bot) => { const a = top.a + bot.a * (1 - top.a); if (a === 0) return { r: 0, g: 0, b: 0, a: 0 }; return { r: (top.r * top.a + bot.r * bot.a * (1 - top.a)) / a, g: (top.g * top.a + bot.g * bot.a * (1 - top.a)) / a, b: (top.b * top.a + bot.b * bot.a * (1 - top.a)) / a, a }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (el) => { const stack = []; for (let a = el; a; a = a.parentElement) { const c = parse(getComputedStyle(a).backgroundColor); if (c && c.a > 0) stack.push(c); if (c && c.a === 1) break; } let acc = { r: 255, g: 255, b: 255, a: 1 }; for (let i = stack.length - 1; i >= 0; i--) acc = over(stack[i], acc); return acc; };
  let worst = null;
  const w2 = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w2.nextNode()) {
    const n = w2.currentNode; const el = n.parentElement; if (!n.textContent.trim() || !el || !visible(el) || ["SCRIPT", "STYLE", "NOSCRIPT"].includes(el.tagName)) continue;
    let op = 1; for (let a = el; a; a = a.parentElement) op *= +getComputedStyle(a).opacity;
    const cs = getComputedStyle(el); let fg = parse(cs.color); if (!fg) continue; fg = { ...fg, a: fg.a * op };
    const bg = bgOf(el); const eff = over(fg, bg); const L1 = lum(eff), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize); const bold = +cs.fontWeight >= 700; const large = size >= 24 || (size >= 18.66 && bold); const need = large ? 3 : 4.5;
    const margin = ratio / need;
    if (!worst || margin < worst.margin) worst = { ratio: Math.round(ratio * 100) / 100, need, margin, text: n.textContent.trim().slice(0, 40), fg: cs.color, size };
  }
  return { sw: document.documentElement.scrollWidth, iw: vw, clipped, widows, widowsPara, strands, taps: taps.sort((a, b) => a.area - b.area).map((t) => t.entry), inline: inline.map((t) => t.entry), worst, h1: document.querySelectorAll("h1").length, main: document.querySelectorAll("main,[role=main]").length };
};

const browser = await chromium.launch();
const results = {}; const failures = []; let shots = 0;
async function shot(page, name, fullPage) { await page.screenshot({ path: path.join(outDir, name), fullPage }); shots++; }
for (const [w, h] of [[390, 844], [1440, 900]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  for (const route of ROUTES) {
    const s = slug(route);
    try {
      // Signed-out harness: the shell's real-route links redirect to sign-in and Next keeps
      // re-prefetching them, so networkidle can fail to settle. Fall back to the load event.
      let resp; let settled = "networkidle";
      try { resp = await page.goto(base + route, { waitUntil: "networkidle", timeout: 30000 }); }
      catch { settled = "load+3s"; resp = await page.goto(base + route, { waitUntil: "load", timeout: 60000 }); await page.waitForTimeout(3000); }
      await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(900);
      const m = await page.evaluate(MEASURE);
      m.status = resp?.status(); m.finalUrl = page.url().replace(base, ""); m.settled = settled;
      (results[route] ??= {})[w] = m;
      await shot(page, `${s}-${w}.png`, true);
      await shot(page, `${s}-${w}-fold.png`, false);
      if (m.status >= 400) failures.push(`${route} @${w}: HTTP ${m.status}`);
    } catch (e) { failures.push(`${route} @${w}: ${String(e).slice(0, 120)}`); }
  }
  // New thread with "Formatting help" open (canon r2 R2), at both widths, in the strands measure.
  try {
    await page.goto(base + "/portal/preview/forum/new?category=prayer-and-needs", { waitUntil: "networkidle" }); await page.waitForTimeout(700);
    await page.getByText("Formatting help").click(); await page.waitForTimeout(400);
    const m = await page.evaluate(MEASURE);
    m.helpOpen = await page.evaluate(() => !!document.querySelector("details[open]"));
    (results["state:formatting-help-open"] ??= {})[w] = m;
    // Fold first, where the click left the open help in view; then the full page from the top,
    // so the sticky header isn't drawn halfway down.
    await shot(page, `state-formatting-help-open-${w}-fold.png`, false);
    await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(300);
    await shot(page, `state-formatting-help-open-${w}.png`, true);
  } catch (e) { failures.push(`state formatting-help-open @${w}: ${String(e).slice(0, 120)}`); }
  if (w === 390) {
    // Mobile More sheet: open from the tab bar on the forum list.
    try {
      await page.goto(base + "/portal/preview/forum", { waitUntil: "networkidle" }); await page.waitForTimeout(700);
      await page.getByRole("button", { name: "More" }).click(); await page.waitForTimeout(500);
      const m = await page.evaluate(MEASURE);
      m.sheet = await page.evaluate(() => { const r = document.querySelector('[aria-label="More sections"]'); const a = document.activeElement; return { open: !!r, items: r ? [...r.querySelectorAll("a")].map((x) => { const b = x.getBoundingClientRect(); return `${x.textContent.trim()} ${Math.round(b.width)}x${Math.round(b.height)}`; }) : [], focused: a?.textContent?.trim() ?? null, ring: a ? (() => { const c = getComputedStyle(a); return `${c.outlineColor} ${c.outlineWidth} ${c.outlineStyle} offset ${c.outlineOffset}`; })() : null }; });
      results["state:more-sheet"] = { 390: m };
      await shot(page, "state-more-sheet-390-fold.png", false);
      await page.keyboard.press("Escape"); await page.waitForTimeout(300);
      results["state:more-sheet"].afterEscape = await page.evaluate(() => ({ open: !!document.querySelector('[aria-label="More sections"]'), focused: document.activeElement?.textContent?.trim() }));
    } catch (e) { failures.push(`state more-sheet: ${String(e).slice(0, 120)}`); }
  }
  await ctx.close();
}
// Digest email, rendered by render-digest.run.ts, at 600 and 390.
for (const file of ["digest-staff.html", "digest-leadership.html"]) {
  const s = file.replace(/\.html$/, "");
  for (const [w, h] of [[600, 900], [390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    try {
      await page.goto("file://" + path.join(emailDir, file), { waitUntil: "load" }); await page.waitForTimeout(300);
      const m = await page.evaluate(MEASURE);
      (results[`email:${file}`] ??= {})[w] = m;
      await shot(page, `${s}-${w}.png`, true);
      await shot(page, `${s}-${w}-fold.png`, false);
    } catch (e) { failures.push(`${file} @${w}: ${String(e).slice(0, 120)}`); }
    await ctx.close();
  }
}
await browser.close();
fs.writeFileSync(path.join(path.dirname(outDir.replace(/\/$/, "")), "phase-2-measure.json"), JSON.stringify({ results, failures, shots }, null, 1));
console.log(JSON.stringify({ shots, failures }, null, 1));
