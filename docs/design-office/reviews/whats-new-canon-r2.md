# Design Canon review, round 2: KCLC portal What's New, forum search, portal search

Reviewer: fresh standards reviewer (did not make the work). Checked: round 1 list, evidence pack, EVIDENCE.md "Round 2", widow-check.json (0 flags, 33 shots), fix commits 0ceec49 and 9645550, source (PortalShell.tsx, WhatsNew.tsx, SearchHeader.tsx, SearchBox.tsx, ForumScreen.tsx, SearchResults.tsx, ui.tsx, globals.css), re-shot renders (home-overflow-375, nav-focus-dotted-375, search-results-375 viewed).

## Verdict: PASS

## Round 1 defects
| # | Defect | Status | Evidence |
|---|---|---|---|
| 15 | Search form outweighed the new items on the Home card | FIXED | WhatsNew.tsx now renders items, "N more" line, Mark all as seen, then SearchBox last. Caught-up state keeps search below the message. Order is covered by a test and visible in home-overflow-375: items start directly under the title. |
| 16/22/18 | Gold dot on white at 1.86:1 | FIXED | UnreadDot uses bg-gold-deep on ring-white surfaces (tab bar, More tab, More sheet). Measured #9A7A0E on white 4.07:1 (needs 3:1); on offwhite 3.74:1. Gold stays on navy (9.50:1). Sidebar active row ring now matches the row fill (navy 90% mix), so the dot has no mismatched halo. nav-focus-dotted-375 shows the darker dot on the white tab bar. |
| 20 | Placeholder about 3.4:1 | FIXED | placeholder:text-subtext on SearchBox and the ForumScreen search input. #555566 on white measured 7.30:1 (needs 4.5:1). |
| 17 | "Mark all as seen" wrapped and sat about 4px off the title edge | FIXED | Moved to its own row at the foot with -ml-1 cancelling the quiet variant's px-1; text edge now lines up with item text. Still min-h-11 (44px) via buttonClass. |

## New defects caused by the fixes
None.
- "N more: 2 in Updates, 2 in Forum": section names are links with min-h-11 (44px high). Width of "Forum" is under 44px, but it sits inline in a sentence and clears the 24px WCAG 2.2 AA minimum. Not a canon fail. Commit 9645550 fixed the comma spacing.
- SearchHeader (eyebrow, visible h1, box) matches Forum's header order; "See all forum results" now uses the quiet "All ..." link pattern, 44px high.
- Typography and widow check unchanged: curly quotes in the h1, 0 stranded-word or overflow flags in 33 shots.

## Previously passing, rechecked
BLOCK 1 to 5 unchanged and still pass. 6 to 14, 19, 21, 23, 25, 27, 30 pass. 23: gold-deep for light surfaces, gold for navy, burgundy for type labels; roles still distinct. 27: dot treatment consistent across sidebar, tab bar and More, differing only by surface-matched fill.

## Open, not failed
#29 Real-device check stays with Dwayne. Confirm the gold-deep dot, 8px, in daylight on a phone. Note: Lighthouse numbers cover /portal/sign-in only; signed-in vitals are unmeasured.

## Scores (out of 5)
Idea 4, Ownable 4, Copy 4, Surprise 4 (appropriately quiet), Craft 4.
All heads at 4 or higher; every round 1 fail cleared. Ship once #29 is closed or the piece is labelled as not yet device-checked.
