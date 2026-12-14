// Maker capture + measure script for the KCLC portal profile pictures round.
// MEASURE is copied from portal-phase-2-tools/capture.mjs (overflow, clipped text, widows,
// strands, tap targets, worst contrast) with two additions: strands also flag a wrapped line
// that starts on "·" and a clock time split from AM/PM; and AVATARS, each initials circle's
// text against its own fill and its fill against the surface around it. The digest preview's
// email iframe is measured with the same function (m.iframe).
// Design Office round 1 fix wave: widows also cover table cells (td, th); strands also flag a
// line that ends on an en dash ("7:00 PM – / 9:30 PM"); the digest's ?state=test-unfinished;
// People row and card heights (PEOPLE); /events structure and hero (EVENTS); and reduced-motion
// captures of the /events hero and the crop dialog, with the hero's transform sampled early.
// Usage: node capture.mjs <baseUrl> <outDir> <harness|real>
//   harness: every preview route, the crop dialog, People at 1280 and 1300, /events (filled by the harness stub)
//   real:    /events on the real production build (no Supabase env, so the empty state)
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
const require = createRequire("/Users/dwayneholness/Corex-AI-System/10_Active_Clients/kclc/kclc-website/package.json");
const { chromium } = require("@playwright/test");

const [base, outDir, set] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });

const HARNESS_ROUTES = [
  "/portal/preview/account?avatar=none", "/portal/preview/account",
  "/portal/preview/admin/person", "/portal/preview/admin/person?state=none",
  "/portal/preview/admin/person?state=broken", "/portal/preview/admin/person?state=missing",
  "/portal/preview/admin/person?state=self", "/portal/preview/admin/person?state=pending",
  "/portal/preview/directory",
  "/portal/preview/forum", "/portal/preview/forum/thread", "/portal/preview/forum/thread?as=admin",
  "/portal/preview/admin/people",
  "/portal/preview/admin/digest", "/portal/preview/admin/digest?state=test",
  "/portal/preview/admin/digest?state=unfinished", "/portal/preview/admin/digest?state=test-unfinished",
  "/portal/preview/admin/digest?as=staff",
  "/events",
];
const ROUTES = set === "real" ? ["/events"] : HARNESS_ROUTES;

