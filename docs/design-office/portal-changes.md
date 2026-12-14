# Design Office evidence pack: KCLC staff portal, "What’s new in the portal"

Status: not yet reviewed (round 3). Round 2 fix (Fix B, approved by Dwayne Dec 14) in cfeafc8. Branch `feat/portal-changelog` (local, not pushed). Round 1 fixes in 7f98be8, fa19357, 4e2416a and the Try it width fix. The maker doesn't judge or approve.

## Piece
A daily-use tool screen inside the staff portal, plus two small touchpoints. Not a campaign.
1. **The page `/portal/changes`**: eyebrow "Portal updates", title "What’s new in the portal", the month's theme line, an "Ask for a feature" button with the line "Tell us what would make the portal easier. When we build it, it shows up here." Below, portal changes grouped by day, newest first: a title, one or two sentences, and a "Try it" link where there's a place to go. No credit lines (Dwayne, Dec 14: "There doesn't need to be any credit. Just a staff portal update.")
2. **Nav**: a "What’s new" link, last in the sidebar and in the More sheet on phones, with a new megaphone icon and the existing gold unread dot when there's an entry newer than your last visit.
3. **Home card**: when an unseen entry exists, the "New since your last visit" card leads with a row labelled "New in the portal" whose link is the newest entry's title.

## One-page brief
About 60 approved KCLC staff use the portal, mostly on phones, a few times a week. Dwayne builds features when staff ask for them, and wants them to see their ask land.

**Insight chain:**
- Staff don't ask for portal features. Why?
- Because nothing they asked for before visibly came back to them. Why does that matter?
- Because if a request seems to vanish, asking feels like a favour you're imposing, not a way to shape the tool. Why?
- Because in church culture people offer feedback in person to someone they trust; a tool only earns the same trust when it shows it listened.

So the page has to read like a short, dated record of "you asked, it's here", with the next ask one tap away.

**Audience feeling:** the portal is being looked after, and my idea could be next.
**Action:** try the new thing, or tap "Ask for a feature".
**Constraints:** KCLC tokens only (navy, gold, gold-deep, burgundy, offwhite, subtext); Georgia display and Carlito/Calibri body; tap targets of at least 44px; no `transition-all`; Canadian English, curly apostrophes, no em dashes; KJV for scripture (none here). Entries are code, written at release time; separate from church Updates on purpose (Updates stays church and ministry news).

## Idea
**The portal answers back: what staff ask for comes back to them as a dated line on one page, with the next ask one tap away.**

It sits inside Phase 1's frame (every staff task carries the month's theme): the theme line stays under the title as on Forum. Round 1 noted the pack had carried Phase 1's sentence instead of this page's own; this is the page's own.

| Touchpoint | How it carries the idea, or why it doesn't | Render |
|---|---|---|
| Changes page | Forum's header pattern and theme line; Ask for a feature button in the header's action slot | `changes-populated-*`, `changes-empty-*` |
| Nav link and dot | Shell furniture, no theme. The dot reuses the existing rules (gold on navy, gold-deep on white) with sr-only ", new items" | `nav-dot-changes-only-*`, `nav-dot-sidebar-navy-1440-crop`, `nav-dot-more-sheet-white-375`, `icon-changes-real-size`, `icon-changes-4x` |
| Home card Portal row | Same row style as the card's other items, burgundy eyebrow "New in the portal" | `home-whatsnew-portal-*` |

## Renders and machine checks
All renders, contrast, widow and keyboard data are in `docs/design-review/changes/` (`EVIDENCE.md`, re-shot for round 2; `widow-check.json`, `contrast.json`). Script: `scripts/design-review-changes.cjs`.
- Stranded words: zero flags.
- Contrast: every measured element is listed by name in `contrast.json` (body, titles, button label, nav labels on navy, tab bar, Home eyebrow, ask line, dots).
- Keyboard: tab-through recorded with focus screenshots; every stop shows a 2 px ring; "Try it" links measure 44 x 44.
- Not in this round, on the pre-launch list: signed-in Core Web Vitals, and Dwayne's real-phone check.
- Fix B (Dwayne chose it Dec 14): under each day heading, one subtext line counting entries that began as staff asks, e.g. "3 of these began as staff ideas." No names, never points at one entry. Dec 14 counts clickable web addresses, super admin edits, and this page itself (a new entry, time set at release). Contrast 6.67:1.

## Facts and consent
Every entry was fact-checked against the source by a reviewer (three corrected before this pack). No photos of people; preview avatars are the existing fixtures. Captions: no video.
