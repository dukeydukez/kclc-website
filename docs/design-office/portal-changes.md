# Design Office evidence pack: KCLC staff portal, "What’s new in the portal"

Status: not yet reviewed. Branch `feat/portal-changelog` (local, not pushed), HEAD 77ffcb9. The maker doesn't judge or approve.

## Piece
A daily-use tool screen inside the staff portal, plus two small touchpoints. Not a campaign.
1. **The page `/portal/changes`**: eyebrow "Staff portal", title "What’s new in the portal", the month's theme line, an "Ask for a feature" button with the line "Tell us what would make the portal easier. If we build it, you’ll see it here." Below, portal changes grouped by day, newest first: a title, one or two sentences, and a "Try it" link where there's a place to go. No credit lines (Dwayne, Dec 14: "There doesn't need to be any credit. Just a staff portal update.")
2. **Nav**: a "What’s new" link, last in the sidebar and in the More sheet on phones, with a new sparkle icon and the existing gold unread dot when there's an entry newer than your last visit.
3. **Home card**: when an unseen entry exists, the "New since your last visit" card leads with a row labelled "Portal" whose link is the newest entry's title.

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
No new idea. The round carries Phase 1's passed idea sentence:

**Frame every staff task with the month's theme, so planning reads as part of the year Kingsway set together.**

This page adds: the portal itself is built together. Staff ask, Dwayne builds, the page shows it. The theme line sits under the title as on Forum.

| Touchpoint | How it carries the idea, or why it doesn't | Render |
|---|---|---|
| Changes page | Forum's header pattern and theme line; Ask for a feature button in the header's action slot | `changes-populated-*`, `changes-empty-*` |
| Nav link and dot | Shell furniture, no theme. The dot reuses the existing rules (gold on navy, gold-deep on white) with sr-only ", new items" | `nav-dot-changes-only-*`, `nav-dot-sidebar-navy-1440-crop`, `nav-dot-more-sheet-white-375`, `icon-changes-real-size`, `icon-changes-4x` |
| Home card Portal row | Same row style as the card's other items, burgundy eyebrow "Portal" | `home-whatsnew-portal-*` |

## Renders and machine checks
All renders, contrast and widow data are in `docs/design-review/changes/` (`EVIDENCE.md`, 16 screenshots at 375, 768 and 1440, `widow-check.json`, `contrast.json`). Script: `scripts/design-review-changes.cjs`.
- Contrast: body text 7.30:1; gold dot on navy 9.50:1; gold-deep dot on white 4.07:1.
- Stranded words: one flag. The empty state at 375 leaves "live." alone on the last line of "Changes to the portal will be listed here as they go live." None on headings or the ten entry titles.
- Dev-server proof: 200 on the four preview routes; 307 to sign-in on signed-out `/portal/changes`.

## Facts and consent
Every entry was fact-checked against the source by a reviewer (three corrected before this pack). No photos of people; preview avatars are the existing fixtures. Captions: no video.
