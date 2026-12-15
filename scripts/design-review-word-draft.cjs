// Evidence for the Design Office: The Word This Week review page in its four states at 375, 768
// and 1440, the Forum's "Drafts waiting (1)" link, the posted Word as a live thread, the three
// emails at 375 and 600 (and 375 with dark mode emulated), contrast on real backgrounds, the
// shared stranded-word checker, Tab-throughs at 375 and 1440, the keyboard-opened skip question,
// Show me before and after, the Edit the text disclosure and the sticky action bar.
// Run against `next dev` (preview pages are dev-only):
//   BASE=http://localhost:3123 node scripts/design-review-word-draft.cjs
// Mobile Core Web Vitals, against a production build with the two preview gates lifted by a
// temporary patch (never committed; see EVIDENCE.md):
//   CWV=1 BASE=http://localhost:3124 node scripts/design-review-word-draft.cjs
const { chromium } = require(process.cwd() + "/node_modules/playwright-core");
const fs = require("node:fs");
const path = require("node:path");

const BASE = process.env.BASE || "http://localhost:3123";
const OUT = path.join(process.cwd(), "docs/design-review/word-draft");
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const P = "/portal/preview";
const STATES = ["waiting", "flags", "posted", "skipped"];
const src = fs.readFileSync(path.join(process.cwd(), "scripts/design-review-whats-new.cjs"), "utf8");
const checkInPage = new Function(`${src.slice(src.indexOf("function checkInPage"), src.indexOf("async function tabToDotted"))}; return checkInPage;`)();

const HIDE_DEV = "nextjs-portal, [data-nextjs-toast], [data-next-badge-root] { display: none !important; }";

// WCAG contrast of text against what is really behind it: every ancestor's background,
// alpha included, composited from the page down onto white.
function measure(targets) {
  // Tailwind v4 writes tints as oklab(). The browser's own canvas lays each colour over the one
  // beneath it, so the result is the sRGB a reader actually sees.
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const over = (top, under) => { ctx.fillStyle = `rgb(${under.join(",")})`; ctx.fillRect(0, 0, 1, 1); ctx.fillStyle = top; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)]; };
  const behind = (el) => { const chain = []; for (let e = el; e; e = e.parentElement) chain.unshift(getComputedStyle(e).backgroundColor); return chain.reduce((acc, c) => over(c, acc), [255, 255, 255]); };
  const lum = (rgb) => { const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return +((x + 0.05) / (y + 0.05)).toFixed(2); };
  const hex = (rgb) => "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  const out = {};
  const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  for (const { label, sel, text, border, outline, ring, outside } of targets) {
    const el = [...document.querySelectorAll(sel)].find((e) => !text || e.textContent.trim().startsWith(text));
    if (!el) { out[label] = "not found"; continue; }
    const cs = getComputedStyle(el);
    // A ring (box-shadow) or an outline sits outside the box, so it is read against what is behind the parent.
    const bg = ring || outline || outside ? behind(el.parentElement) : behind(el);
    const fg = over(ring ? token(ring) : outline ? cs.outlineColor : border ? cs.borderTopColor : cs.color, bg);
    out[label] = { ratio: ratio(fg, bg), fg: hex(fg), bg: hex(bg), size: cs.fontSize, weight: cs.fontWeight };
  }
  return out;
}

