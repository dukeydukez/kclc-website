# Design Office spot-check, round 3: screen and motion standard, KCLC staff portal Phase 2 (HEAD a87eba9)

I'm the reviewer from rounds 1 and 2. This spot-check asks two things:
- Did fix wave 2 close my three round 2 minors?
- Did it break anything on this standard?

## What I checked

**Raw files I opened:**
- the pack's "Design Office round 2: fix wave 2" section;
- `phase-2-keywalk.json`, every route at both widths;
- the `39c9de9` diff (`PortalShell.tsx`, `AdminFrame.tsx`, `globals.css`).

**Render I opened:** `preview-forum-390-fold.png`, to see the new two-line meta and the theme line.

**Unreviewed (still pending):**
- `/events` (Task 10);
- the admin digest preview (Task 8).

## My round 2 minors

| # | Status | Evidence |
|---|---|---|
| 1 Default blue focus ring | Fixed | The JSON shows only two rings across 329 stops: navy 2 px and gold 2 px. The skip link is gold on navy at 9.5:1, and the AdminNav links carry `focus-visible:outline-navy`. |
| 2 5 px clearance on new thread | Fixed | The new-thread walk at 390 now reads 16 px. Every 390 walk's least clearance is 16 px, with 0 stops hidden under the bar. |
| 3 No walk at 1440 | Fixed | Forum (22 stops), thread `?as=admin` (28) and admin Ministries (53) at 1440. Every walk leaves the document with no trap and no stop missing an indicator. The lowest ring contrast is 9.5:1. |

## The maker's two questions

**1. The nudge runs on pointer focus too. Does it pass #19?**

Yes, it passes. Here's what the code does:
- `scrollBy({ top })` inherits the page's `scroll-behavior: smooth`.
- Under `prefers-reduced-motion: reduce`, the global rule forces `scroll-behavior: auto`, so the nudge becomes an instant jump.
- It only fires below lg, and only when a focused control's bottom sits inside the 16 px band above the bar.
- The move is the gap to that band, capped so a tall control's top never goes under the header. The test case is 11 px.

So it's one short scroll, started by the user, that never repeats. It doesn't flash, and it honours reduced motion.

On touch it does no more than the browser already does when it scrolls a tapped field clear of the keyboard. Tying it to `:focus-visible` would drop the clearance for touch users, which is the case it exists for. Accepted as built.

**2. At 1440, "Edit details" and "Remove" scroll in flush with the viewport's bottom edge (0 px).**

Accepted. There's no tab bar at that width, so nothing obscures them: both are fully visible with their 2 px ring, and that meets WCAG 2.4.11.

One optional comfort fix, not a defect: add `scroll-padding-bottom: 1rem` at lg and up, so tabbed controls land 16 px off the edge, the way they do at 390.

## Did wave 2 break anything on this standard?

No.
- **Measures:** the recapture at 4b26935 shows 0 overflow, 0 clipped, 0 widows, 0 strands and 0 tap targets under 44 at 390, across 76 renders.
- **Forum at 390:** the two-line meta reads cleanly and the theme line sits under the h1.
- **e2e:** 123 passed and 0 failed, with per-route floors and the tighter scrim test (as reported).
- **Lighthouse:** not rerun. The only runtime change is one focus listener and some class names, so the round 2 lab results stand. The Vercel rerun was already a condition.

## Verdict

**BLOCK items: none failed.**
- **#17 PASS.** The lowest focus ring is now 9.5:1. Text is unchanged from round 2.
- **#19 PASS.** The nudge is covered above.

**Passes:** #14, #15, #16, #17, #19 and #20 (lab). Q1 to 13 and Q18 are N/A.

**Scores:** Idea 4 · Ownable 4 · Copy 4 · Surprise 4 · Craft 4

**Verdict: SHIP. My round 2 SHIP stands.**

**Open defects:** none. The lg `scroll-padding-bottom` above is optional.

**Open conditions before the pilot (unchanged):**
- Lighthouse on the Vercel preview;
- a real-phone check;
- a real inbox test: Gmail on iPhone, Outlook on Windows;
- KJV verses.