function slug(route) {
  if (route === "/events") return set === "real" ? "events-empty" : "events-filled";
  let s = route.replace(/^\/portal\//, "");
  s = s.replace(/\?/, "-").replace(/=/g, "-").replace(/[\/&]/g, "-");
  s = s.replace(/-+/g, "-");
  return s.replace(/-$/, "");
}

// People: each row (table, from xl) or card (list, below xl), tallest first, and the 1280-1440 name line.
const PEOPLE = () => {
  const shown = (el) => getComputedStyle(el).display !== "none" && el.getBoundingClientRect().height > 0;
  const table = document.querySelector("table"); const list = document.querySelector("ul[aria-label='People']");
  const rows = table && shown(table) ? [...table.querySelectorAll("tbody tr")] : [...(list?.children ?? [])];
  const cardGaps = list && shown(list) ? [...list.children].slice(1).map((li) => Math.round(li.getBoundingClientRect().top - li.previousElementSibling.getBoundingClientRect().bottom)) : [];
  return {
    layout: table && shown(table) ? "table" : "cards",
    heights: rows.map((r) => `${(r.querySelector("a[href*='/admin/people/']")?.textContent ?? "?").trim()} ${Math.round(r.getBoundingClientRect().height)}`),
    tallest: Math.max(...rows.map((r) => Math.round(r.getBoundingClientRect().height))),
    cardGaps: [...new Set(cardGaps)],
  };
};
// /events: what the list holds, and the hero image's loading hints and focal point.
const EVENTS = () => {
  const every = document.querySelector("section[aria-labelledby='every-week']");
  const months = [...document.querySelectorAll("section[aria-labelledby^='month-']")];
  const img = document.querySelector("section img");
  return {
    everyWeek: every ? [...every.querySelectorAll("li")].map((li) => `${li.querySelector("p").textContent} · ${li.querySelector("h3").textContent}`) : [],
    months: months.map((m) => `${m.querySelector("h2").textContent}: ${m.querySelectorAll("li").length}`),
    dateLines: months.flatMap((m) => [...m.querySelectorAll("time")].map((t) => t.textContent)),
    emptyLines: [...document.querySelectorAll("main p, section p")].map((p) => p.textContent.trim()).filter((t) => /calendar right now/.test(t)),
    hero: img ? { objectPosition: getComputedStyle(img).objectPosition, fetchpriority: img.getAttribute("fetchpriority"), loading: img.getAttribute("loading"), sizes: img.getAttribute("sizes") } : null,
  };
};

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
  const clipped = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode; const text = (node.textContent ?? "").trim(); const el = node.parentElement;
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
  for (const el of document.querySelectorAll("p,li,dd,td,th")) { if (!visible(el)) continue; if (el.querySelector("p,li,div")) continue; const { groups, total } = lines(el); if (total >= 4 && groups.length >= 2 && groups[groups.length - 1].words.length === 1) widowsPara.push(`${el.tagName.toLowerCase()}: "${el.textContent.trim().slice(0, 50)}" last="${groups[groups.length - 1].words[0]}"`); }
  const MONTH = /^(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?$/;
  const strands = [];
  const inlineOnly = (el) => [...el.querySelectorAll("*")].every((c) => /^inline/.test(getComputedStyle(c).display) || getComputedStyle(c).display === "contents");
  for (const el of document.body.querySelectorAll("*")) {
    if (["SCRIPT", "STYLE", "NOSCRIPT", "svg"].includes(el.tagName) || !visible(el)) continue;
    if (/^inline/.test(getComputedStyle(el).display) || !inlineOnly(el)) continue;
    const { groups } = lines(el); if (groups.length < 2) continue;
    for (let i = 0; i < groups.length - 1; i++) {
      const end = groups[i].words[groups[i].words.length - 1]; const next = groups[i + 1].words[0];
      const why = end === "·" ? "line ends on ·" : end === "–" ? "line ends on –" : /^\d{1,3}$/.test(end) ? "bare number at line end" : MONTH.test(end) && /^\d{1,2}\b/.test(next) ? "date split (month | day)" : /^\d{1,2},$/.test(end) && /^\d{4}/.test(next) ? "date split (day | year)" : null;
      // Added this round (canon r2 "meta dots"): a wrapped line that starts on "·", and a clock time split from AM/PM.
      const why2 = why ?? (next === "·" ? "line starts on ·" : /^\d{1,2}:\d{2}$/.test(end) && /^(AM|PM)\b/.test(next) ? "time split (h:mm | AM/PM)" : null);
      if (why2) strands.push(`${el.tagName.toLowerCase()}: "...${groups[i].words.slice(-3).join(" ")} / ${groups[i + 1].words.slice(0, 2).join(" ")}..." (${why2})`);
    }
  }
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
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
  const over = (top, bot) => { const a = top.a + bot.a * (1 - top.a); if (a === 0) return { r: 0, g: 0, b: 0, a: 0 }; return { r: (top.r * top.a + bot.r * bot.a * (1 - top.a)) / a, g: (top.g * top.a + bot.g * bot.a * (1 - top.a)) / a, b: (top.b * top.a + bot.b * bot.a * (1 - top.a)) / a, a }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (el) => { const stack = []; for (let a = el; a; a = a.parentElement) { const c = parse(getComputedStyle(a).backgroundColor); if (c && c.a > 0) stack.push(c); if (c && c.a === 1) break; } let acc = { r: 255, g: 255, b: 255, a: 1 }; for (let i = stack.length - 1; i >= 0; i--) acc = over(stack[i], acc); return acc; };
  const ratioOf = (x, y) => { const L1 = lum(x), L2 = lum(y); return Math.round(((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)) * 100) / 100; };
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
  // AVATARS: initials circles (span.rounded-full holding 1-2 letters or "?"), pictures and
  // former-member circles. text = initials on the fill; edge = fill against the surface behind
  // the circle (non-text, 3:1 is the WCAG 1.4.11 bar if the circle is meant to read as a shape).
  const avatars = [];
  for (const el of document.querySelectorAll("span.rounded-full, img.rounded-full, div.rounded-full")) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect(); if (r.width < 20 || Math.abs(r.width - r.height) > 1) continue;
    const t = el.textContent.trim();
    const kind = el.tagName === "IMG" ? "picture" : el.querySelector("img") ? "picture" : /^[\p{L}\p{N}?]{1,2}$/u.test(t) ? "initials" : t === "" ? "blank" : null;
    if (!kind) continue;
    const fill = parse(getComputedStyle(el).backgroundColor);
    const around = bgOf(el.parentElement);
    const entry = { kind, px: Math.round(r.width), text: t || null, ariaHidden: el.getAttribute("aria-hidden"), role: el.getAttribute("role"), label: el.getAttribute("aria-label") || el.getAttribute("alt") || null };
    if (kind === "initials" && fill && fill.a > 0) {
      const cs = getComputedStyle(el); const fg = parse(cs.color);
      const solid = over(fill, around);
      entry.pair = `${cs.color} on ${getComputedStyle(el).backgroundColor}`; entry.fontPx = parseFloat(cs.fontSize);
      entry.text_ratio = ratioOf(fg, solid); entry.edge_ratio = ratioOf(solid, around);
    }
    if (kind === "blank" && fill && fill.a > 0) entry.edge_ratio = ratioOf(over(fill, around), around);
    avatars.push(entry);
  }
  return { sw: document.documentElement.scrollWidth, iw: vw, clipped, widows, widowsPara, strands, taps: taps.sort((a, b) => a.area - b.area).map((t) => t.entry), inline: inline.map((t) => t.entry), worst, avatars, h1: document.querySelectorAll("h1").length, main: document.querySelectorAll("main,[role=main]").length };
};

// SHAPES: every rendered Avatar (initials circle, picture, former-member circle) must be a real,
// square box. MEASURE skips anything under 20px or non-square, which is how a 0px former-member
// circle and squashed People avatars got through round 1; this one fails on them instead.
// checkVisibility() drops copies inside display:none (the other breakpoint's list); size is not
// part of it, so a 0-wide span still counts.
const SHAPES = () => {
  // The editor's picture is an img filling a rounded-full frame, so the frame is what's measured.
  const sel = "img.rounded-full.object-cover, span.rounded-full.select-none, span.rounded-full.bg-silver[aria-hidden], .rounded-full:has(> img.object-cover)";
  return [...document.querySelectorAll(sel)].filter((el) => el.checkVisibility({ visibilityProperty: true })).map((el) => {
    const r = el.getBoundingClientRect();
    return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, text: el.textContent.trim() || el.getAttribute("alt") || null };
  });
};
// Routes that must show avatars, and the fewest SHAPES has to find there. A selector that stops
// matching would otherwise pass every shape check on nothing. Routes not listed show none.
const AVATAR_MIN = {
  "/portal/preview/account?avatar=none": 1, "/portal/preview/account": 1,
  "/portal/preview/admin/person": 1, "/portal/preview/admin/person?state=none": 1,
  "/portal/preview/admin/person?state=broken": 1, "/portal/preview/admin/person?state=self": 1,
  "/portal/preview/admin/person?state=pending": 1,
  "/portal/preview/directory": 8, "/portal/preview/forum": 5,
  "/portal/preview/forum/thread": 4, "/portal/preview/forum/thread?as=admin": 4, "/portal/preview/admin/people": 8,
};
// FORUM: every thread row's title starts at the same x, whatever the author's avatar is.
const FORUM = () => [...document.querySelectorAll("li h3 a")].map((a) => ({ x: Math.round(a.getBoundingClientRect().left), title: a.textContent.trim().slice(0, 40) }));

