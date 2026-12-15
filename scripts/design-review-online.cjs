/* eslint-disable @typescript-eslint/no-require-imports */
// Evidence pack for the "Online now" design review: Home (3 online, 8 online, nobody), Directory with
// green dots, and the Account switch at 375/768/1440; close-up crops of the dotted avatar at each
// size; measured contrast of the dot and the switch states; the stranded-word and overflow check;
// and a keyboard tab-through of the Home faces and the switch. Sibling of design-review-changes.cjs;
// the checker is lifted from design-review-whats-new.cjs so every pack applies the same rules.
// Round 2 adds: first names and the +N link on Home, the admin Online now filter in the Directory,
// the saved and error lines on the switch, a thumb frame-step (motion on) and a no-travel check
// (reduced motion), focus shots at 375 and 1440, the dot on three generated non-person test avatars,
// and the light initials avatar outline against the page background.
// Round 3 adds: names that grow from 768 up, an underlined +N, the Directory filter in the URL, a filtered-with-search
// screen, full-page shots with fixed bars hidden at every width (viewport-with-tabbar shots at 375 and 768),
// and motion frames named with ms and thumb x.
// In the dev preview the ?online= param fakes who is online, so the Directory filter is ?onlineonly=1 here
// (the real route reads ?online=1).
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
// Eight people other than the viewer (p-keisha is dropped by the preview, as the live hook drops the viewer): 6 faces and "+2".
const EIGHT = "p-keisha,p-marcus,p-odette,p-bo,p-chloe,p-jordan,p-grace,p-sam,p-oluwaseun";
const SCREENS = [
  { name: "home-online-3", url: `${P}?online=${THREE}` },
  { name: "home-online-8", url: `${P}?online=${EIGHT}` },
  { name: "home-online-none", url: P },
  // A long first name in the row: "Oluwaseun" has to truncate inside 44px, not wrap or push the row.
  { name: "home-online-longname", url: `${P}?online=p-oluwaseun,p-bo,p-chloe` },
  { name: "directory-online", url: `${P}/directory?online=${THREE},p-bo` },
  { name: "directory-online-filter", url: `${P}/directory?online=${THREE},p-bo&onlineonly=1` },
  { name: "directory-online-empty", url: `${P}/directory?online=p-nobody&onlineonly=1` },
  // Filter on, a search that matches somebody who isn't online: the Directory's own no-results state, not "Nobody else is online".
  { name: "directory-online-filter-search", url: `${P}/directory?online=${THREE},p-bo&onlineonly=1`, after: async (page) => { await waitHydrated(page); await page.fill("#directory-name", "Samuel"); await page.waitForTimeout(250); } },
  { name: "account-switch-on", url: `${P}/account` },
  { name: "account-switch-saved-on", url: `${P}/account?onlinestate=saved` },
  { name: "account-switch-saved-off", url: `${P}/account?online=off&onlinestate=saved` },
  { name: "account-switch-error", url: `${P}/account?onlinestate=error` },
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

// The saved line (aria-live region) and the error alert next to the switch.
function measureLine() {
  const { toRgb, ratio, surface, hex } = window.__helpers();
  const live = document.querySelector('section:has(#online) [aria-live="polite"]');
  const alert = document.querySelector('section:has(#online) [role="alert"]');
  const btn = document.querySelector('button[role="switch"]');
  const txt = (el) => { if (!el) return null; const c = toRgb(getComputedStyle(el).color); const sf = surface(el); const lh = parseFloat(getComputedStyle(el).lineHeight); return { text: el.textContent.trim(), fg: hex(c), bg: hex(sf.c), px: parseFloat(getComputedStyle(el).fontSize), ratio: ratio(c, sf.c), lines: Math.round(el.getBoundingClientRect().height / lh) }; };
  return { checked: btn.getAttribute("aria-checked"), disabled: btn.disabled, buttonOpacity: getComputedStyle(btn).opacity, live: txt(live), alert: txt(alert), liveBox: live && (({ height }) => Math.round(height))(live.getBoundingClientRect()) };
}

// Home row text: heading and "+N" against the page.
function measureRow() {
  const { toRgb, ratio, surface, hex } = window.__helpers();
  const sec = document.querySelector('section[aria-labelledby="online-now-heading"]'); if (!sec) return null;
  const txt = (label, el) => { if (!el) return null; const c = toRgb(getComputedStyle(el).color); const sf = surface(el); return { label, fg: hex(c), bg: hex(sf.c), px: parseFloat(getComputedStyle(el).fontSize), ratio: ratio(c, sf.c) }; };
  const all = [...sec.querySelectorAll("li a")];
  const faces = all.filter((a) => !/^See all/.test(a.getAttribute("aria-label"))).map((a) => { const r = a.getBoundingClientRect(); const nm = a.querySelector("span[aria-hidden=true].truncate"); return { name: a.getAttribute("aria-label"), w: Math.round(r.width), h: Math.round(r.height), label: nm && nm.textContent, labelTruncated: nm ? nm.scrollWidth > nm.clientWidth : null, labelPx: nm && parseFloat(getComputedStyle(nm).fontSize), labelContrast: nm && (() => { const c = toRgb(getComputedStyle(nm).color); return ratio(c, surface(nm).c); })() }; });
  const moreLink = all.find((a) => /^See all/.test(a.getAttribute("aria-label")));
  const moreBox = moreLink && (({ width, height }) => ({ w: Math.round(width), h: Math.round(height), name: moreLink.getAttribute("aria-label"), href: moreLink.getAttribute("href") }))(moreLink.getBoundingClientRect());
  const rowTop = Math.min(...[...sec.querySelectorAll("li")].map((l) => Math.round(l.getBoundingClientRect().top)));
  const rowTops = [...new Set([...sec.querySelectorAll("li")].map((l) => Math.round(l.getBoundingClientRect().top)))];
  void rowTop;
  return { heading: txt("h2 Online now", sec.querySelector("h2")), more: txt("+N", moreLink && moreLink.querySelector("span")), moreBox, ul: (({ width }) => Math.round(width))(sec.querySelector("ul").getBoundingClientRect()), liRight: Math.round(Math.max(...[...sec.querySelectorAll("li")].map((l) => l.getBoundingClientRect().right))), viewport: document.documentElement.clientWidth, faceCount: faces.length, faces, rows: rowTops.length, moreText: moreLink ? moreLink.textContent.trim() : null };
}

// React has attached to the Name input: before this, a typed value never reaches state.
// A dev page now and then loads without hydrating (the chunks stall); reload it once or twice before giving up.
const waitHydrated = async (page) => {
  const ready = () => page.waitForFunction(() => { const el = document.querySelector("#directory-name"); return !el || Object.keys(el).some((k) => k.startsWith("__reactProps")); }, null, { timeout: 6000, polling: 100 });
  for (let i = 0; i < 3; i++) {
    try { await ready(); return; } catch (e) { if (i === 2) throw e; await page.reload({ waitUntil: "load" }); await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" }); }
  }
};

async function setup(page, url) {
  // next dev now and then answers 500 ("Manifest file is empty") while it is still writing a route's manifest; retry.
  for (let i = 0; i < 6; i++) {
    const res = await page.goto(BASE + url, { waitUntil: "load" });
    if (res && res.status() < 500) break;
    await page.waitForTimeout(1500);
  }
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.evaluate(`window.__helpers = (${helpers.toString()})`);
}

async function shootScreen(page, s, width, shots) {
  const file = `${s.name}-${width}.png`;
  // Full pages hide every fixed element (the tab bar, the header if fixed) so nothing floats mid-page. At 375 and 768
  // a separate first-viewport shot keeps the tab bar where it sits.
  await page.addStyleTag({ content: "[data-shoot-hide]{display:none !important}" });
  await page.evaluate(() => document.querySelectorAll("*").forEach((e) => { if (getComputedStyle(e).position === "fixed") e.setAttribute("data-shoot-hide", "1"); }));
  await page.screenshot({ path: path.join(OUT, file), fullPage: true }); shots.push(file);
  await page.evaluate(() => document.querySelectorAll("[data-shoot-hide]").forEach((e) => e.removeAttribute("data-shoot-hide")));
  if (width === 375 || width === 768) {
    await page.evaluate(() => window.scrollTo(0, 0));
    const vf = `${s.name}-${width}-viewport-with-tabbar.png`;
    await page.screenshot({ path: path.join(OUT, vf), fullPage: false }); shots.push(vf);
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
    // Frozen states: saved line (on, off), error, pending (preview-only ?onlinestate=).
    for (const [key, qs] of [["saved-on", "onlinestate=saved"], ["saved-off", "online=off&onlinestate=saved"], ["error", "onlinestate=error"], ["pending", "onlinestate=pending"]]) {
      await setup(page, `${P}/account?${qs}`);
      const s2 = page.locator("section:has(#online)");
      await s2.scrollIntoViewIfNeeded();
      out[`${key}-${width}`] = await page.evaluate(measureLine);
      await s2.screenshot({ path: path.join(OUT, `switch-${key}-closeup-${width}.png`) }); shots.push(`switch-${key}-closeup-${width}.png`);
    }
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


// Directory filter in the URL: tick, untick, and that other params survive. (Preview param is onlineonly; the real route uses online.)
async function urlPass(browser) {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 700 }, reducedMotion: "reduce", bypassCSP: true });
  const page = await ctx.newPage();
  await setup(page, `${P}/directory?online=${THREE},p-bo`);
  await waitHydrated(page);
  const click = () => page.evaluate(() => document.querySelector('input[type="checkbox"]').click());
  const out = { start: new URL(page.url()).search };
  await page.evaluate(() => window.scrollTo(0, 500));
  out.scrollYBeforeTick = await page.evaluate(() => Math.round(scrollY));
  await click(); await page.waitForTimeout(800);
  out.afterTick = new URL(page.url()).search;
  out.scrollYAfterTick = await page.evaluate(() => Math.round(scrollY));
  await click(); await page.waitForTimeout(800);
  out.afterUntick = new URL(page.url()).search;
  await ctx.close();
  return out;
}

// Thumb motion. Motion ON: click, pause the transition's animations, step them to 0, 100 and 200 ms and
// shoot each frame, logging the easing and the thumb's transform. Motion OFF (reduced): the thumb must
// land at once with no transform animation.
async function motionPass(browser, shots) {
  const out = {};
  for (const [mode, reduce] of [["motion-on", "no-preference"], ["reduced", "reduce"]]) {
    const ctx = await browser.newContext({ viewport: { width: 768, height: 700 }, deviceScaleFactor: 3, reducedMotion: reduce, bypassCSP: true });
    const page = await ctx.newPage();
    await setup(page, `${P}/account`);
    const sect = page.locator("section:has(#online)");
    await sect.scrollIntoViewIfNeeded();
    const info = await page.evaluate(() => {
      const btn = document.querySelector('button[role="switch"]');
      const thumb = btn.querySelector("span > span");
      const before = getComputedStyle(thumb).transform;
      btn.click();
      return new Promise((resolve) => requestAnimationFrame(() => {
        const anims = thumb.getAnimations().map((a) => ({ type: a.constructor.name, prop: a.transitionProperty, easing: a.effect.getTiming().easing, duration: a.effect.getTiming().duration }));
        window.__thumbAnims = thumb.getAnimations();
        window.__thumbAnims.forEach((a) => a.pause());
        resolve({ before, animations: anims, cssEase: getComputedStyle(thumb).transitionTimingFunction, cssProp: getComputedStyle(thumb).transitionProperty, cssDuration: getComputedStyle(thumb).transitionDuration });
      }));
    });
    out[mode] = { ...info, frames: [] };
    const frames = reduce === "reduce" ? [0] : [0, 70, 140];
    for (const t of frames) {
      const r = await page.evaluate((t) => { window.__thumbAnims.forEach((a) => { a.currentTime = t; }); const th = document.querySelector('button[role="switch"] span > span'); return { t, translate: getComputedStyle(th).translate, x: Math.round(th.getBoundingClientRect().x * 10) / 10 }; }, t);
      out[mode].frames.push(r);
      const f = reduce === "reduce" ? `motion-reduced-after-click-0ms-x${Math.round(r.x)}.png` : `motion-frame-${frames.indexOf(t) + 1}-${t}ms-x${Math.round(r.x)}.png`;
      const b = await page.locator('button[role="switch"]').boundingBox();
      await page.screenshot({ path: path.join(OUT, f), clip: { x: b.x - 24, y: b.y - 10, width: b.width + 48, height: b.height + 20 } }); shots.push(f);
    }
    await ctx.close();
  }
  return out;
}

// Focus rings at 375 and 1440: Home face, +N link, Directory toggle, the switch.
async function focusPass(browser, shots) {
  const out = {};
  const probe = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return { outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth, outlineColor: cs.outlineColor, outlineOffset: cs.outlineOffset, box: { w: Math.round(r.width), h: Math.round(r.height) } }; };
  const targets = [
    ["home-face", `${P}?online=${EIGHT}`, 'section[aria-labelledby="online-now-heading"] li a'],
    ["home-more", `${P}?online=${EIGHT}`, 'a[href="/portal/directory?online=1"]'],
    ["directory-toggle", `${P}/directory?online=${THREE}`, 'input[type="checkbox"]'],
    ["account-switch", `${P}/account`, 'button[role="switch"]'],
  ];
  for (const width of [375, 1440]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", bypassCSP: true });
    const page = await ctx.newPage();
    for (const [key, url, sel] of targets) {
      await setup(page, url);
      await page.keyboard.press("Tab"); // keyboard modality, so :focus-visible applies
      const el = page.locator(sel).first();
      await el.scrollIntoViewIfNeeded();
      await el.focus();
      const p = await el.evaluate(probe);
      const f = `focus-${key}-${width}.png`;
      const b = await el.boundingBox();
      const padX = key === "account-switch" || key === "directory-toggle" ? 200 : 60;
      await page.screenshot({ path: path.join(OUT, f), clip: { x: Math.max(0, b.x - padX), y: Math.max(0, b.y - 24), width: Math.min(width - Math.max(0, b.x - padX), b.width + padX * 2), height: b.height + 48 } }); shots.push(f);
      out[`${key}-${width}`] = { ...p, visibleRing: p.outlineStyle !== "none" && parseFloat(p.outlineWidth) >= 2 };
    }
    await ctx.close();
  }
  return out;
}

