# Design Canon review, round 1: KCLC portal What's New, forum search, portal search

Reviewer: fresh standards reviewer (did not make the work). Evidence: brief, EVIDENCE.md, widow-check.json (0 flags in 30 runs), 33 renders viewed at 375/768/1440 (spot-checked all screens, zoomed the tab bar and sidebar at 375 and 1440), source for WhatsNew.tsx, SearchBox.tsx, SearchResults.tsx, ForumScreen.tsx, PortalShell.tsx, globals.css.

## Verdict: REVISE (craft fixes only; no BLOCK fails)

## Measurements
| Pair | Ratio | Needs | Result |
|---|---|---|---|
| Gold dot #E8B820 on navy sidebar | 9.50:1 | 3:1 | pass |
| Gold dot #E8B820 on white tab bar / More sheet (ring-white) | 1.86:1 | 3:1 | FAIL |
| Gold dot on offwhite page edge | 1.70:1 | 3:1 | n/a, ring is white |
| Subtext #555566 on white / offwhite (stamps, "and N more") | 7.30 / 6.67:1 | 4.5:1 | pass |
| Burgundy label on white | 10.63:1 | 4.5:1 | pass |
| Input border #7C7D8F on white | 4.05:1 | 3:1 | pass |
| Search placeholder (Tailwind v4 default, currentColor at 50% of #1A1A2E on white, about #8D8D97) | about 3.4:1 | 4.5:1 | FAIL |

Tap targets: every new control is min-h-11 (44px): inputs (INPUT), Search buttons (buttonClass), Mark all as seen (quiet, min-h-11 min-w-11), Clear search, See all forum results, result links. Pass. The dot itself is 8px but is not a target; the link carries the name via sr-only ", new items".

## BLOCK (1 to 5)
1 PASS: "Tell each staff member what changed since they were last here, and let them find the rest." No layout in it.
2 PASS: Brief names 60 approved staff, phone-first, a few visits a week, church runs on word of mouth.
3 PASS (judged as a utility screen): covering the logo, the Georgia/Carlito pairing, KCLC navy, gold and burgundy, and the monthly theme line under Home's greeting still mark it as Kingsway's. Dots and search are generic patterns by design.
4 PASS: one message, "what's new for you". Search is a supporting second job, see #15.
5 PASS: all four asks delivered (dots, Home card, forum search, /portal/search with grouped results and four states).

## Fails (craft)
#15 FAIL, Home card, 375/768/1440 (home-items, home-overflow): the heaviest elements in the card are the bordered search input and the outlined Search button, and they sit above the new items. The brief's own insight is "answer what's new in the first second". Items start about 90px below the card title at 375 and look quieter than the form. Fix: move SearchBox below the items and "and N more" (it still shows in the caught-up state), or lighten it to a single link-style row. If the maker wants search first, write the reframe into the brief.
#16/#22/#18 FAIL, unread dot on white, phone tab bar (home-unread-dots-375/768, nav-focus-dotted-375/768) and the More sheet rows: gold on white is 1.86:1, below the 3:1 non-text minimum. globals.css already says gold stays on navy only and provides --color-gold-deep (4.07:1 on white). The dot is the only sighted cue. Fix: on ring-white surfaces use bg-gold-deep (or bg-burgundy), keep bg-gold on navy; re-run the 375 and 768 shots on a phone-sized screen.
#20 FAIL, placeholder "Search the portal" (SearchBox.tsx, Home card and /portal/search at all widths) and "Search the forum" (ForumScreen.tsx SearchForm): about 3.4:1. Fix: add placeholder:text-subtext (7.3:1) to the shared INPUT or to these two inputs.
#17 FAIL (minor), Home card header, 375: "Mark all as seen" wraps under the title and its text sits about 4px right of the title edge (quiet variant px-1). Fix: -ml-1 on this button, or place it in the card's top row at 768 and up only.

## Passes
Pass: 6, 7, 8, 9, 10, 11, 12, 13, 14, 18 (other than the dot), 19, 21, 23, 25, 27, 30.
Close ones: 6/7/8 are quiet by design (utility tool, nothing forced); the only designed surprise is the gold dot. 19: Georgia plus Calibri/Carlito, both KCLC tokens. 21: curly quotes and apostrophes throughout, middle-dot separators, no em dashes, widow check clean in Chrome. 23: gold = new, burgundy = type label, navy = action. Gold also marks the active sidebar item, but as a bar not a dot, so the shapes stay distinct. 27: dot is the same size and treatment in sidebar, tab bar, More and More sheet.

## N/A
16 on photos (no photos), 24 and 25 images (none; fixtures are text), 26 mark (the dot is a status indicator, not an identity mark), 28 data (none).

## Open, not failed
#29 Real-device check: open, Dwayne owns it. Evidence so far is Chrome at 375 with no phone, so the 8px dot and the 12px stamps still need a look on a real phone in daylight. This is also where the gold-dot fix should be confirmed.

## Scores (out of 5)
Idea 4, Ownable 4, Copy 4, Surprise 4 (appropriately quiet), Craft 3.
Craft is below 4 until #16/#22 and #20 are fixed. Fix those two plus #15, resubmit for round 2.