async function settle(page, url) {
  let resp; let settled = "networkidle";
  try { resp = await page.goto(url, { waitUntil: "networkidle", timeout: 30000 }); }
  catch { settled = "load+3s"; resp = await page.goto(url, { waitUntil: "load", timeout: 60000 }); await page.waitForTimeout(3000); }
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(900);
  return { resp, settled };
}

const browser = await chromium.launch();
const results = {}; const failures = []; let shots = 0;
async function shot(page, name, fullPage) { await page.screenshot({ path: path.join(outDir, name), fullPage }); shots++; }
async function run(route, w, h, names) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  try {
    const { resp, settled } = await settle(page, base + route);
    const m = await page.evaluate(MEASURE);
    m.status = resp?.status(); m.finalUrl = page.url().replace(base, ""); m.settled = settled;
    // The digest preview shows the email in a sandboxed iframe; measure the email inside it too.
    const frame = page.frames().find((f) => f !== page.mainFrame());
    if (frame) { try { m.iframe = await frame.evaluate(MEASURE); } catch (e) { m.iframe = { error: String(e).slice(0, 120) }; } }
    if (route.includes("/admin/people")) m.people = await page.evaluate(PEOPLE);
    if (route === "/events") m.events = await page.evaluate(EVENTS);
    m.shapes = await page.evaluate(SHAPES);
    if (m.shapes.length < (AVATAR_MIN[route] ?? 0)) failures.push(`${route} @${w}: ${m.shapes.length} avatars, expected at least ${AVATAR_MIN[route]}`);
    for (const a of m.shapes) if (a.w < 1 || a.h < 1 || Math.abs(a.w - a.h) > 1) failures.push(`${route} @${w}: avatar ${a.w}x${a.h} (${a.text ?? "blank"})`);
    if (route.endsWith("/forum")) {
      m.forum = await page.evaluate(FORUM);
      const xs = [...new Set(m.forum.map((t) => t.x))];
      if (m.forum.length === 0) failures.push(`${route} @${w}: no thread titles found`);
      if (xs.length > 1) failures.push(`${route} @${w}: thread titles start at ${xs.join(", ")}`);
    }
    (results[route] ??= {})[w] = m;
    for (const [name, full] of names) await shot(page, name, full);
    if (m.status >= 400) failures.push(`${route} @${w}: HTTP ${m.status}`);
  } catch (e) { failures.push(`${route} @${w}: ${String(e).slice(0, 120)}`); }
  await ctx.close();
}
for (const [w, h] of [[390, 844], [1440, 900]]) {
  for (const route of ROUTES) {
    const s = slug(route);
    await run(route, w, h, [[`${s}-${w}.png`, true], [`${s}-${w}-fold.png`, false]]);
  }
}
if (set !== "real") {
  // The squeeze a reviewer flagged: People at the two widths either side of the table's room.
  for (const w of [1280, 1300]) await run("/portal/preview/admin/people", w, 900, [[`admin-people-${w}.png`, true], [`admin-people-${w}-fold.png`, false]]);
  // Crop dialog open (?state=crop opens it on the non-photographic stand-in), both widths.
  for (const [w, h] of [[390, 844], [1440, 900]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    try {
      await settle(page, base + "/portal/preview/account?state=crop");
      await page.waitForSelector("dialog[open]", { timeout: 10000 }); await page.waitForTimeout(500);
      const m = await page.evaluate(MEASURE);
      m.dialog = await page.evaluate(() => { const d = document.querySelector("dialog[open]"); const b = d.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), top: Math.round(b.top), scrollH: d.scrollHeight, clientH: d.clientHeight, focused: document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName }; });
      (results["state:crop-open"] ??= {})[w] = m;
      await shot(page, `state-crop-open-${w}-fold.png`, false);
      await shot(page, `state-crop-open-${w}.png`, true);
    } catch (e) { failures.push(`state crop-open @${w}: ${String(e).slice(0, 120)}`); }
    await ctx.close();
  }
}
// Reduced motion (WCAG 2.3.3 on a render): the /events hero and the crop dialog. The hero's
// transform is sampled 150ms after load in both modes; under reduce it should already be at rest.
for (const [w, h] of [[390, 844], [1440, 900]]) {
  for (const motion of ["no-preference", "reduce"]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: motion });
    const page = await ctx.newPage();
    try {
      await page.goto(base + "/events", { waitUntil: "load" }); await page.waitForTimeout(150);
      const early = await page.evaluate(() => getComputedStyle(document.querySelector("section img").parentElement).transform);
      await settle(page, base + "/events");
      (results["motion:/events"] ??= {})[`${w} ${motion}`] = { heroTransformAt150ms: early };
      if (motion === "reduce") await shot(page, `${set === "real" ? "events-empty" : "events-filled"}-reduced-motion-${w}-fold.png`, false);
    } catch (e) { failures.push(`events reduced @${w} ${motion}: ${String(e).slice(0, 120)}`); }
    await ctx.close();
  }
  if (set === "real") continue;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  try {
    await settle(page, base + "/portal/preview/account?state=crop");
    await page.waitForSelector("dialog[open]", { timeout: 10000 }); await page.waitForTimeout(300);
    (results["motion:crop"] ??= {})[w] = await page.evaluate(() => { const d = document.querySelector("dialog[open]"); const bd = getComputedStyle(d, "::backdrop"); return { backdropFilter: bd.backdropFilter, transitionDuration: getComputedStyle(d).transitionDuration }; });
    await shot(page, `state-crop-open-reduced-motion-${w}-fold.png`, false);
  } catch (e) { failures.push(`crop reduced @${w}: ${String(e).slice(0, 120)}`); }
  await ctx.close();
}
await browser.close();
const outJson = path.join(path.dirname(outDir.replace(/\/$/, "")), `pictures-measure-${set}.json`);
fs.writeFileSync(outJson, JSON.stringify({ results, failures, shots }, null, 1));
console.log(JSON.stringify({ shots, failures, outJson }, null, 1));
