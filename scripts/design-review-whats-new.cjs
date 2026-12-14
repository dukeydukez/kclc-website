// Evidence pack for the What's New design review: screenshots at 375/768/1440 plus the
// stranded-word and overflow check, run against `next dev` preview routes.
// Adapted from canadian-tire/2027-renewal/proposal/tools/check-widows.cjs (same rules),
// driven through playwright-core because puppeteer isn't installed in this repo.
//   BASE=http://localhost:3000 node scripts/design-review-whats-new.cjs
const { chromium } = require("playwright-core");
const fs = require("node:fs");
const path = require("node:path");

const BASE = process.env.BASE || "http://localhost:3000";
const OUT = path.resolve(__dirname, "../docs/design-review/whats-new");
const WIDTHS = [375, 768, 1440];
const P = "/portal/preview";

const SCREENS = [
  { name: "home-items", url: `${P}?whatsnew=items` },
  { name: "home-overflow", url: `${P}` },
  { name: "home-caught-up", url: `${P}?whatsnew=caught-up` },
  { name: "home-unread-dots", url: `${P}?unread=1` },
  { name: "forum-search-results", url: `${P}/forum?q=the` },
  { name: "forum-search-nomatch", url: `${P}/forum?q=xylophone` },
  { name: "search-results", url: `${P}/search` },
  { name: "search-too-short", url: `${P}/search?state=short` },
  { name: "search-nothing-matches", url: `${P}/search?state=none` },
  { name: "search-error", url: `${P}/search?state=error` },
];

// Same rules as check-widows.cjs: single-word lines, overflow past the box, hyphen breaks.
// Skips visually hidden (sr-only) text, whose 1px box would wrap every word onto its own line.
function checkInPage() {
  const out = [];
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2; };
  const blocks = [...document.querySelectorAll("body *")].filter((el) => {
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    return own && getComputedStyle(el).display !== "inline" && visible(el) && !el.closest("[hidden],script,style,noscript");
  });
  const tag = (el) => el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (typeof el.className === "string" && el.className ? "." + el.className.split(/\s+/)[0] : "");
  for (const el of blocks) {
    const words = [];
    let seg = 0;
    const blockOf = (n) => { let e = n.parentElement; while (e && e !== el && getComputedStyle(e).display === "inline") e = e.parentElement; return e; };
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeType === 1) { if (node.tagName === "BR" || (node !== el && getComputedStyle(node).display !== "inline")) seg++; continue; }
      if (blockOf(node) !== el) continue;
      const re = /\S+/g; let m;
      while ((m = re.exec(node.textContent))) {
        const r = document.createRange();
        r.setStart(node, m.index); r.setEnd(node, m.index + m[0].length);
        const rects = [...r.getClientRects()].filter((q) => q.width > 0);
        const rect = rects[0];
        if (rects.length > 1 && Math.abs(rects[rects.length - 1].top - rects[0].top) > 6)
          out.push({ where: "HYPHEN BREAK", word: m[0], el: tag(el), text: el.textContent.trim().replace(/\s+/g, " ").slice(0, 90) });
        if (rect) words.push({ t: m[0], y: Math.round(rect.top + rect.height / 2), top: rect.top, bot: rect.bottom, seg, right: rect.right });
      }
    }
    const box = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const inner = box.right - parseFloat(cs.paddingRight);
    const over = words.filter((wd) => wd.right > inner + 2);
    if (over.length && cs.whiteSpace !== "nowrap" && cs.position !== "absolute")
      out.push({ where: `OVERFLOW ${Math.round(over[0].right - inner)}px`, word: over[0].t, el: tag(el), text: el.textContent.trim().replace(/\s+/g, " ").slice(0, 90) });
    // Text wider than the viewport, whatever its own box says.
    const vw = document.documentElement.clientWidth;
    const past = words.filter((wd) => wd.right > vw + 1);
    if (past.length) out.push({ where: `PAST VIEWPORT ${Math.round(past[0].right - vw)}px`, word: past[0].t, el: tag(el), text: el.textContent.trim().replace(/\s+/g, " ").slice(0, 90) });
    if (words.length < 2) continue;
    const lines = [];
    for (const wd of words) {
      const last = lines[lines.length - 1];
      const same = last && last.seg === wd.seg && (Math.abs(last.y - wd.y) < 6 || (wd.top < last.bot - 2 && wd.bot > last.top + 2 && wd.y > last.top && wd.y < last.bot));
      if (same) { last.w.push(wd.t); last.top = Math.min(last.top, wd.top); last.bot = Math.max(last.bot, wd.bot); } else lines.push({ y: wd.y, top: wd.top, bot: wd.bot, seg: wd.seg, w: [wd.t] });
    }
    if (lines.length < 2) continue;
    lines.forEach((ln, i) => {
      const nxt = lines[i + 1];
      if (nxt && nxt.seg === ln.seg && /[-‐‑]$/.test(ln.w[ln.w.length - 1]))
        out.push({ where: "HYPHEN BREAK (line end)", word: ln.w[ln.w.length - 1], el: tag(el), text: el.textContent.trim().replace(/\s+/g, " ").slice(0, 90) });
      const segLines = lines.filter((l) => l.seg === ln.seg); const segLast = segLines[segLines.length - 1] === ln;
      if (segLines.length > 1 && ln.w.length === 1 && ln.w[0].replace(/[^\p{L}\p{N}]/gu, "").length > 0)
        out.push({ where: segLast ? "last line" : `line ${i + 1} of ${lines.length}`, word: ln.w[0], el: tag(el), text: el.textContent.trim().replace(/\s+/g, " ").slice(0, 90) });
    });
  }
  // Page-level horizontal scroll.
  const de = document.documentElement;
  if (de.scrollWidth > de.clientWidth + 1) out.push({ where: `PAGE H-SCROLL ${de.scrollWidth - de.clientWidth}px`, word: "", el: "html", text: "document wider than viewport" });
  return out;
}

