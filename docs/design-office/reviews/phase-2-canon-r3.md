# Design Office: canon spot-check, round 3. KCLC staff portal Phase 2 (HEAD a87eba9)

Reviewer: the same canon reviewer as rounds 1 and 2. Scope: R1, R2 and the ruling that changed the meta lines, checked against #21 and #27. I read the pack's "Design Office round 2: fix wave 2" section. I looked at these renders myself: `preview-forum-390-fold.png`, `digest-staff-390.png` (full page), and `state-formatting-help-open-390-fold.png` and `-1440-fold.png`. The renders are from 4b26935. a87eba9 only removes an unused test import, so they stand for HEAD.

## Verdict

**SHIP.** Every GATE and BLOCK question passes, and Craft comes back to 4.

Pass: 1–25, 27, 28, 30. N/A: 26. Open condition: #29.

Scores: Idea 4 · Ownable 4 · Copy 4 · Surprise 4 · Craft 4

## Round 2 items

| Item | Status | Evidence |
|---|---|---|
| R1, "Palm / Sunday" (#21) | **Fixed** | `digest-staff-390.png`: "Sunday, March 21, 2027:" over "Palm Sunday (blackout)". The name stays whole, and the line breaks at the colon, a natural pause. |
| R2, "Formatting help" open | **Captured, passes** | At 390 and 1440, each chip is monospace on off-white with a silver ring, followed by "gives" and the result in its own style (**bold**, *italic*). It reads as examples, not stray asterisks. The longest row, `[link text](https://…)` gives a link, fits on one line at 390. No overflow, and 0 strands. |

## The meta-line ruling against #21 and #27

- **#21 passes.** Forum list at 390: "General · Elena Rossiter" over "7 replies · Last activity December 12, 2026". No line starts or ends on "·", no count leaves its noun, and no date splits. Digest at 390: each event's date and time sit on line 1, its labels ("Youth · Manifest Growth") on line 2, and every label is one nowrap unit. This is cleaner than my leading-dot fix, and it strands nothing.
- **#27 passes.** The forum list and the digest now share one rule: who or what on the first line, details or labels on the second, with "·" only between parts on the same line. The thread page keeps its one-line meta and still shows the start date, so dropping "Started" from the list loses nothing.

## Note (not a defect)
At 390 the digest's update title "Games night needs four staff on / Saturday" leaves one word on its last line. It's user-written title text in an email, where `text-wrap` support can't be relied on, so it's the same case as Phase 1's "a year of Consecration" fixture prose. Hand-protecting one fixture title gains nothing, so leave it.

## Open conditions (don't block SHIP, must close before the pilot)
1. **#29, real medium:** Phase 1's iPhone Safari check, plus a real test digest sent to Gmail on iPhone and Outlook on Windows, with screenshots logged in the pack.
2. **KJV verses** for the monthly themes (client content).
3. **Lighthouse rerun** on the Vercel preview.

## Not covered by this SHIP
`/events` (Task 10) and the admin digest preview (Task 8) have no captures, so they need their own review before they ship.

LEDGER stamp: `Design Office: SHIP (canon, phase 2, r3 spot-check, a87eba9)`. The open conditions above must be logged before the Dec 28 pilot.
