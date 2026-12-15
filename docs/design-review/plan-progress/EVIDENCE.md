# Plan board progress: evidence pack, round 3

Round 1 captured December 15, 2026 at 581a4ec. Round 2 fixes are at 7524664 and the renders at 9535f73, on branch `feat/portal-plan-progress` (local, not pushed). Status: not yet reviewed. The maker doesn't judge or approve.

## Round 3: segmented bar (Murray's Surprise fix, chosen by Dwayne)
Dwayne chose Murray's route to Surprise 4 over a waiver (December 15, 2026). The single bar is now **10 segments, one per section of Patrick's form**, each lit navy when that section is done, with a 2 px gap in the card's white between them. A lead can see *which* sections are left, not only how many: segment 3 lit and segment 2 empty means Section 2 still needs work. Final plans show all 10 lit. The outline, the words, the semibold rule and the single `progressbar` (name and value text unchanged) are kept as they were.

- Data: the board now gets one done/not-done flag per section (still no draft text on the page), computed by the same test Submit uses.
- What's New copy updated to match: "The Plans page now shows each ministry’s 10 sections as a bar, with each section filled in once it’s done. A plan you’ve saved but not submitted shows as Draft in progress."
- Every render in this folder is re-captured with the segments.
- Screen readers hear which sections are left, matching what the segments show: "1 of 10 sections done. Still to do: sections 2 to 10." (none or all done: the count alone). Murray's lane note, added after his round 3 SHIP.

## Round 2: what changed, per reviewer
| Ask | Who | Done |
|---|---|---|
| Final plans show a full bar ("10 of 10") | Murray | Yes. Final always counts as 10 of 10. Worship row: `final-row-{375,1440}.png` |
| Counts below 10 of 10 in semibold navy; 10 of 10 regular | Murray | Yes. Measured: "0 of 10" weight 600, 17.65:1; "10 of 10" weight 400, 17.06:1 |
| "Draft in progress" gets its own existing tone | Murray | Yes. The existing `gold` badge tone (pale gold tint, navy label, gold rule), on the board, plan page and Home card. "Not started" stays neutral grey; "Late" stays burgundy |
| Track at 3:1 or better | Murray, screen-motion | Yes. 1 px inset navy outline on the track (17.65:1 on the white card); the pale fill stays inside it. Track is now 10 px tall |
| Measure pill text and the grey line | screen-motion | Yes, all above 4.5:1 (table below) |
| Prayer 0 of 10 row at 375 and 1440 | screen-motion | `empty-row-{375,1440}.png` |
| Mobile CWV pass and a Tab-through | screen-motion | Yes (below) |
| Re-render without the Next.js "N" badge | screen-motion | Yes. The dev indicator is hidden by a style tag in the capture script only |
| Home card, plan page pill and What's New entry at 375 and 1440 | canon, Murray | `home-card-*`, `plan-page-pill-*`, `plan-page-*-viewport`, `whats-new-entry-*` |
| Touchpoint map | Murray | Below |
| Real-phone check of /portal/plans | canon | Pending: Dwayne on his iPhone over the local network |
| Surprise waiver decision | canon, Murray | Dwayne's call if Surprise is still 3 after this round |

## Touchpoint map
| Where | What a lead or leader sees | Render |
|---|---|---|
| Plans board `/portal/plans` | Pill (Draft in progress gold / Not started grey / round label / Final navy and gold), the bar, "N of 10 sections done", the saved or submitted line | `board-*`, `draft-row-*`, `empty-row-*`, `final-row-*` |
| The plan's own page | The same pill under the ministry name, in the editor and in the read-only view | `plan-page-pill-*`, `plan-page-*-viewport` |
| Home, "2027 plan" card | Each of my ministries with its pill (no bar: the card is a list of links) | `home-card-*` |
| What's New | One entry pointing to the Plans page | `whats-new-entry-*` |
| Screen readers | One `progressbar` per row, "{Ministry} plan progress", value "N of 10 sections done" | `report.json` bars |

## Piece
A small change to the KCLC staff portal's 2027 Plans board (`/portal/plans`), in the existing design system.

1. **"Draft in progress"** replaces "Not started" in the status pill once a plan has a saved draft but no submission. The same label is used on the plan's own page and on the Home "2027 plan" card.
2. **A segmented progress bar** on every plan: 10 segments, one per section, lit navy when done; empty segments are pale with a navy outline (10 px tall, 2 px gaps, full card width up to 28 rem), with the count in words beneath ("1 of 10 sections done"). Screen readers get one `progressbar` per row, named "{Ministry} plan progress", with the same words as its value text; the visible words are hidden from them to avoid reading twice.
3. **The line under the bar** now reads "Draft saved December 15, 2026, not submitted yet" for a saved draft (was "Not submitted yet").
4. **What’s New entry** (shown only while plans are open to staff): "See how far each plan has come. The Plans page now shows each ministry’s 10 sections as a bar, with each section filled in once it’s done. A plan you’ve saved but not submitted shows as Draft in progress."

