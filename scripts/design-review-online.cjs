/* eslint-disable @typescript-eslint/no-require-imports */
// Evidence pack for the "Online now" design review: Home (3 online, 8 online, nobody), Directory with
// green dots, and the Account switch at 375/768/1440; close-up crops of the dotted avatar at each
// size; measured contrast of the dot and the switch states; the stranded-word and overflow check;
// and a keyboard tab-through of the Home faces and the switch. Sibling of design-review-changes.cjs;
// the checker is lifted from design-review-whats-new.cjs so every pack applies the same rules.
//   BASE=http://localhost:3127 node scripts/design-review-online.cjs
const { chromium } = require("playwright-core");
const fs = require("node:fs");
const path = require("node:path");
const siblingSrc = fs.readFileSync(path.join(__dirname, "design-review-whats-new.cjs"), "utf8");
const START_MARK = "function checkInPage";
const END_MARK = "async function tabToDotted";
const startAt = siblingSrc.indexOf(START_MARK);
const endAt = siblingSrc.indexOf(END_MARK);
if (startAt === -1 || endAt === -1 || endAt <= startAt) {
  throw new Error(`design-review-online: could not find "${START_MARK}" ... "${END_MARK}" in design-review-whats-new.cjs; the sibling script changed, update the markers.`);
}
const checkInPage = new Function(`${siblingSrc.slice(startAt, endAt)}; return checkInPage;`)();

const BASE = process.env.BASE || "http://localhost:3000";
const OUT = path.resolve(__dirname, "../docs/design-review/online");
const WIDTHS = [375, 768, 1440];
const P = "/portal/preview";
// Real fixture ids from src/app/portal/preview/directory/fixtures.ts (the viewer is p-keisha).
const THREE = "p-marcus,p-jordan,p-grace";
const EIGHT = "p-keisha,p-marcus,p-odette,p-bo,p-chloe,p-jordan,p-grace,p-sam";
const SCREENS = [
  { name: "home-online-3", url: `${P}?online=${THREE}` },
  { name: "home-online-8", url: `${P}?online=${EIGHT}` },
  { name: "home-online-none", url: P },
  { name: "directory-online", url: `${P}/directory?online=${THREE},p-bo` },
  { name: "account-switch-on", url: `${P}/account` },
];

// Runs in the page, so colours come from the real cascade.
function helpers() {
  const cv = document.createElement("canvas"); cv.width = cv.height = 1;
  const g = cv.getContext("2d", { willReadFrequently: true });
  const toRgb = (c) => { g.clearRect(0, 0, 1, 1); g.fillStyle = "#000"; g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return +((x + 0.05) / (y + 0.05)).toFixed(2); };
  const surface = (el) => { for (let e = el; e; e = e.parentElement) { const c = toRgb(getComputedStyle(e).backgroundColor); if (c && c.a > 0.95) return { c, tag: e.tagName.toLowerCase() + (typeof e.className === "string" && e.className ? "." + e.className.split(/\s+/)[0] : "") }; } return { c: { r: 255, g: 255, b: 255, a: 1 }, tag: "default white" }; };
  const hex = (c) => "#" + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  return { toRgb, ratio, surface, hex };
}

// Dot contrast: the dot against its white ring, the card it sits on, and the initials circle under it.
function measureDot() {
  const { toRgb, ratio, surface, hex } = window.__helpers();
  const dots = [...document.querySelectorAll("span.bg-online")].filter((d) => d.getBoundingClientRect().width > 0);
  return dots.map((d, i) => {
    const cs = getComputedStyle(d);
    const dot = toRgb(cs.backgroundColor);
    const parts = cs.boxShadow.match(/rgba?\([^)]*\)\s+\S+\s+\S+\s+\S+\s+(\d+)px/g) || [];
    const lastRing = parts.map((x) => ({ c: x.match(/rgba?\([^)]*\)/)[0], w: +x.match(/(\d+)px$/)[1] })).filter((x) => x.w > 0).pop();
    const ring = lastRing ? toRgb(lastRing.c) : null;
    const wrap = d.parentElement; const face = wrap.firstElementChild;
    const faceBg = face && face.tagName !== "IMG" ? toRgb(getComputedStyle(face).backgroundColor) : null;
    const s = surface(wrap);
    const rw = lastRing ? lastRing.w : null;
    return { n: i + 1, dotHex: hex(dot), ringHex: ring && hex(ring), ringSpreadPx: rw ? +rw : null, sizePx: Math.round(d.getBoundingClientRect().width), card: hex(s.c), cardFrom: s.tag, dotVsRing: ring && ratio(dot, ring), dotVsCard: ratio(dot, s.c), ringVsCard: ring && ratio(ring, s.c), faceFill: faceBg && hex(faceBg), dotVsFace: faceBg && ratio(dot, faceBg), faceIsPhoto: !faceBg };
  });
}

