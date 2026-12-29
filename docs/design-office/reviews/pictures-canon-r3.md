# Design Office: canon review, round 3. KCLC portal pictures (HEAD 58ef7d4)

Reviewer: canon standards (fresh, not the maker). This is a spot-check of the round 2 scope. I opened the six renders myself and read `pictures-measure-harness.json`. I also measured the avatar boxes again from the PNG pixels, using a bounding box against the row background.

## Verdict block

BLOCK 1 to 5: all pass. This wave didn't touch the idea.

- #29 FAIL (evidence): the phone log still isn't in the pack ("Still open"). Per the round 2 ruling, this is an **open condition on the stamp, not a return to the maker**. Dwayne clears it by logging an iPhone (Safari) and Android (Chrome) check before the Dec 28 pilot.

Pass: 1–25, 27, 30. N/A: 26, 28.
Close pass on #17: Grace's picture measures 30x30 in pixels at 1280, 1300 and 1440. It's square, and the lighter edge of the dotted SVG blends into the white row. The DOM box is 32x32.
Close pass on #12: the hero consent is still verbal only (Dwayne, Dec 14).

Scores: Idea 4 · Ownable 4 · Copy 4 · Surprise 4 · Craft 4

**SHIP on the maker's side**, with #29 as an open condition on the stamp. LEDGER gets the `Design Office: SHIP` line only after Dwayne logs the phone check.

## Round 2 defects

| # | Result | Evidence |
|---|---|---|
| A, People ovals | **Fixed** | JSON shapes: 8 of 8 at 32x32 at 390, 1280, 1300 and 1440. In pixels: Bo, Keisha and Samuel are 32x32, and Grace is 30x30 (square) beside her two-line name |
| B, Forum former member | **Fixed** | The grey circle is 32x32 in pixels at 1440. Title x is 380 for all five threads at 1440 and 80 for all five at 390 |
| C, "(you)" stranded | **Fixed** | "Youth Pastor · You" sits on the role line at 1280, 1300, 1440 and in the 390 card. No indent, no stray line |

No new defects in scope. The tab bar halfway down the full-page 390 shots is a fixed element caught by the full-page capture, not a layout fault.
