// Evidence pack for the 2027 ministry Plans design review: screenshots at 375/768/1440 plus the
// stranded-word and overflow check, run against `next dev` preview routes.
// Same capture and check as design-review-whats-new.cjs, with a per-screen `setup` for the
// states that need a click, a typed change or a seeded device copy.
//   BASE=http://localhost:3000 node scripts/design-review-plans.cjs
const { chromium } = require("playwright-core");
const fs = require("node:fs");
const path = require("node:path");

const BASE = process.env.BASE || "http://localhost:3000";
const OUT = path.resolve(__dirname, "../docs/design-review/plans");
const WIDTHS = process.env.WIDTHS ? process.env.WIDTHS.split(",").map(Number) : [375, 768, 1440];
const P = "/portal/preview";
const PLAN_ID = "10000000-0000-4000-8000-000000000007";
const DEVICE_KEY = `kclc-plan-draft:p-keisha:${PLAN_ID}`;
// What the lead typed on this device: the saved draft plus one longer answer.
const DEVICE_CONTENT = {
  leader: "Grace Adeyemi-Williamson",
  email: "kingskidz@example.org",
  datePrepared: "2027-01-08",
  serves: "Children from nursery to Grade 6 and the parents who bring them, every Sunday and at two holiday programs.",
  growth: "A monthly family devotion night that keeps the Manifest Growth theme in the home.",
  spending: "Yes",
};

// Seeds this browser's device copy, then reloads so the editor reads it on mount.
const seedDeviceCopy = (revision) => async (page) => {
  await page.evaluate(([key, copy]) => window.localStorage.setItem(key, JSON.stringify(copy)), [
    DEVICE_KEY,
    { revision, content: DEVICE_CONTENT, at: "2027-01-12T20:00:00Z" },
  ]);
  await page.reload({ waitUntil: "load" });
};
const pickSection = (label, key) => async (page, width) => {
  if (width < 768) await page.selectOption("#plan-section", key);
  else await page.getByRole("button", { name: label }).click();
  await page.waitForTimeout(200);
};
const typeToSave = async (page) => {
  await page.locator('input[type="text"], input:not([type])').first().fill("Grace Adeyemi-Williamson (Kings Kidz)");
  await page.waitForTimeout(3000);
};
const click = (name) => async (page) => {
  await page.getByRole("button", { name }).click();
  await page.waitForTimeout(200);
};
const openResolved = async (page) => {
  await page.locator("details summary").first().click();
  await page.waitForTimeout(200);
};

const SCREENS = [
  { name: "board-admin", url: `${P}/plans` },
  { name: "board-leadership", url: `${P}/plans?as=leadership` },
  { name: "board-dates-cleared", url: `${P}/plans?dates=none` },
  { name: "editor-blank", url: `${P}/plans/editor?state=blank` },
  { name: "editor-blank-missing-open", url: `${P}/plans/editor?state=blank`, setup: openResolved },
  { name: "editor-budget", url: `${P}/plans/editor?state=budget`, setup: pickSection(/^7\. Budget/, "budget") },
  { name: "editor-restore", url: `${P}/plans/editor?state=restore`, setup: seedDeviceCopy(4) },
  { name: "editor-stale", url: `${P}/plans/editor?state=stale`, setup: seedDeviceCopy(3) },
  { name: "editor-entering", url: `${P}/plans/editor?state=entering` },
  { name: "editor-leadonly", url: `${P}/plans/editor?state=leadonly` },
  { name: "editor-conflict", url: `${P}/plans/editor?state=conflict`, setup: typeToSave },
  { name: "editor-revising-tabs", url: `${P}/plans/editor?state=revising` },
  { name: "reader-reviewer", url: `${P}/plans/reader?state=reviewer` },
  { name: "reader-reviewer-resolved-open", url: `${P}/plans/reader?state=reviewer`, setup: openResolved },
  { name: "reader-revising", url: `${P}/plans/reader?state=revising` },
  { name: "reader-revising-draft", url: `${P}/plans/reader?state=revising`, setup: click("View current draft") },
  { name: "reader-entered", url: `${P}/plans/reader?state=entered` },
  { name: "reader-final-locked", url: `${P}/plans/reader?state=final` },
  { name: "reader-mark-final", url: `${P}/plans/reader?state=approver` },
  { name: "reader-reopen", url: `${P}/plans/reader?state=reopen` },
  { name: "reader-aal1", url: `${P}/plans/reader?state=aal1` },
  { name: "reader-writer-tabs", url: `${P}/plans/reader?state=tabs` },
  { name: "admin-person-switch-off", url: `${P}/admin/person` },
  { name: "admin-person-switch-on", url: `${P}/admin/person?state=approver` },
  { name: "admin-ministries-writes-plan", url: `${P}/admin/ministries` },
  { name: "admin-key-dates-filled", url: `${P}/admin/key-dates` },
  { name: "admin-key-dates-cleared", url: `${P}/admin/key-dates?dates=none` },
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

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const flags = [];
  const shots = [];
  const notes = [];
  try {
    for (const width of WIDTHS) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", bypassCSP: true });
      for (const s of SCREENS) {
        if (process.env.ONLY && !process.env.ONLY.split(",").includes(s.name)) continue;
        // A fresh page per screen, so no hydration or storage state carries over.
        const page = await ctx.newPage();
        // `next dev` answers a 500 now and then while it writes its build manifests. Retry until it is a 200.
        let status = 0;
        for (let attempt = 0; attempt < 6 && status !== 200; attempt++) {
          if (attempt) await page.waitForTimeout(1500);
          status = (await page.goto(BASE + s.url, { waitUntil: "load" }))?.status() ?? 0;
          if (attempt && status === 200) notes.push(`${s.name} ${width}: needed ${attempt + 1} loads`);
        }
        if (status !== 200) throw new Error(`${s.url} answered ${status}`);
        await page.evaluate(() => document.fonts.ready);
        await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
        if (s.setup) {
          // Let React hydrate before a click or a typed change, or it is lost.
          await page.waitForTimeout(3000);
          await s.setup(page, width);
          await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
        }
        await page.evaluate(() => document.fonts.ready);
        const file = `${s.name}-${width}.png`;
        await page.screenshot({ path: path.join(OUT, file), fullPage: true });
        shots.push(file);
        const hits = await page.evaluate(checkInPage);
        for (const h of hits) flags.push({ screen: s.name, width, ...h });
        await page.evaluate(() => window.localStorage.clear());
        await page.close();
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
  fs.writeFileSync(path.join(OUT, "widow-check.json"), JSON.stringify({ flags, notes, shots }, null, 2));
  for (const f of flags) process.stdout.write(`${f.screen} | ${f.width} | ${f.where} | ${f.el} | "${f.word}" | ${f.text}\n`);
  process.stdout.write(`SHOTS ${shots.length} FLAGS ${flags.length}\n`);
})().catch((e) => { process.stderr.write(String(e) + "\n"); process.exit(1); });