// Switch contrast, on and off. Needs the real button in the page.
function measureSwitch() {
  const { toRgb, ratio, surface, hex } = window.__helpers();
  const btn = document.querySelector('button[role="switch"]'); if (!btn) return null;
  const track = btn.querySelector("span"); const thumb = track.firstElementChild;
  const t = toRgb(getComputedStyle(track).backgroundColor); const th = toRgb(getComputedStyle(thumb).backgroundColor);
  const s = surface(btn);
  const label = document.getElementById("show-online-label"), help = document.getElementById("show-online-help");
  const txt = (el) => { const c = toRgb(getComputedStyle(el).color); const sf = surface(el); return { fg: hex(c), bg: hex(sf.c), px: parseFloat(getComputedStyle(el).fontSize), ratio: ratio(c, sf.c) }; };
  return { checked: btn.getAttribute("aria-checked"), track: hex(t), thumb: hex(th), surface: hex(s.c), surfaceFrom: s.tag, trackVsSurface: ratio(t, s.c), thumbVsTrack: ratio(th, t), label: label && txt(label), help: help && txt(help), box: (({ width, height }) => ({ w: Math.round(width), h: Math.round(height) }))(btn.getBoundingClientRect()), trackBox: (({ width, height }) => ({ w: Math.round(width), h: Math.round(height) }))(track.getBoundingClientRect()) };
}

// Home row text: heading and "+N" against the page.
function measureRow() {
  const { toRgb, ratio, surface, hex } = window.__helpers();
  const sec = document.querySelector('section[aria-labelledby="online-now-heading"]'); if (!sec) return null;
  const txt = (label, el) => { if (!el) return null; const c = toRgb(getComputedStyle(el).color); const sf = surface(el); return { label, fg: hex(c), bg: hex(sf.c), px: parseFloat(getComputedStyle(el).fontSize), ratio: ratio(c, sf.c) }; };
  const faces = [...sec.querySelectorAll("li a")].map((a) => { const r = a.getBoundingClientRect(); return { name: a.getAttribute("aria-label"), w: Math.round(r.width), h: Math.round(r.height) }; });
  const rowTop = Math.min(...[...sec.querySelectorAll("li")].map((l) => Math.round(l.getBoundingClientRect().top)));
  const rowTops = [...new Set([...sec.querySelectorAll("li:has(a)")].map((l) => Math.round(l.getBoundingClientRect().top)))];
  void rowTop;
  return { heading: txt("h2 Online now", sec.querySelector("h2")), more: txt("+N", [...sec.querySelectorAll("li")].find((l) => l.textContent.trim().startsWith("+"))), faceCount: faces.length, faces, rows: rowTops.length, moreText: [...sec.querySelectorAll("li")].map((l) => l.textContent.trim()).filter((t) => /^\+|and/.test(t)) };
}