A section counts as done when it has at least one answer and nothing Submit needs from it is missing, using the same rules Submit already uses. A Final plan shows a full bar.

## One-page brief
Dwayne filled in Section 1 of the Media plan on December 15, 2026 and the board still said "Not started". He asked for the board to show progress, then: "Can there be a progress bar".

**Insight chain:**
- Leadership uses the board to see who's working on their plan. Why did "Not started" fail?
- Because it said nobody had touched a plan that had real work in it, which makes the writer look behind and leaves leadership chasing the wrong people. Why a bar, not just a label?
- Because the question leadership actually asks in January is "how close is each ministry?", and a row of bars answers it in one glance down the page. Why count sections, not questions?
- Because the plan is Patrick's 10-section form; leads think in sections, and a section is done by the same test Submit uses, so the bar can't say ready when Submit would say no.

**Audience feeling:** "I can see who's moving and who needs a nudge."
**Action:** scan the bars; open the ministry that's behind.
**Constraints:** KCLC tokens (navy, burgundy, gold, white); Georgia display, Carlito body; no motion; Canadian English, no em dashes; draft text never leaves the server (only counts reach the page); the board shows only plans the viewer may already see.

## Idea
**Show how far each ministry has come, in the same ten sections they write in.**

## Renders (this folder, 2x, no dev indicator)
- Board: `board-{375,768,1440}-full.png`, `board-{375,768,1440}-viewport.png`.
- The draft row (Children: Draft in progress, 1 of 10): `draft-row-{375,768,1440}.png`.
- The empty row (Prayer: Not started, 0 of 10): `empty-row-{375,1440}.png`.
- The Final row (Worship: 10 of 10): `final-row-{375,1440}.png`.
- Home card (Prayer with a saved draft, Youth revising): `home-card-{375,1440}.png`.
- Plan page header pill (Kings Kidz, saved draft): `plan-page-pill-{375,1440}.png`, `plan-page-{375,1440}-viewport.png`.
- What's New entry: `whats-new-entry-{375,1440}.png`.
- Keyboard focus mid Tab-through: `tab-focus-1440.png`.

Preview note: the preview board is pinned to January 2027, so Children and Prayer also carry the existing "Late" marker (Initial due January 11 has passed).

## Measurements (`report.json`)
- **Contrast** (WCAG, flattened onto the white card):

| Element | Ratio | Needs |
|---|---|---|
| Lit segment on the card | 17.65:1 | 3:1 |
| Lit segment next to an empty segment's fill | 14.07:1 | 3:1 |
| Empty segment outline on the card | 17.65:1 | 3:1 |
| Empty segment fill on the card (inside the outline) | 1.25:1 | background only |
| "0 of 10 sections done" (semibold navy) | 17.65:1 | 4.5:1 |
| "10 of 10 sections done" (regular) | 17.06:1 | 4.5:1 |
| Pill "Draft in progress" (navy on pale gold) | 10.99:1 | 4.5:1 |
| Pill "Not started" | 6.67:1 | 4.5:1 |
| Pill "Late" | 8.48:1 | 4.5:1 |
| Pill "Final" | 17.65:1 | 4.5:1 |
| Grey submitted line | 7.30:1 | 4.5:1 |

- **Stranded words and overflow:** 0 issues on the board at 375, 768 and 1440, and on Home, the plan page and What's New at 375 and 1440.
- **Screen readers:** six `progressbar` elements (Final included), each named per ministry with value text like "1 of 10 sections done".
- **Keyboard:** Tab from the top of the board at 1440: skip link, header, nav, then each ministry name and its "Enter from Word form" link in order, then back to the top. The bars never take focus (0 of 40 stops).
- **Segment size** at 375: 29 × 10 px, 2 px gap.
- **Mobile CWV** (round 2, single bar; the segments add ten empty divs per row, no script) (production build, 375 px, 4x CPU slowdown, Fast 4G, 3 runs each; preview gates lifted by a temporary patch that was reverted, then rebuilt clean):

| Page | LCP | CLS | INP |
|---|---|---|---|
| Plans board | 992 to 1016 ms | 0 | 24 to 32 ms |
| Home with plan card | 976 to 988 ms | 0 | 24 ms |
| Plan page (editor) | 956 to 960 ms | 0 | 24 to 32 ms |
| What's New | 960 to 968 ms | 0 | 24 ms |

- **Motion:** none. The fill width is set once; no transition.
- **Performance:** the board query now also reads each plan's draft and saved time (12 rows); counts are computed on the server.
- **Tests:** 2,933 passing; typecheck and lint clean.

## Facts and consent
No claims or photos. Preview names and data are fixtures.
