# Design Office review: portal What's New, forum search, portal search (Murray lens, round 2)

Reviewer: fresh Idea and Campaign head, read-only, not the maker. Evidence: `docs/design-office/portal-whats-new.md` (updated), `docs/design-review/whats-new/` Round 2 re-shoot (all 375 shots; 1440 of home-items, home-overflow, home-unread-dots, nav-focus-dotted, search-results), `widow-check.json` (0 flags), fix commits 0ceec49 and 9645550.

```
VERDICT: SHIP
SCORES: Idea 4/5  Ownable 4/5  Copy 4/5  Surprise 4/5  Craft 4/5
GATES: Insight [pass]  Idea-as-verb [pass]
       Ownable [pass]  Hook-with-payoff [pass]
DEFECTS:
None blocking. No new defects caused by the fixes.
```

## Round 1 defects

| # | Defect | Status | Evidence |
|---|---|---|---|
| 1 | Tab-bar dot gold on white at 1.86:1 | FIXED | `nav-focus-dotted-375`, `home-unread-dots-375`: the tab-bar dots now render in the darker gold-deep. `PortalShell.tsx` picks `bg-gold-deep` for `ring-white` surfaces and keeps `bg-gold` on navy (`*-1440` sidebar). The active sidebar row's ring now matches its wash. |
| 2 | "and 4 more" was a dead end | FIXED | `home-overflow-375/1440`: "4 more: 2 in Updates, 2 in Forum", with Updates and Forum as links to their sections. The dot's payoff now reaches the overflow items before "Mark all as seen" clears them. |
| 3 | Search box between title and items | FIXED | `home-items-*`, `home-overflow-*`: order is title, items, more line, Mark all as seen, search. In `home-caught-up-375` the box follows the caught-up note, which is the only thing above it. |
| 4 | "Mark all as seen" on its own row, inset 4px | FIXED | It sits at the foot of the list, left edge on the list's x=40 at 375 and x=340 at 1440, with the 44px quiet-button target kept. |
| 5 | Search page had no eyebrow, box above the h1 | FIXED | `search-*-375/1440`: "Staff portal" eyebrow, h1, then the box. That's the same order as Forum (`forum-search-*-375`). The duplicate h1 inside `SearchResults` is gone. |
| 6 | "See all forum results" navy, outside the card | FIXED | `search-results-375/1440`: it's burgundy and sits inside the Forum card under a rule, matching "All announcements" and "All ministry updates" on Home. |
| 7 | Evidence pack claimed a gold top rule | FIXED | The Home card row now reads "same white card style as the other Home cards. Search box below the items". That matches the renders. |

## Gate answers

- **Insight [pass]:** the four-level chain ends with "the portal only wins when it's quicker than asking a person". Unchanged from round 1.
- **Idea-as-verb [pass]:** carries Phase 1's sentence. A utility round with no new theme line is still a reasoned call.
- **Ownable [pass]:** the dot reuses the portal's current-section gold, in two values now: gold on navy and gold-deep on white. With Georgia display and the KCLC burgundy eyebrows, it stays the brand's.
- **Hook-with-payoff [pass]:** round 1 found the dot's payoff broken for overflow items. Now the dot raises curiosity, the Home card names what's new, every item has a path to it (overflow included), and the dot clears when the section opens.

## Score changes

- **Copy 3 to 4:** the overflow line answers "where?" in one read, and the evidence pack's claim now matches what's built.
- **Craft 3 to 4:** the dots pass contrast, the card leads with its first job, the action is aligned to the list, and the link pattern matches the rest of the portal. The stranded-word check is clean.

## Non-blocking notes (no action needed to ship)

- The overflow's section links are navy semibold, like the item titles above them, while "Mark all as seen" is burgundy. That's consistent within the card, so it isn't a defect.
- `WhatsNew.tsx` still falls back to a plain "and N more" when the section split is unknown. The fixtures always supply the split. If a live session ever shows the fallback, link it to `/portal/updates`.
- The real-device daylight check on the gold-deep dot (#29) and signed-in vitals stay open with Dwayne, per EVIDENCE.md.
