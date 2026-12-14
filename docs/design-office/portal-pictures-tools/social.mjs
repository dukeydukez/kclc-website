// Supplementary captures and measures for the profile pictures round (kept here from the
// maker's scratch folder in Design Office round 1's fix wave): Follow Kingsway in the shell and
// the More sheet, the short-window sidebar, the meta line's dots and the Updates channel link's
// focus ring, and the person page's broken-picture note.
// Fix wave changes: link names end "(opens in a new tab)"; the sidebar's middle scrolls, not the
// aside; the Updates focus capture runs under reduced motion (the focus scroll is instant) and
// measures the focused link against the tab bar (bottom at least 16px above its top at 390).
// Usage: node social.mjs <baseUrl> <outDir>
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire("/Users/dwayneholness/Corex-AI-System/10_Active_Clients/kclc/kclc-website/package.json");
const { chromium } = require("@playwright/test");
const [base, dir] = process.argv.slice(2);
const b = await chromium.launch();
const out = {};

// 1. Signed-in shell at 1440: sidebar row, focus on the first social link.
{
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto(base + "/portal/preview", { waitUntil: "networkidle" });
  await p.screenshot({ path: `${dir}/social-shell-1440-fold.png` });
  const ig = p.locator("aside").getByRole("link", { name: /^Kingsway on Instagram/ });
  await ig.focus(); await p.keyboard.press("Shift+Tab"); await p.keyboard.press("Tab");
  await p.screenshot({ path: `${dir}/social-shell-1440-focus.png` });
  out.shell1440 = await p.evaluate(() => {
    const a = document.querySelector("aside"); const e = a.getBoundingClientRect(); const mid = a.querySelector(":scope > .overflow-y-auto");
    const links = [...a.querySelectorAll("a[aria-label^='Kingsway on']")].map((l) => { const r = l.getBoundingClientRect(); return `${l.getAttribute("aria-label")} ${r.width}x${r.height} left ${Math.round(r.left - e.left)}`; });
    const f = document.activeElement; const cs = getComputedStyle(f);
    const list = a.querySelector("ul[aria-labelledby]");
    return { asideHeight: a.scrollHeight, viewport: innerHeight, middleScrolls: mid.scrollHeight > mid.clientHeight, links, focused: f.getAttribute("aria-label"), ring: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor} offset ${cs.outlineOffset}`, listName: document.getElementById(list.getAttribute("aria-labelledby")).textContent };
  });
  await p.close();
}
// 2. Short window 1440x600: My account and Sign out pinned in view; only the middle scrolls.
{
  const p = await b.newPage({ viewport: { width: 1440, height: 600 } });
  await p.goto(base + "/portal/preview", { waitUntil: "networkidle" });
  await p.screenshot({ path: `${dir}/social-short-1440x600-top.png` });
  out.shortTop = await p.evaluate(() => {
    const a = document.querySelector("aside"); const so = [...a.querySelectorAll("button")].find((x) => /sign out/i.test(x.textContent));
    const acct = [...a.querySelectorAll("a")].find((x) => x.textContent.trim() === "My account");
    const r = so.getBoundingClientRect(); const q = acct.getBoundingClientRect();
    return { signOutInView: r.top >= 0 && r.bottom <= innerHeight, signOutBottomGap: Math.round(innerHeight - r.bottom), myAccountInView: q.top >= 0 && q.bottom <= innerHeight };
  });
  // Scroll the middle to its end and focus the last social link.
  const yt = p.locator("aside").getByRole("link", { name: /^Kingsway on YouTube/ });
  await yt.focus();
  await p.screenshot({ path: `${dir}/social-short-1440x600-bottom-focus.png` });
  out.short = await p.evaluate(() => {
    const m = document.querySelector("aside > .overflow-y-auto"); const e = m.getBoundingClientRect(); const f = document.activeElement.getBoundingClientRect();
    return { scrollHeight: m.scrollHeight, clientHeight: m.clientHeight, scrollTop: Math.round(m.scrollTop), focusedBottomGap: Math.round(e.bottom - f.bottom), focusedLeftGap: Math.round(f.left - e.left), sideways: m.scrollWidth > m.clientWidth };
  });
  await p.close();
}
// 3. More sheet open at 390.
{
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  await p.goto(base + "/portal/preview", { waitUntil: "networkidle" });
  await p.getByRole("button", { name: "More" }).click();
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${dir}/social-more-390-open.png` });
  const yt = p.getByRole("region", { name: "More sections" }).getByRole("link", { name: /^Kingsway on YouTube/ });
  await yt.focus(); await p.keyboard.press("Shift+Tab"); await p.keyboard.press("Tab");
  await p.screenshot({ path: `${dir}/social-more-390-focus.png` });
  out.more390 = await p.evaluate(() => {
    const s = document.querySelector("[aria-label='More sections']");
    const links = [...s.querySelectorAll("a[aria-label^='Kingsway on']")].map((l) => { const r = l.getBoundingClientRect(); return `${r.width}x${r.height}`; });
    const f = document.activeElement; const cs = getComputedStyle(f);
    const list = s.querySelector("ul[aria-labelledby]");
    return { links, focused: f.getAttribute("aria-label"), ring: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor} offset ${cs.outlineOffset}`, listName: document.getElementById(list.getAttribute("aria-labelledby")).textContent };
  });
  await p.close();
}
// 4. MetaLine: dot glyph clearance and the PostCard channel link ring.
for (const [r, w] of [["/portal/preview/forum/thread", 390], ["/portal/preview/forum", 390], ["/portal/preview/updates", 390], ["/portal/preview/updates", 1440]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, reducedMotion: "reduce" });
  const p = await ctx.newPage();
  await p.goto(base + r, { waitUntil: "networkidle" });
  const m = await p.evaluate(() => {
    const gaps = []; let startDots = 0, clipped = 0, endDots = 0;
    for (const part of document.querySelectorAll("[data-meta-part]")) {
      const dot = part.firstElementChild; const txt = part.querySelector("[data-meta-text]");
      const g = document.createRange(); g.selectNodeContents(dot); const gr = g.getBoundingClientRect();
      const t = document.createRange(); t.selectNodeContents(txt); const tr = t.getClientRects()[0];
      gaps.push(+(tr.left - gr.right).toFixed(1));
      const box = part.closest("p").firstElementChild.getBoundingClientRect();
      if (gr.right <= box.left + 0.5) clipped++;
    }
    return { parts: gaps.length, glyphToText: [Math.min(...gaps), Math.max(...gaps)], dotsClippedAtLineStart: clipped };
  });
  if (r.includes("updates")) {
    const ch = p.locator("[data-meta-text] a").first();
    if (await ch.count()) {
      await ch.focus(); await p.keyboard.press("Shift+Tab"); await p.keyboard.press("Tab");
      m.channel = await p.evaluate(() => {
        const f = document.activeElement; const r = f.getBoundingClientRect(); const clip = f.closest(".overflow-hidden").getBoundingClientRect();
        const cs = getComputedStyle(f); const pad = parseFloat(cs.outlineWidth) + parseFloat(cs.outlineOffset);
        const bar = document.querySelector("nav[aria-label='Portal'].fixed");
        const barTop = bar && getComputedStyle(bar).display !== "none" ? Math.round(bar.getBoundingClientRect().top) : null;
        return { text: f.textContent, ring: `${cs.outlineStyle} ${cs.outlineWidth} offset ${cs.outlineOffset}`, ringInsideClip: r.left - pad >= clip.left - 0.5 && r.right + pad <= clip.right + 0.5 && r.top - pad >= clip.top - 0.5 && r.bottom + pad <= clip.bottom + 0.5, bottom: Math.round(r.bottom), tabBarTop: barTop, clearanceAboveTabBar: barTop == null ? null : Math.round(barTop - r.bottom), clearsBy16: barTop == null ? null : barTop - r.bottom >= 16 };
      });
      // The whole viewport, so the tab bar and the focused link are in one frame.
      await p.screenshot({ path: `${dir}/meta-channel-focus-${w}.png` });
    }
    // Every Tab stop down the page, not just the first link: the tightest gap above the tab bar.
    if (w === 390) {
      await p.evaluate(() => { window.scrollTo(0, 0); document.activeElement?.blur(); });
      const gaps = [];
      for (let i = 0; i < 80; i++) {
        await p.keyboard.press("Tab");
        const g = await p.evaluate(() => {
          const f = document.activeElement; if (!f || f === document.body) return null;
          const bar = document.querySelector("nav[aria-label='Portal'].fixed");
          if (!bar || bar.contains(f)) return null;
          const r = f.getBoundingClientRect(); return { name: (f.getAttribute("aria-label") || f.textContent).trim().slice(0, 40), gap: Math.round(bar.getBoundingClientRect().top - r.bottom) };
        });
        if (g) gaps.push(g);
      }
      const worst = gaps.reduce((a, c) => (c.gap < a.gap ? c : a), { gap: Infinity });
      m.tabWalk = { stops: gaps.length, worst, under16: gaps.filter((g) => g.gap < 16).map((g) => `${g.name} ${g.gap}`) };
    }
  }
  out[`meta ${r} ${w}`] = m;
  await ctx.close();
}
// 5. Broken-picture note: role=status, column width.
for (const w of [390, 1440]) {
  const p = await b.newPage({ viewport: { width: w, height: 900 } });
  await p.goto(base + "/portal/preview/admin/person?state=broken", { waitUntil: "networkidle" });
  const note = () => { const n = document.querySelector("[id$='-picture-note']"); const col = n.parentElement; const pic = col.previousElementSibling; return { role: n.getAttribute("role"), text: n.textContent, display: getComputedStyle(n).display, firstInTextColumn: col.firstElementChild === n, pictureColumn: Math.round(pic.getBoundingClientRect().width), gap: Math.round(col.getBoundingClientRect().left - pic.getBoundingClientRect().right), consent: [...col.querySelectorAll("p")].map((x) => x.textContent).find((t) => /only with/.test(t)) ?? null }; };
  out[`broken ${w}`] = await p.evaluate(note);
  await p.goto(base + "/portal/preview/admin/person", { waitUntil: "networkidle" });
  out[`ok ${w}`] = await p.evaluate(note);
  out[`ok ${w}`].faces = await p.evaluate(() => document.querySelectorAll("main img, #portal-content img").length);
  await p.close();
}
fs.writeFileSync(`${dir}/../pictures-social.json`, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
await b.close();