async function tabToDotted(page, label) {
  // Tab until focus lands on a visible link that holds an unread dot and the section name.
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    const hit = await page.evaluate(() => {
      const a = document.activeElement;
      if (!a || a.tagName !== "A" || !a.querySelector("[data-unread-dot]")) return null;
      const r = a.getBoundingClientRect();
      return r.width > 0 && r.height > 0 ? { text: a.textContent.trim(), href: a.getAttribute("href") } : null;
    });
    if (hit) return hit;
  }
  return null;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const flags = [];
  const shots = [];
  const notes = [];
  try {
    for (const width of WIDTHS) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", bypassCSP: true });
      const page = await ctx.newPage();
      for (const s of SCREENS) {
        await page.goto(BASE + s.url, { waitUntil: "load" });
        await page.evaluate(() => document.fonts.ready);
        await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
        const file = `${s.name}-${width}.png`;
        await page.screenshot({ path: path.join(OUT, file), fullPage: true });
        shots.push(file);
        const hits = await page.evaluate(checkInPage);
        for (const h of hits) flags.push({ screen: s.name, width, ...h });
      }
      // Keyboard focus on a dotted nav link (sidebar at 1440, tab bar at 375; 768 for completeness).
      await page.goto(`${BASE}${P}?unread=1`, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
      const hit = await tabToDotted(page);
      if (hit) {
        const file = `nav-focus-dotted-${width}.png`;
        await page.screenshot({ path: path.join(OUT, file), fullPage: false });
        shots.push(file);
        notes.push(`focus ${width}: ${hit.text} (${hit.href})`);
      } else notes.push(`focus ${width}: could not reach a dotted link by Tab`);
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
  fs.writeFileSync(path.join(OUT, "widow-check.json"), JSON.stringify({ flags, notes, shots }, null, 2));
  for (const f of flags) process.stdout.write(`${f.screen} | ${f.width} | ${f.where} | ${f.el} | "${f.word}" | ${f.text}\n`);
  for (const n of notes) process.stdout.write(`${n}\n`);
  process.stdout.write(`SHOTS ${shots.length} FLAGS ${flags.length}\n`);
})().catch((e) => { process.stderr.write(String(e) + "\n"); process.exit(1); });