async function setup(page, url) {
  await page.goto(BASE + url, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.evaluate(`window.__helpers = (${helpers.toString()})`);
}

async function shootScreen(page, s, width, shots) {
  const file = `${s.name}-${width}.png`;
  if (width === 375) {
    await page.addStyleTag({ content: "[data-shoot-hide]{display:none !important}" });
    await page.evaluate(() => document.querySelectorAll("*").forEach((e) => { if (getComputedStyle(e).position === "fixed") e.setAttribute("data-shoot-hide", "1"); }));
    await page.screenshot({ path: path.join(OUT, file), fullPage: true }); shots.push(file);
    await page.evaluate(() => document.querySelectorAll("[data-shoot-hide]").forEach((e) => e.removeAttribute("data-shoot-hide")));
    await page.evaluate(() => window.scrollTo(0, 0));
    const vf = `${s.name}-375-viewport-with-tabbar.png`;
    await page.screenshot({ path: path.join(OUT, vf), fullPage: false }); shots.push(vf);
  } else {
    await page.screenshot({ path: path.join(OUT, file), fullPage: true }); shots.push(file);
  }
}

async function closeUps(browser, shots, notes) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 4, reducedMotion: "reduce", bypassCSP: true });
  const page = await ctx.newPage();
  await setup(page, `${P}/directory?online=${THREE},p-bo`);
  const dotted = page.locator("span.relative.inline-flex:has(span.bg-online)");
  notes.dottedAvatarsOnDirectory = await dotted.count();
  const first = dotted.first(); await first.scrollIntoViewIfNeeded();
  const b = await first.boundingBox();
  const pad = 14;
  await page.screenshot({ path: path.join(OUT, "dot-closeup-lg-4x.png"), clip: { x: b.x - pad, y: b.y - pad, width: b.width + pad * 2, height: b.height + pad * 2 } }); shots.push("dot-closeup-lg-4x.png");
  // The app only mounts a dotted avatar at size lg (Directory). sm and md come from the same markup
  // with the component's own size tokens swapped in (Avatar.tsx SIZES), set on a white card.
  const sizes = { md: ["h-10 w-10", "text-sm", "h-3 w-3"], sm: ["h-8 w-8", "text-xs", "h-2.5 w-2.5"] };
  for (const [key, [box, text, dot]] of Object.entries(sizes)) {
    await page.evaluate(({ box, text, dot }) => {
      document.getElementById("synthetic-dot")?.remove();
      const host = document.querySelector("span.relative.inline-flex:has(span.bg-online)");
      const clone = host.cloneNode(true);
      const face = clone.firstElementChild; face.className = face.className.replace(/h-16 w-16/, box).replace(/text-xl/, text);
      const d = clone.querySelector("span.bg-online"); d.className = d.className.replace(/h-3 w-3/, dot);
      const card = document.createElement("div");
      card.id = "synthetic-dot"; card.style.cssText = "position:fixed;left:40px;top:40px;z-index:99999;padding:14px;background:#fff";
      card.appendChild(clone); document.body.appendChild(card);
    }, { box, text, dot });
    const card = page.locator("#synthetic-dot");
    const f = `dot-closeup-${key}-4x.png`;
    await card.screenshot({ path: path.join(OUT, f) }); shots.push(f);
    notes[`synthetic_${key}`] = await page.evaluate(measureDot).then((r) => r.find((x) => x.sizePx === (key === "md" ? 12 : 10)) || r[r.length - 1]);
    await page.evaluate(() => document.getElementById("synthetic-dot")?.remove());
  }
  const lgDot = await page.evaluate(measureDot);
  await ctx.close();
  // Home row faces at 4x (no dot on the Home row, every face is online by definition).
  const c2 = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 4, reducedMotion: "reduce", bypassCSP: true });
  const p2 = await c2.newPage();
  await setup(p2, `${P}?online=${EIGHT}`);
  const sec = p2.locator('section[aria-labelledby="online-now-heading"]');
  const sb = await sec.boundingBox();
  await p2.screenshot({ path: path.join(OUT, "home-row-closeup-4x.png"), clip: { x: sb.x - 8, y: sb.y - 8, width: Math.min(sb.width + 16, 520), height: sb.height + 16 } }); shots.push("home-row-closeup-4x.png");
  await c2.close();
  return lgDot;
}

async function switchPass(browser, shots) {
  const out = {};
  for (const width of [375, 1440]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce", bypassCSP: true });
    const page = await ctx.newPage();
    await setup(page, `${P}/account`);
    const sect = page.locator("section:has(#online)");
    await sect.scrollIntoViewIfNeeded();
    out[`on-${width}`] = await page.evaluate(measureSwitch);
    await sect.screenshot({ path: path.join(OUT, `switch-on-closeup-${width}.png`) }); shots.push(`switch-on-closeup-${width}.png`);
    await page.locator('button[role="switch"]').click();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(500);
    out[`off-${width}`] = await page.evaluate(measureSwitch);
    await sect.screenshot({ path: path.join(OUT, `switch-off-closeup-${width}.png`) }); shots.push(`switch-off-closeup-${width}.png`);
    await ctx.close();
  }
  return out;
}

