# Design Canon review, round 1: KCLC portal "What’s new in the portal"

Reviewer: fresh Design Canon standards reviewer (not the maker). Evidence: portal-changes.md, EVIDENCE.md, contrast.json, widow-check.json, PNGs (populated 375/1440, empty 375, home 375, sidebar crop, More sheet, icon real size and 4x).

## BLOCK questions (1 to 5): all pass
| # | Result | Evidence |
|---|---|---|
| 1 BLOCK | PASS | Page idea: "Staff see what was built, and that asking leads somewhere." No colours or layout. Note: the sentence in the pack is Phase 1's theme sentence, which is not this page's idea. Replace it with the line above. |
| 2 BLOCK | PASS | Brief cites KCLC facts: ~60 approved staff, mostly phones, church culture of in-person feedback, Dwayne's quote on credits. |
| 3 BLOCK | PASS (close) | Covered logo, the Kingsway theme line "Manifest Growth · Manifest Provision · Manifest Impact" and staff-specific entries still tie it to KCLC. Without the theme line a generic changelog would be signable by anyone. |
| 4 BLOCK | PASS (close) | One message: what changed in the portal. "Ask for a feature" is a second action but the brief names it as the paired step. |
| 5 BLOCK | PASS (risk) | Brief asks for a record that reads "you asked, it's here". Credit lines were removed on Dwayne's written call (Dec 14), a defensible reframe. No entry shows that staff asked for it, so the "you asked" half is carried only by the header line. |

## Idea and copy (6 to 13)
| # | Result | Evidence |
|---|---|---|
| 6 | PASS | Phone renders in context; gold dot on nav and More button is the noticing device. |
| 7 | FAIL | No element the viewer didn't expect. It is a standard changelog list. |
| 8 | PASS | No wit present, nothing forced. |
| 9 | PASS | "Try it" and "Ask for a feature" read instantly. |
| 10 | PASS | Header line, entry title and body each add something. |
| 11 | PASS (close) | "What’s new in the portal" plus the line "If we build it, you’ll see it here." carries the point. Entry titles such as "Beta badge" state a feature, not a benefit. |
| 12 | PASS (flag) | Entries fact-checked. Question for the maker: all ten entries sit under December 14, 2026. Confirm that is the real ship date for each, including Beta badge and Profile pictures. |
| 13 | PASS | Plain staff language. |

Fails in 6 to 13: one (7). Under the two-fail rework line.

## Craft (14 to 30)
| # | Result | Evidence |
|---|---|---|
| 14 | PASS | Each element has a job. |
| 15 | PASS | H1, then Ask button, then dated list. |
| 16 | PASS | White cards on offwhite; dot rings separate it from navy and white. |
| 17 | PASS | Single column, 312 to 1080 at 1440, consistent card padding. |
| 18 | PASS | H1 36/30 px Georgia vs 16 px entries; contrast values 7.30 to 17.65. |
| 19 | PASS | Georgia and Carlito, KCLC tokens. |
| 20 | FAIL | At 1440 entry body runs about 85 to 110 characters per line (for example "Images in Files now show a small preview, and a Photos card at the end of the folders opens the church photo"). Cap the entry text at about 65ch. |
| 21 | FAIL | Empty state at 375 strands "live." on its own line (widow-check.json, one flag). Curly apostrophes are correct. |
| 22 | PASS | Dot checked on navy and white; 9.50:1 and 4.07:1. |
| 23 | PASS | Gold = unread, burgundy = eyebrow, navy = action. |
| 24 | PASS | No images; N/A. |
| 25 | PASS | No people or invented testimonials. |
| 26 | FAIL | The new sparkle icon at 20 px and at 4x reads as a loading spinner (spoked burst). With the dot beside it, it looks like "loading, with a badge". Not appropriate for "What’s new". Use a clearer sign, such as a megaphone or a star with a flat fill. |
| 27 | PASS | Portal row on Home matches the card's other rows. |
| 28 | N/A | No data. |
| 29 | FAIL | Evidence is Playwright viewport emulation at 375 and a 1x crop. No check on a real phone. |
| 30 | PASS | No trend used. |

## Other defects
- Home 375 render: the Portal row shows "Search the whole portal" as the newest entry, but the page lists "React to forum posts" first. Check whether the card picks the right entry or the fixture is wrong.
- Ten identical "Try it" links per page. Give each an accessible name with the entry title.

## Scores
Idea 4, Ownable 4, Copy 4, Surprise 3, Craft 3.

## Verdict
REVISE. Surprise and Craft are under 4. Fixes: #26 icon, #20 measure, #21 "live." widow, #29 real-phone check, the Home row mismatch, and the date confirmation. For Surprise and #5, consider a small "You asked" marker on entries that came from a staff request.