const PAGE_TARGETS = [
  { label: "Back link 'All threads'", sel: "a", text: "← All threads" },
  { label: "Eyebrow 'The Word This Week'", sel: "p", text: "The Word This Week" },
  { label: "Page heading", sel: "h1" },
  { label: "Meta line (preacher, subtext)", sel: "p.text-subtext, p", text: "December 13, 2026" },
  { label: "Link 'Watch the service'", sel: "a", text: "Watch the service" },
  { label: "Flags heading 'Check before posting'", sel: "h2", text: "Check before posting" },
  { label: "Flag text", sel: "#word-draft-flags ~ ul li, section li", text: "Check the spelling" },
  { label: "Flags box border (non-text, 3:1)", sel: "section[aria-labelledby=word-draft-flags]", border: true },
  { label: "Field label 'Title'", sel: "label", text: "Title" },
  { label: "Title input text", sel: "#word-draft-title" },
  { label: "Message textarea text", sel: "#word-draft-body" },
  { label: "Preview eyebrow 'Preview: not posted yet'", sel: "h2", text: "Preview: not posted yet" },
  { label: "Preview card ring (line token, non-text, 3:1)", sel: "section[aria-labelledby=word-draft-preview]", ring: "--color-line" },
  { label: "Button 'Show me'", sel: "button", text: "Show me" },
  { label: "Button 'Edit the text'", sel: "button", text: "Edit the text" },
  { label: "Action bar top border (silver, decorative)", sel: "[data-word-actions]", border: true },
  { label: "Preview title", sel: "section[aria-labelledby=word-draft-preview] > p" },
  { label: "Preview body text", sel: "section[aria-labelledby=word-draft-preview] li, section[aria-labelledby=word-draft-preview] p", text: "If you want something new" },
  { label: "Preview body link", sel: "section[aria-labelledby=word-draft-preview] a", text: "Watch the service on YouTube" },
  { label: "Button 'Post to the forum'", sel: "button", text: "Post to the forum" },
  { label: "Button 'Skip this week'", sel: "button", text: "Skip this week" },
  { label: "Footnote 'Posting puts this…'", sel: "p", text: "Posting puts this" },
  { label: "Badge 'Already posted'", sel: "span", text: "Already posted" },
  { label: "Link 'Open the thread'", sel: "a", text: "Open the thread" },
  { label: "Badge 'Skipped'", sel: "span", text: "Skipped" },
  { label: "Skipped line", sel: "p", text: "Nothing goes to the forum" },
  { label: "Decided line 'Posted …'", sel: "p", text: "Posted December" },
  { label: "Decided line 'Skipped …'", sel: "p", text: "Skipped December" },
  { label: "Skip question", sel: "#word-draft-skip-q" },
  { label: "Button 'Yes, skip this week'", sel: "button", text: "Yes, skip this week" },
  { label: "Button 'Keep the draft'", sel: "button", text: "Keep the draft" },
];

const EMAIL_TARGETS = [
  { label: "Band 'Kingsway'", sel: "div", text: "Kingsway" },
  { label: "Band 'STAFF PORTAL'", sel: "div", text: "STAFF PORTAL" },
  { label: "Heading", sel: "h1" },
  { label: "Body text", sel: "td p" },
  { label: "Button label", sel: "a" },
];

// Waits until the page's smooth scroll has stopped (scrollY unchanged for 5 frames). A shot taken
// mid-scroll can show the page offset, with a white strip above the fixed sidebar (round 3 polish).
const settle = (page) =>
  page.evaluate(
    () =>
      new Promise((done) => {
        let last = -1;
        let same = 0;
        const tick = () => {
          same = scrollY === last ? same + 1 : 0;
          last = scrollY;
          if (same >= 5) done();
          else requestAnimationFrame(tick);
        };
        tick();
      }),
  );