// Generated non-person test avatars (no photos of people): a light flat, a dark flat and a busy pattern.
const TEST_AVATARS = {
  light: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#F2EEDD"/><circle cx="30" cy="30" r="20" fill="#FFFFFF"/><circle cx="70" cy="76" r="22" fill="#EFEFEA"/></svg>',
  dark: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#0B0C22"/><circle cx="30" cy="30" r="22" fill="#131537"/><circle cx="76" cy="80" r="26" fill="#1A1D4A"/></svg>',
  busy: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs><pattern id="p" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><rect width="6" height="12" fill="#E8B820"/><rect x="6" width="6" height="12" fill="#6B2640"/></pattern></defs><rect width="96" height="96" fill="url(#p)"/><circle cx="72" cy="72" r="18" fill="#1F7A3D" opacity=".55"/><circle cx="68" cy="80" r="14" fill="#FFFFFF" opacity=".5"/></svg>',
};

// The dot at lg, md and sm over each test image. The app mounts a dotted avatar only at lg (Directory);
// lg uses that real markup with the image swapped in, md and sm reuse it with Avatar.tsx's size tokens.
async function testAvatarPass(browser, shots) {
  const dir = path.join(OUT, "test-avatars");
  fs.mkdirSync(dir, { recursive: true });
  for (const [k, svg] of Object.entries(TEST_AVATARS)) fs.writeFileSync(path.join(dir, `${k}.svg`), svg);
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 }, deviceScaleFactor: 4, reducedMotion: "reduce", bypassCSP: true });
  const page = await ctx.newPage();
  await setup(page, `${P}/directory?online=${THREE}`);
  const result = await page.evaluate(async (avatars) => {
    const { toRgb, ratio, hex } = window.__helpers();
    const host = document.querySelector("span.relative.inline-flex:has(span.bg-online)");
    const sizes = { lg: ["h-16 w-16", "h-3 w-3", 64], md: ["h-10 w-10", "h-3 w-3", 40], sm: ["h-8 w-8", "h-2.5 w-2.5", 32] };
    const card = document.createElement("div");
    card.id = "avatar-grid"; card.style.cssText = "position:fixed;left:20px;top:20px;z-index:99999;padding:16px;background:#fff;display:grid;grid-template-columns:repeat(3,auto);gap:14px 28px;align-items:center;justify-items:start";
    const rows = [];
    for (const [size, [box, dot, px]] of Object.entries(sizes)) {
      for (const [k, svg] of Object.entries(avatars)) {
        const url = "data:image/svg+xml," + encodeURIComponent(svg);
        const clone = host.cloneNode(true);
        const img = document.createElement("img");
        img.src = url; img.alt = ""; img.width = px; img.height = px; img.className = `${box} shrink-0 rounded-full object-cover`;
        clone.replaceChild(img, clone.firstElementChild);
        const d = clone.querySelector("span.bg-online"); d.className = d.className.replace(/h-\d+(\.\d+)? w-\d+(\.\d+)?/, dot);
        card.appendChild(clone);
        await img.decode();
        rows.push({ size, k, px, img, d });
      }
    }
    document.body.appendChild(card);
    const out = [];
    for (const r of rows) {
      // Sample the image under the dot and its 2px ring, by fraction of the rendered box, from a 96px render of the source.
      const cv = document.createElement("canvas"); cv.width = 96; cv.height = 96;
      const g = cv.getContext("2d", { willReadFrequently: true });
      const src = new Image(); src.src = r.img.src; src.width = 96; src.height = 96; await src.decode();
      g.drawImage(src, 0, 0, 96, 96);
      const dr = r.d.getBoundingClientRect(), ir = r.img.getBoundingClientRect();
      const fx = (dr.left - 2 - ir.left) / ir.width, fy = (dr.top - 2 - ir.top) / ir.height;
      const fw = (dr.width + 4) / ir.width, fh = (dr.height + 4) / ir.height;
      const x0 = Math.max(0, Math.floor(fx * 96)), y0 = Math.max(0, Math.floor(fy * 96));
      const w = Math.max(1, Math.min(96 - x0, Math.ceil(fw * 96))), h = Math.max(1, Math.min(96 - y0, Math.ceil(fh * 96)));
      const d = g.getImageData(x0, y0, w, h).data; let R = 0, G = 0, B = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { R += d[i]; G += d[i + 1]; B += d[i + 2]; n++; }
      const avg = { r: R / n, g: G / n, b: B / n, a: 1 };
      const dot = toRgb(getComputedStyle(r.d).backgroundColor); const ring = { r: 255, g: 255, b: 255, a: 1 };
      out.push({ size: r.size, image: r.k, dotPx: Math.round(dr.width), imageUnderDot: hex(avg), dotVsRing: ratio(dot, ring), ringVsImage: ratio(ring, avg), dotVsImage: ratio(dot, avg) });
    }
    return out;
  }, TEST_AVATARS);
  const f = "dot-test-avatars-4x.png";
  await page.locator("#avatar-grid").screenshot({ path: path.join(OUT, f) }); shots.push(f);
  await ctx.close();
  return result;
}