async function keyboardPass(browser, shots) {
  const probe = () => { const e = document.activeElement; if (!e || e === document.body) return null; const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); return { tag: e.tagName.toLowerCase(), role: e.getAttribute("role"), name: (e.getAttribute("aria-label") || (e.getAttribute("aria-labelledby") && document.getElementById(e.getAttribute("aria-labelledby")).textContent) || e.textContent || "").trim().replace(/\s+/g, " ").slice(0, 60), href: e.getAttribute("href"), checked: e.getAttribute("aria-checked"), outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth, outlineColor: cs.outlineColor, outlineOffset: cs.outlineOffset, box: { w: Math.round(r.width), h: Math.round(r.height) } }; };
  const visible = (p) => p && p.outlineStyle !== "none" && parseFloat(p.outlineWidth) >= 2;
  const log = { home: [], account: [] };
  let ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", bypassCSP: true });
  let page = await ctx.newPage();
  await setup(page, `${P}?online=${EIGHT}`);
  let faceN = 0;
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    const p = await page.evaluate(probe); if (!p) continue;
    if (p.href && p.href.startsWith("/portal/directory#person-")) {
      faceN++; log.home.push({ order: faceN, ...p, visibleRing: visible(p) });
      if (faceN === 1 || faceN === 6) { const b = await page.locator(":focus").boundingBox(); const f = `focus-home-face-${faceN}-1440.png`; await page.screenshot({ path: path.join(OUT, f), clip: { x: Math.max(0, b.x - 60), y: Math.max(0, b.y - 40), width: 420, height: b.height + 80 } }); shots.push(f); }
    }
  }
  log.homeStopsBeforeFirstFace = null;
  await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", bypassCSP: true });
  page = await ctx.newPage();
  await setup(page, `${P}/account`);
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press("Tab");
    const p = await page.evaluate(probe); if (!p) continue;
    log.account.push({ n: i + 1, tag: p.tag, role: p.role, name: p.name });
    if (p.role === "switch") {
      log.accountSwitch = { ...p, visibleRing: visible(p), stopNumber: i + 1 };
      const b = await page.locator(":focus").boundingBox();
      const f = "focus-account-switch-1440.png"; await page.screenshot({ path: path.join(OUT, f), clip: { x: Math.max(0, b.x - 520), y: Math.max(0, b.y - 50), width: 640, height: b.height + 100 } }); shots.push(f);
      await page.keyboard.press("Space");
      log.accountSwitch.afterSpace = (await page.evaluate(probe)).checked;
      await page.keyboard.press("Space");
      log.accountSwitch.afterSecondSpace = (await page.evaluate(probe)).checked;
      break;
    }
  }
  await ctx.close();
  return log;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const flags = [], shots = [], notes = {}, contrast = { dot: {}, row: {}, switch: {} }, structure = {};
  try {
    for (const width of WIDTHS) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", bypassCSP: true });
      const page = await ctx.newPage();
      for (const s of SCREENS) {
        await setup(page, s.url);
        await shootScreen(page, s, width, shots);
        for (const h of await page.evaluate(checkInPage)) flags.push({ screen: s.name, width, ...h });
        if (s.name.startsWith("home-online")) {
          structure[`${s.name}-${width}`] = {
            rowSections: await page.locator('section[aria-labelledby="online-now-heading"]').count(),
            ...(await page.evaluate(measureRow)),
            pageOverflowX: await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
          };
          contrast.row[`${s.name}-${width}`] = structure[`${s.name}-${width}`];
        }
        if (s.name === "directory-online") contrast.dot[`directory-${width}`] = await page.evaluate(measureDot);
        if (s.name === "account-switch-on") {
          structure[`account-${width}`] = await page.evaluate(() => {
            const h = document.getElementById("online");
            const help = document.getElementById("show-online-help"); const lab = document.getElementById("show-online-label");
            const lines = (el) => el ? Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)) : null;
            return { sectionHeading: h && h.textContent.trim(), headingLines: lines(h), labelLines: lines(lab), helpText: help && help.textContent.trim(), helpLines: lines(help), pageOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth };
          });
        }
      }
      await ctx.close();
    }
    const lg = await closeUps(browser, shots, notes);
    contrast.dot["directory-lg-4x-context"] = lg;
    contrast.switch = await switchPass(browser, shots);
    notes.keyboard = await keyboardPass(browser, shots);
  } finally { await browser.close(); }
  fs.writeFileSync(path.join(OUT, "widow-check.json"), JSON.stringify({ flags, structure, notes, shots }, null, 2));
  fs.writeFileSync(path.join(OUT, "contrast.json"), JSON.stringify(contrast, null, 2));
  for (const f of flags) process.stdout.write(`${f.screen} | ${f.width} | ${f.where} | ${f.el} | "${f.word}" | ${f.text}\n`);
  process.stdout.write(`SHOTS ${shots.length} FLAGS ${flags.length}\n`);
})().catch((e) => { process.stderr.write(String(e) + "\n"); process.exit(1); });