async function open(browser, w, url, h) {
  const page = await browser.newPage({ viewport: { width: w, height: h ?? (w < 768 ? 812 : 900) }, deviceScaleFactor: 2 });
  // next dev can answer a cold route with a passing 500 while it compiles; try again before giving up.
  for (let tries = 0; tries < 3; tries++) {
    const res = await page.goto(`${BASE}${url}`, { waitUntil: "networkidle" });
    if (res && res.status() === 200) break;
  }
  await page.addStyleTag({ content: HIDE_DEV });
  await page.evaluate(() => document.fonts.ready);
  // Wait for hydration (React has attached its props to a button), so a key press reaches React.
  // Wait for hydration: the shell's clock renders only after mount, so its <time> is the signal
  // (round 2's empty sidebar clock at 1440 was a shot taken before this point).
  await page.waitForSelector("time", { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(800);
  return page;
}

const focusLabel = () => {
  const a = document.activeElement;
  if (!a || a === document.body) return null;
  const name = a.getAttribute("aria-label") || (a.labels && a.labels[0] && a.labels[0].textContent) || a.textContent || a.getAttribute("placeholder") || "";
  return `${a.tagName.toLowerCase()}${a.id ? "#" + a.id : ""}: ${name.trim().replace(/\s+/g, " ").slice(0, 50)}`;
};

async function evidence() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME });
  const report = { checks: {}, contrast: {}, tab: [], skipFocus: null, emailSubjects: {} };
  try {
    for (const state of STATES) {
      for (const w of [375, 768, 1440]) {
        const page = await open(browser, w, `${P}/forum/drafts?state=${state}`);
        await page.screenshot({ path: path.join(OUT, `review-${state}-${w}-full.png`), fullPage: true });
        await page.screenshot({ path: path.join(OUT, `review-${state}-${w}-viewport.png`) });
        report.checks[`review-${state}-${w}`] = await page.evaluate(checkInPage);
        if (w === 375) report.contrast[`review-${state}`] = await page.evaluate(measure, PAGE_TARGETS);
        // Text baselines of the meta line's parts (bottom of each part's glyph box), to check they line up.
        report.metaLine = report.metaLine || {};
        report.metaLine[`${state}-${w}`] = await page.evaluate(() => [...document.querySelectorAll("[data-meta-text]")].map((el) => {
          // The first visible text node only: a link's sr-only suffix sits in a 1px box elsewhere.
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let node; while ((node = walker.nextNode()) && !node.textContent.trim());
          const r = document.createRange(); r.selectNodeContents(node);
          const first = [...r.getClientRects()].find((q) => q.width > 2);
          return { text: node.textContent.trim().slice(0, 30), top: Math.round(first.top), bottom: Math.round(first.bottom) };
        }));
        await page.close();
      }
    }

    // Tab from the top of the flags state at 375 and 1440: every stop, in order, until focus wraps.
    // At 375 the fields wait behind "Edit the text", so they aren't stops until it opens.
    let page;
    report.tab = {};
    for (const w of [375, 1440]) {
      page = await open(browser, w, `${P}/forum/drafts?state=flags`);
      const stops = (report.tab[w] = []);
      for (let i = 0; i < 60; i++) {
        await page.keyboard.press("Tab");
        const stop = await page.evaluate(focusLabel);
        stops.push(stop);
        if (stop && stop.includes("#word-draft-title")) await page.screenshot({ path: path.join(OUT, `tab-focus-title-${w}.png`) });
        if (stop && stop.startsWith("button") && stop.includes("Post to the forum")) await page.screenshot({ path: path.join(OUT, `tab-focus-post-${w}.png`) });
        if (i > 5 && stops.indexOf(stop) < i && stop === stops[0]) break;
      }
      await page.close();
    }

    // The skip question, opened from the keyboard: focus (and its ring) should land on "Keep the draft",
    // and the posting footnote should be gone while it's open.
    page = await open(browser, 1440, `${P}/forum/drafts?state=flags`);
    await page.getByRole("button", { name: "Skip this week" }).focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    await page.locator("[data-word-actions]").scrollIntoViewIfNeeded();
    await settle(page);
    await page.screenshot({ path: path.join(OUT, "skip-confirm-1440-viewport.png") });
    report.skipFootnote1440 = await page.getByText("Posting puts this in General").count();
    await page.close();
    page = await open(browser, 375, `${P}/forum/drafts?state=flags`);
    await page.getByRole("button", { name: "Skip this week" }).focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    report.skipFocus = await page.evaluate(focusLabel);
    report.skipFocusVisible = await page.evaluate(() => document.activeElement.matches(":focus-visible"));
    report.skipFootnote375 = await page.getByText("Posting puts this in General").count();
    const group = page.locator("[aria-labelledby=word-draft-skip-q]");
    await page.screenshot({ path: path.join(OUT, "skip-confirm-375-viewport.png") });
    await group.screenshot({ path: path.join(OUT, "skip-confirm-375.png") });
    report.contrast["skip-confirm"] = await page.evaluate(measure, PAGE_TARGETS.filter((t) => /Skip question|Yes, skip|Keep the draft/.test(t.label)));
    report.checks["skip-confirm-375"] = await page.evaluate(checkInPage);
    await page.close();

    // Show me, before and after, at 375: the first flag's quote highlighted in the Preview, with focus on it.
    page = await open(browser, 375, `${P}/forum/drafts?state=flags`);
    const flagsBox = page.locator("section[aria-labelledby=word-draft-flags]");
    await flagsBox.scrollIntoViewIfNeeded();
    await settle(page);
    await page.screenshot({ path: path.join(OUT, "show-me-before-375.png") });
    report.showMe = { buttons: await page.getByRole("button", { name: /^Show me/ }).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label"))) };
    // Press until the quote box appears. In dev, the file watcher can refresh the page while the
    // capture writes its PNGs, which drops the highlight; let it settle and press again.
    for (let tries = 0; tries < 5; tries++) {
      if (tries) await page.waitForTimeout(2500);
      await page.getByRole("button", { name: /^Show me/ }).first().focus();
      await page.keyboard.press("Enter");
      if (await page.waitForSelector("[data-flag-quote]", { timeout: 4000 }).catch(() => null)) break;
      report.showMeRetries = tries + 1;
    }
    // The page scrolls smoothly (globals.css), so give it time to arrive.
    await page.waitForTimeout(2000);
    await page.screenshot({ path: path.join(OUT, "show-me-after-375.png") });
    report.showMe.focus = await page.evaluate(focusLabel);
    report.showMe.boxes = await page.evaluate(() => [...document.querySelectorAll("[data-flag-quote]")].map((m) => ({ label: m.getAttribute("aria-label"), text: m.textContent, marks: m.querySelectorAll("mark").length })));
    report.contrast["show-me"] = await page.evaluate(measure, [
      { label: "Highlighted quote text on the mark", sel: "[data-flag-quote] mark" },
      { label: "Mark border (navy, non-text, 3:1) against the gold tint", sel: "[data-flag-quote] mark", border: true },
      { label: "Mark border (navy, non-text, 3:1) against the Preview card", sel: "[data-flag-quote] mark", border: true, outside: true },
      { label: "Button 'Back to the checks'", sel: "[data-flag-back]" },
    ]);
    // The way back: Tab to "Back to the checks", Enter, and focus returns to the next flag's Show me.
    await page.keyboard.press("Tab");
    report.showMe.tabAfterQuote = await page.evaluate(focusLabel);
    await page.screenshot({ path: path.join(OUT, "show-me-back-focus-375.png") });
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1500);
    report.showMe.afterBack = await page.evaluate(focusLabel);
    // Round 3 polish: the ring is drawn on the label, not the 44px target, so it stays within the line.
    report.showMe.ring = await page.evaluate(() => {
      const b = document.activeElement;
      const l = b?.querySelector("[data-show-label]");
      if (!b || !l) return null;
      const r = (e) => { const x = e.getBoundingClientRect(); return { top: Math.round(x.top), bottom: Math.round(x.bottom) }; };
      const cs = getComputedStyle(l);
      return { button: r(b), label: r(l), buttonOutline: getComputedStyle(b).outlineStyle, labelOutline: `${cs.outlineStyle} ${cs.outlineWidth} offset ${cs.outlineOffset}`, lineHeight: getComputedStyle(b.parentElement).lineHeight };
    });
    await page.screenshot({ path: path.join(OUT, "show-me-returned-375.png") });
    await page.keyboard.press("Enter");
    await page.waitForSelector("[data-flag-quote]", { timeout: 4000 }).catch(() => null);
    await page.waitForTimeout(2000);
    await page.screenshot({ path: path.join(OUT, "show-me-after-second-375.png") });
    report.showMe.secondFocus = await page.evaluate(focusLabel);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1500);
    report.showMe.afterLastBack = await page.evaluate(focusLabel);
    await page.close();

    // The Edit the text disclosure at 375: closed, opened by tap (fields scroll into view above the bar),
    // the 2-row Title, a 120-character title, and opened from the keyboard (focus on Title), then Tab to Post.
    page = await open(browser, 375, `${P}/forum/drafts?state=flags`);
    const toggle = page.locator("[aria-controls=word-draft-edit]");
    await toggle.scrollIntoViewIfNeeded();
    await settle(page);
    await page.screenshot({ path: path.join(OUT, "edit-closed-375-viewport.png") });
    await toggle.click();
    await page.waitForTimeout(1500);
    report.edit = { expanded: await toggle.getAttribute("aria-expanded"), label: (await toggle.textContent()).trim(), focusAfterTap: await page.evaluate(focusLabel) };
    report.edit.layout = await page.evaluate(() => {
      const r = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom) }; };
      return { title: r("#word-draft-title"), message: r("#word-draft-body"), bar: r("[data-word-actions]"), viewport: window.innerHeight };
    });
    await page.screenshot({ path: path.join(OUT, "edit-open-375-viewport.png") });
    await page.screenshot({ path: path.join(OUT, "edit-open-375-full.png"), fullPage: true });
    report.checks["edit-open-375"] = await page.evaluate(checkInPage);
    const titleControl = page.locator("#word-draft-title").locator("xpath=..");
    await titleControl.screenshot({ path: path.join(OUT, "edit-open-375-title.png") });
    report.edit.titleHeight = await page.locator("#word-draft-title").evaluate((e) => Math.round(e.getBoundingClientRect().height));
    const LONG = "The Word This Week: When the Light Comes Back On, Arise and Shine Where God Has Planted You Each Day (December 13, 2026)";
    await page.locator("#word-draft-title").fill(LONG);
    await page.waitForTimeout(300);
    report.edit.longTitle = { length: LONG.length, height: await page.locator("#word-draft-title").evaluate((e) => Math.round(e.getBoundingClientRect().height)), scrolls: await page.locator("#word-draft-title").evaluate((e) => e.scrollHeight > e.clientHeight) };
    await titleControl.screenshot({ path: path.join(OUT, "edit-open-375-title-120.png") });
    await page.close();

    page = await open(browser, 375, `${P}/forum/drafts?state=flags`);
    await page.locator("[aria-controls=word-draft-edit]").focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1500);
    report.edit.focusAfterKey = await page.evaluate(focusLabel);
    await page.screenshot({ path: path.join(OUT, "edit-open-375-keyboard.png") });
    // Tab from the open Title to Post: each focused control should sit clear of the bar.
    report.edit.tabToPost = [];
    for (let i = 1; i <= 6; i++) {
      await page.keyboard.press("Tab");
      await page.waitForTimeout(500);
      const stop = await page.evaluate(() => {
        const a = document.activeElement.getBoundingClientRect();
        const bar = document.querySelector("[data-word-actions]").getBoundingClientRect();
        const inBar = document.querySelector("[data-word-actions]").contains(document.activeElement);
        return { top: Math.round(a.top), bottom: Math.round(a.bottom), barTop: Math.round(bar.top), clearOfBar: inBar || a.bottom <= bar.top };
      });
      const label = await page.evaluate(focusLabel);
      report.edit.tabToPost.push({ label, ...stop });
      await page.screenshot({ path: path.join(OUT, `edit-open-375-tab-${i}.png`) });
      if (label && label.includes("Post to the forum")) break;
    }
    await page.close();

    // The sticky action bar mid-page at 375 and 768 (above the tab bar), and the sticky actions at 1440.
    report.sticky = {};
    for (const w of [375, 768, 1440]) {
      page = await open(browser, w, `${P}/forum/drafts?state=flags`);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight * 0.45));
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(OUT, `sticky-actions-${w}.png`) });
      report.sticky[w] = await page.evaluate(() => {
        const bar = document.querySelector("[data-word-actions]").getBoundingClientRect();
        const tabs = [...document.querySelectorAll(".fixed.bottom-0")].find((e) => getComputedStyle(e).display !== "none");
        return { barTop: Math.round(bar.top), barBottom: Math.round(bar.bottom), viewport: window.innerHeight, tabBarTop: tabs ? Math.round(tabs.getBoundingClientRect().top) : null };
      });
      await page.close();
    }

    // The Forum, as an admin with one draft waiting.
    for (const w of [375, 1440]) {
      page = await open(browser, w, `${P}/forum?as=admin&drafts=1`);
      await page.screenshot({ path: path.join(OUT, `forum-drafts-waiting-${w}-viewport.png`) });
      const link = page.getByRole("link", { name: "Drafts waiting (1)" });
      report.forumLink = { href: await link.getAttribute("href") };
      await link.locator("xpath=..").screenshot({ path: path.join(OUT, `forum-drafts-waiting-${w}-actions.png`) });
      report.checks[`forum-${w}`] = await page.evaluate(checkInPage);
      if (w === 375) report.contrast.forum = await page.evaluate(measure, [{ label: "Link 'Drafts waiting (1)'", sel: "a", text: "Drafts waiting" }, { label: "Link 'New thread'", sel: "a", text: "New thread" }]);
      await page.close();
    }

    // The posted Word as the live thread it becomes, at 375 and 1440.
    for (const w of [375, 1440]) {
      page = await open(browser, w, `${P}/forum/thread?state=word&as=admin`);
      await page.screenshot({ path: path.join(OUT, `thread-word-posted-${w}-viewport.png`) });
      await page.screenshot({ path: path.join(OUT, `thread-word-posted-${w}-full.png`), fullPage: true });
      report.checks[`thread-word-${w}`] = await page.evaluate(checkInPage);
      await page.close();
    }

    // The three emails: each frame's own HTML, opened alone at a phone and a desktop mail width.
    page = await open(browser, 1440, `${P}/word-email`);
    await page.screenshot({ path: path.join(OUT, "email-preview-page-1440.png"), fullPage: true });
    const emails = await page.evaluate(() => [...document.querySelectorAll("iframe[data-email]")].map((f) => ({ key: f.dataset.email, html: f.getAttribute("srcdoc"), subject: f.parentElement.querySelector("p").textContent.replace(/^Subject:\s*/, "") })));
    await page.close();
    for (const { key, html, subject } of emails) {
      report.emailSubjects[key] = subject;
      for (const w of [375, 600]) {
        const ep = await browser.newPage({ viewport: { width: w, height: 800 }, deviceScaleFactor: 2 });
        await ep.setContent(html, { waitUntil: "load" });
        await ep.screenshot({ path: path.join(OUT, `email-${key}-${w}.png`), fullPage: true });
        report.checks[`email-${key}-${w}`] = await ep.evaluate(checkInPage);
        if (w === 375) report.contrast[`email-${key}`] = await ep.evaluate(measure, EMAIL_TARGETS);
        await ep.close();
      }
      // Dark mode by prefers-color-scheme emulation only: real mail apps may also invert colours themselves.
      const dp = await browser.newPage({ viewport: { width: 375, height: 800 }, deviceScaleFactor: 2, colorScheme: "dark" });
      await dp.setContent(html, { waitUntil: "load" });
      await dp.screenshot({ path: path.join(OUT, `email-${key}-375-dark.png`), fullPage: true });
      report.contrast[`email-${key}-dark`] = await dp.evaluate(measure, EMAIL_TARGETS);
      await dp.close();
    }
  } finally {
    await browser.close();
  }
  fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 2));
  const issues = Object.fromEntries(Object.entries(report.checks).map(([k, v]) => [k, v.length]));
  const flagged = Object.entries(report.checks).filter(([, v]) => v.length);
  process.stdout.write(JSON.stringify({ issues, flagged, tab: report.tab, skipFocus: report.skipFocus, skipFocusVisible: report.skipFocusVisible, showMe: report.showMe, edit: report.edit, skipFootnote: [report.skipFootnote375, report.skipFootnote1440], sticky: report.sticky, subjects: report.emailSubjects }, null, 1) + "\n");
}