// The light (off-white) initials circle's edge against the Home page background #F5F5F0 (the md face sits on the page there).
async function outlinePass(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", bypassCSP: true });
  const page = await ctx.newPage();
  await setup(page, `${P}?online=${EIGHT}`);
  const r = await page.evaluate(() => {
    const { toRgb, ratio, surface, hex } = window.__helpers();
    const c = document.querySelector('section[aria-labelledby="online-now-heading"] .bg-offwhite');
    if (!c) return null;
    const cs = getComputedStyle(c); const edge = toRgb(cs.borderTopColor); const fill = toRgb(cs.backgroundColor); const s = surface(c.parentElement);
    return { text: c.textContent.trim(), edge: hex(edge), borderPx: cs.borderTopWidth, fill: hex(fill), page: hex(s.c), pageFrom: s.tag, edgeVsPage: ratio(edge, s.c), edgeVsWhite: ratio(edge, { r: 255, g: 255, b: 255, a: 1 }), fillVsPage: ratio(fill, s.c) };
  });
  await ctx.close();
  return r;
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
        if (s.after) await s.after(page);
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
        if (s.name.startsWith("directory-online")) {
          structure[`${s.name}-${width}`] = await page.evaluate(() => {
            const type = (el) => { if (!el) return null; const cs = getComputedStyle(el); return { weight: cs.fontWeight, px: cs.fontSize, color: cs.color }; };
            const live = document.querySelector('[role="search"] ~ p[aria-live="polite"]');
            const empty = document.querySelector("div.border-dashed");
            return { ministryLabel: type(document.querySelector('label[for="directory-ministry"]')), onlineLabel: type(document.querySelector('input[type="checkbox"]')?.closest("label")), countLineVisible: !!live && getComputedStyle(live).display !== "none" && live.textContent.trim() !== "", countText: live && live.textContent.trim(), emptyTitle: empty && empty.querySelector("p")?.textContent, emptyBody: empty && empty.querySelector("div")?.textContent || null, pageOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth };
          });
        }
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
    notes.url = await urlPass(browser);
    notes.motion = await motionPass(browser, shots);
    notes.focus = await focusPass(browser, shots);
    contrast.testAvatars = await testAvatarPass(browser, shots);
    contrast.lightInitialsOutline = await outlinePass(browser);
  } finally { await browser.close(); }
  fs.writeFileSync(path.join(OUT, "widow-check.json"), JSON.stringify({ flags, structure, notes, shots }, null, 2));
  fs.writeFileSync(path.join(OUT, "contrast.json"), JSON.stringify(contrast, null, 2));
  for (const f of flags) process.stdout.write(`${f.screen} | ${f.width} | ${f.where} | ${f.el} | "${f.word}" | ${f.text}\n`);
  process.stdout.write(`SHOTS ${shots.length} FLAGS ${flags.length}\n`);
})().catch((e) => { process.stderr.write((e && e.stack ? e.stack : String(e)) + "\n"); process.exit(1); });
