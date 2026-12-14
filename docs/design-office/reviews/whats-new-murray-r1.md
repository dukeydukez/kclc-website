# Design Office review: portal What's New, forum search, portal search (Murray lens, round 1)

Reviewer: fresh Idea and Campaign head. Read-only. Evidence: `docs/design-office/portal-whats-new.md`, `docs/design-review/whats-new/` (all 375 shots, 1440 of home-items, home-unread-dots, forum-search-results, search-results). Branch `feat/portal-whats-new` at 5e70249.

```
VERDICT: REVISE
SCORES: Idea 4/5  Ownable 4/5  Copy 3/5  Surprise 4/5  Craft 3/5
GATES: Insight [pass]  Idea-as-verb [pass]
       Ownable [pass]  Hook-with-payoff [pass]
DEFECTS:
1. home-unread-dots-375 / nav-focus-dotted-375, tab-bar dots - gold #E8B820 on the white bar is 1.86:1, under the 3:1 non-text minimum, on the device most staff use. The dot is the only visual "new" signal - in PortalShell.tsx use bg-gold-deep (#9A7A0E, 4.07:1) for tab-bar dots; keep bg-gold on the navy sidebar (9.5:1).
2. home-overflow-*, "and 4 more" - plain grey text with no path to the 4 items, while "Mark all as seen" clears them unseen - make it a link row naming where they are, e.g. "4 more: 2 in Updates, 2 in Forum", each part linking to its section.
3. home-items-*, card order - the search box sits between the title and the new items, so the card leads with the brief's second job. Move SearchBox below the item list (above it only in the caught-up state).
4. home-items-375, "Mark all as seen" - alone on its own row and inset 4px from the heading's left edge. Put it at the foot of the item list, left-aligned to the list at x=40, keeping its 44px tap target.
5. search-*-375/1440, page header - the box sits above the h1 and there's no eyebrow, unlike Forum (eyebrow, h1, then search). Add a "Staff portal" eyebrow, put the h1 first and the box under it.
6. search-results-*, "See all forum results" - navy, not underlined, outside the card; every sibling "All ..." link is burgundy, inside the card under a rule. Use that pattern.
7. portal-whats-new.md, Home card row - claims a "gold top rule as on other Home cards". No such rule is in any render. Correct the line or add the rule.
```

## Gate answers

- **Insight [pass]:** four-level chain ending "the portal only wins when it's quicker than asking a person". It's a human truth, not a feature.
- **Idea-as-verb [pass]:** this round carries Phase 1's sentence, as Phase 2 did. Utility screens with no new theme line are a reasoned call.
- **Ownable [pass]:** the gold dot reuses the portal's current-section gold, with Georgia display and KCLC tokens. The card itself is generic. The brand carries this round, not the idea.
- **Hook-with-payoff [pass]:** the dot (curiosity) pays off on the Home card and when it clears on opening. Defect 2 breaks that payoff for overflow items.

Copy is 3 because of the dead-end "and 4 more" and the misstated rule claim. Craft is 3 because of the contrast fail, the card order, the alignment and the inconsistent link pattern. Fix 1 to 7 and re-run these shots at 375 and 1440: home-items, home-overflow, home-unread-dots, nav-focus-dotted and search-results.