// --- Mobile Core Web Vitals on a production build -------------------------------------------
const OBSERVERS = `
  window.__lcp = 0; window.__cls = 0; window.__long = []; window.__inp = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push({ start: e.startTime, duration: e.duration }); }).observe({ type: "longtask", buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) window.__inp.push({ id: e.interactionId, duration: e.duration }); }).observe({ type: "event", buffered: true, durationThreshold: 16 });
`;

async function cwvRun(browser, url, interact) {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: false });
  const page = await ctx.newPage();
  await page.addInitScript(OBSERVERS);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await cdp.send("Network.enable");
  // Fast 4G, as in the earlier packs: 150 ms RTT, 1.6 Mbps down, 750 kbps up.
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  await page.goto(BASE + url, { waitUntil: "load" });
  await page.waitForTimeout(3000);
  const load = await page.evaluate(() => {
    const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0;
    // Total blocking time after first paint, the lab stand-in for INP before anyone interacts.
    const tbt = window.__long.filter((t) => t.start >= fcp).reduce((s, t) => s + Math.max(0, t.duration - 50), 0);
    return { lcp: Math.round(window.__lcp), cls: +window.__cls.toFixed(3), tbt: Math.round(tbt), fcp: Math.round(fcp) };
  });
  let inp = null;
  if (interact) {
    await page.evaluate(() => window.__inp.splice(0));
    await interact(page);
    await page.waitForTimeout(500);
    inp = await page.evaluate(() => { const by = new Map(); for (const e of window.__inp) by.set(e.id, Math.max(by.get(e.id) ?? 0, e.duration)); return Math.round(Math.max(0, ...by.values())); });
  }
  const cls = await page.evaluate(() => +window.__cls.toFixed(3));
  await ctx.close();
  return { ...load, clsAfter: cls, inp };
}

