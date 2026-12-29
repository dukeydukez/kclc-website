# Design Office: canon review, round 2. KCLC staff portal Phase 2 (HEAD 1b825fe)

Reviewer: the same canon reviewer as round 1. Standard: canon.md. I read the pack's "Design Office round 1: fix wave 1" section and the new Strands column. I looked at these renders myself: forum list 390, both digests (staff 390, leadership 600), plans as lead and with no form at 1440, offboard 1440, admin Ministries 390, and new thread 390 and 1440 (fold and full page). I also read `FormattingHelp.tsx` and `digest/template.ts`.

## Verdict (canon format)

**BLOCK (1 to 5): none failed.** The pack now quotes Phase 1's passed idea sentence, and the theme line now runs on forum and plans, not only home. That strengthens #2 and #3.

**Fails:**
- #21 FAIL: in `digest-staff.html` at 390, the key date reads "Sunday, March 21, 2027: Palm / Sunday (blackout)". The day's name splits across two lines. It's the same class of defect as Phase 1's "Isaiah / 43:19", and the pack flags it itself.

Pass: 1–20, 22–25, 27, 28, 30. N/A: 26. Open condition: #29.

Scores: Idea 4 · Ownable 4 · Copy 4 · Surprise 4 · **Craft 3**

**Verdict: REVISE, one fix plus one capture.** No re-run of the full review is needed. A spot-check of the two items below can turn this to SHIP.

**Unreviewed:** `/events` (Task 10) and the admin digest preview (Task 8).

## Round 1 defects: status

| # | Q | Status | Evidence I checked |
|---|---|---|---|
| D1 | 21 | **Fixed** | `preview-forum-390-fold.png`: each line now opens "· 7 replies", "· Started December 11, 2026", "· Last activity…". No count leaves its noun, no date splits, and Strands are 0. A leading "·" is the fix I specified, and it reads as a list of parts. |
| D2 | 21 | **Fixed** | Same MetaLine. Strands are 0 on every thread state at 390. |
| D3 | 21 | **Mostly fixed** | Event labels move as a unit ("· Youth · Manifest Growth"), and "week of / March 15, 2027" keeps the date whole. Residue: "Palm / Sunday", see R1. |
| D4 | 20 | **Fixed** | `preview-admin-offboard-1440-fold.png`: the hint wraps at about 56ch, about 70 characters a line. |
| D5 | 17 | **Fixed** | `preview-plans-as-lead-1440-fold.png`: on Prayer, Save sits right after Status. On Youth, "Open" and Save sit after the file select, and the file now shows once. |
| D6 | 27 | **Fixed** | Both digests open on "Kingsway" in Georgia white over "STAFF PORTAL" in tracked gold caps, with the gold rule kept. That's the sidebar lockup, and it's one template for every portal email. The ruling set 20px, not the 22px I asked for, and I accept 20. |
| D7 | 27 | **Fixed** | `preview-admin-ministries-390-fold.png`: inputs and "Add ministry" are on the 44px scale, and "Add ministry" is now navy. The sub-nav is a clean 3 + 3 grid, so "Audit log" no longer sits alone. Turning every admin primary navy is right: one primary colour across the system, and gold stays a signal on navy. |
| Process | n/a | **Done** | The Strands column is back. It caught "Up to 5 / files a post", and the maker fixed it in 97277ce. |

## Controller ruling: the Markdown hint, judged as built

The closed state passes (#13, #14). "Leave a blank line between paragraphs. Start a line with a dash for a list." is plain speech, and "Formatting help" is a 44px row that stays out of the way. The code (`FormattingHelp.tsx`) is right in principle. Each sample sits in a monospace chip, followed by "gives" and the result shown in its own style: **bold**, *italic*. **No render shows the disclosure open,** so I haven't seen the chips at real size. Capture it (R2).

## Still to do

| # | Q | Route | Width | Defect | Exact fix |
|---|---|---|---|---|---|
| R1 | 21 | `digest-staff.html`, `digest-leadership.html` (`digest/template.ts` lines 44 and 95) | 390 | "Palm / Sunday (blackout)": the label breaks inside the name. | Wrap the label in its own nowrap unit: `<span style="white-space:nowrap">${escapeHtml(k.label)}&nbsp;(blackout)</span>`, with the `&nbsp;(blackout)` part only when `isBlackout`. Key date labels are short names, so this can't overflow 390. Add a template test with a two-word label. |
| R2 | 13 and 29 (evidence) | `/portal/preview/forum/new?category=prayer-and-needs` with "Formatting help" open | 390 and 1440 | The open state has no capture. | Add an open-disclosure capture (click the summary, then capture the fold) at both widths, and include it in the strands measure. |

## Notes (not defects)
- New thread at 1440: the hint wraps "…dash for / a list." inside its measure. It's two words and not a widow by the check, so leave it.
- The admin sub-nav and "Skip to content" still use the browser's default blue focus ring (from the pack's keyboard walk). It's Phase 1 code, it passes 3:1, and it belongs to screen-motion's lane. Making it the navy ring would finish the system, but canon doesn't hold the ship for it.

## Open conditions (unchanged; don't block SHIP, must close before the pilot)
**#29:** Phase 1's iPhone Safari check, plus a real test digest sent to Gmail on iPhone and Outlook on Windows, with screenshots in the pack. That also proves the Georgia band and the Calibri-to-Arial fallback in real clients. Also still open: the KJV verses (content) and the Lighthouse rerun on the Vercel preview.

LEDGER stamp: none yet. Once R1 and R2 pass a spot-check: `Design Office: SHIP (canon, phase 2, r2 spot-check, <HEAD>)`.
