# Screen and motion review, round 1: "What’s new in the portal"

Reviewer: fresh standards reviewer (not the maker). Piece: page `/portal/changes`, nav link with unread dot, Home card Portal row. Screen only, no video. Evidence read: portal-changes.md, EVIDENCE.md, contrast.json, widow-check.json, 375 and 1440 populated renders, More sheet render, Home card render, ChangesScreen.tsx, PortalShell.tsx, NavIcon.tsx.

## BLOCK questions
- #4 [BLOCK] N/A: no Meta/TikTok placement; in-app screen.
- #17 [BLOCK] PASS: measured on the live cascade. Body 7.30:1, title 17.65:1, h1 16.13:1, eyebrow 9.72:1, gold dot on navy 9.50:1, gold-deep dot on white 4.07:1 (graphic, needs 3:1). Close call: white label on navy "Ask for a feature" button, nav labels (white/80 on navy) and the Home card "Portal" eyebrow were not in contrast.json. By token values all clear 4.5:1, but they are not measured.
- #18 [BLOCK] N/A: no video, no captions.
- #19 [BLOCK] PASS: no flashing content. Motion is limited to 200ms transform/opacity on nav indicators with `motion-reduce:transition-none`; renders captured with reduced motion on; code notes a reduced-motion test pins smooth scroll to auto. No BLOCK failures.

## Every other question
| # | Result | Evidence |
|---|---|---|
| 1 | N/A | Not social/film opener |
| 2 | N/A | No video |
| 3 | N/A | Not paid social |
| 5 | N/A | Not social crops |
| 6 | N/A | Not posted to a social platform |
| 7 | PASS | Only motion is nav indicator, 200ms, one easing token (`ease-standard`), reduced-motion safe |
| 8 | N/A | No timed text |
| 9 | N/A | Not a brand film |
| 10 | N/A | No loop |
| 11 | N/A | Not deck/carousel |
| 12 | N/A | Not deck/data graphic (headings are specific anyway) |
| 13 | PASS | One ask on the page, "Ask for a feature", with the line under it. "Try it" links are entry content, not competing asks |
| 14 | PASS | 375 render: eyebrow "Staff portal", title, theme line, one button within the first screen |
| 15 | PASS | Navy, gold, gold-deep, burgundy, offwhite, subtext, Georgia display, `tracking-eyebrow` token. No stray hex values seen |
| 16 | PASS (close) | Theme line, burgundy/navy, Kingsway shield and "Staff portal" tie it to KCLC. The entry cards themselves are generic changelog |
| 17 | PASS | see above |
| 20 | FAIL | No Core Web Vitals run on a mid-range phone in the evidence, and no recorded tab-through. Code shows `focus-visible` outlines on links, 44px+ targets (`min-h-11` Try it, nav `min-h-11`/`min-h-12`, `min-h-14` tab bar), but the question needs a run plus a keyboard pass |

Tap targets: all measured controls in code are at least 44px. Pass.

## Defects (exact)
1. #20 FAIL: no LCP/INP/CLS report and no keyboard tab-through recorded for `/portal/changes`, the nav link or the More sheet. Add both to the pack.
2. Craft: stranded word "live." on the empty state at 375 ("Changes to the portal will be listed here as they go live."), flagged by the maker's own check and left unfixed. Apply `text-balance`/`text-pretty` or shorten the line.
3. Craft: contrast.json mislabels measurements. "body text (last paragraph)" and "date/time" on the Home and More-sheet runs are Home-page elements, and "entry title: element not found" on those runs. Pack should state which element each row measured. Also measure the primary button label, nav labels on navy and the Home "Portal" eyebrow.
4. Craft, minor: link label reads "Try it : Title" to a screen reader (stray space before the colon in the sr-only span). Ten identical visible "Try it" links rely on that hidden text; fix the spacing, ideally drop the colon.
5. Evidence, minor: the 375 full-page shot shows the fixed tab bar cutting through an entry card (screenshot artefact per EVIDENCE.md). Re-shoot as stitched viewport shots so a reviewer sees the entry whole.

## Scores
Idea 4, Ownable 4, Copy 4, Surprise 4 (N/A rows, native tool feel), Craft 3 (Q20 unproven, widow open).

## Verdict
REVISE. No BLOCK failures. Fix defects 1 to 3 (4 and 5 can ride along), then re-run.