async function cwv() {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const out = [];
  const pages = [
    {
      name: "review (flags): Show me, open the skip question, back out, open Edit the text, type in the title",
      url: `${P}/forum/drafts?state=flags`,
      interact: async (page) => {
        await page.getByRole("button", { name: /^Show me/ }).first().click();
        await page.waitForTimeout(300);
        await page.getByRole("button", { name: "Skip this week" }).click();
        await page.waitForTimeout(300);
        await page.getByRole("button", { name: "Keep the draft" }).click();
        await page.waitForTimeout(300);
        await page.getByRole("button", { name: "Edit the text" }).click();
        await page.waitForTimeout(300);
        await page.locator("#word-draft-title").click();
        await page.keyboard.type(" test", { delay: 60 });
      },
    },
    { name: "review (posted)", url: `${P}/forum/drafts?state=posted` },
    { name: "email preview page", url: `${P}/word-email` },
  ];
  try {
    for (const p of pages) for (let i = 0; i < 3; i++) out.push({ page: p.name, run: i + 1, ...(await cwvRun(browser, p.url, p.interact)) });
  } finally {
    await browser.close();
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, "cwv.json"), JSON.stringify(out, null, 2));
  process.stdout.write(JSON.stringify(out, null, 1) + "\n");
}

(process.env.CWV ? cwv() : evidence()).catch((e) => { process.stderr.write(String(e && e.stack || e) + "\n"); process.exit(1); });
