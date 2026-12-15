# Plan board progress: evidence pack, round 1

Captured December 15, 2026 on branch `feat/portal-plan-progress` (581a4ec, local, not pushed). Status: not yet reviewed. The maker doesn't judge or approve.

## Piece
A small change to the KCLC staff portal's 2027 Plans board (`/portal/plans`), in the existing design system.

1. **"Draft in progress"** replaces "Not started" in the status pill once a plan has a saved draft but no submission. The same label is used on the plan's own page and on the Home "2027 plan" card.
2. **A progress bar** on every plan that isn't Final: a navy fill on a pale navy track (8 px tall, full card width up to 28 rem), with the count in words beneath ("1 of 10 sections done"). Screen readers get one `progressbar` per row, named "{Ministry} plan progress", with the same words as its value text; the visible words are hidden from them to avoid reading twice.
3. **The line under the bar** now reads "Draft saved December 15, 2026, not submitted yet" for a saved draft (was "Not submitted yet").
4. **What’s New entry** (shown only while plans are open to staff): "See how far each plan has come. The Plans page now shows a bar for each ministry with how many of the 10 sections are done. A plan you’ve saved but not submitted shows as Draft in progress."

A section counts as done when it has at least one answer and nothing Submit needs from it is missing, using the same rules Submit already uses. Final plans show no bar.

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

## Renders (this folder, 2x)
- Board: `board-{375,768,1440}-full.png`, `board-{375,768,1440}-viewport.png`.
- The draft row (Children: Draft in progress, 1 of 10): `draft-row-{375,768,1440}.png`.

Preview note: the preview board is pinned to January 2027, so Children and Prayer also carry the existing "Late" marker (Initial due January 11 has passed). The red "N" bubble is the Next.js dev indicator.

## Measurements (`report.json`)
- **Contrast:** bar fill on its track 14.07:1 (WCAG 1.4.11 needs 3:1 for the part that carries meaning); count words 17.06:1. The empty track on the white card is 1.25:1: it's a background, and "0 of 10 sections done" always states the value in words.
- **Stranded words and overflow:** 0 issues at 375, 768 and 1440.
- **Screen readers:** five `progressbar` elements, each named per ministry with value text like "1 of 10 sections done".
- **Motion:** none. The fill width is set once; no transition.
- **Performance:** the board query now also reads each plan's draft and saved time (12 rows); counts are computed on the server.

## Facts and consent
No claims or photos. Preview names and data are fixtures.
