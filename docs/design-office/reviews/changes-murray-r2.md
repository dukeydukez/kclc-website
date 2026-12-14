# Design Office, Idea and Campaign head (Murray lens), round 2
Piece: KCLC staff portal "What’s new in the portal" (page, nav link and dot, Home card Portal row). Branch feat/portal-changelog, round 2 pack re-shot December 14, 2026.

```
VERDICT: REVISE
SCORES: Idea 4/5  Ownable 4/5  Copy 4/5  Surprise 3/5  Craft 4/5
GATES: Insight [pass]  Idea-as-verb [pass]
       Ownable [pass]  Hook-with-payoff [pass, thin]
DEFECTS:
1. ChangesScreen.tsx / entries.ts - the header promises "When we build it, it shows up here", but nothing on the page shows that any entry began as a staff ask. The ten cards read as release notes, so the hook's payoff is inferred, not seen. Surprise stays at 3 and blocks SHIP. - Fix A (if Dwayne approves an unnamed marker): add optional `asked: true` to PortalChange, set it only on fact-checked request-born entries, render a 12 px burgundy uppercase eyebrow "You asked" above those h3 titles (no names, no counts per person). Fix B (if he says no to any per-entry marker): add one line under the date heading, counted from the same flag and never naming anyone: "{n} of these began as staff ideas." Either one moves Surprise to 4.
```

## Round 1 defects
| # | Defect | Status |
|---|---|---|
| 1 | Ask line hedged with "if" | Fixed: "Tell us what would make the portal easier. When we build it, it shows up here." |
| 2 | Ask line far from its button | Fixed: in the header column under the button, max-w-xs (seen at 1440 and 375) |
| 3 | No "you asked, it's here" payoff | Not built, pending Dwayne. Carried as defect 1 above |
| 4 | Eyebrow repeated the masthead | Fixed: "Portal updates" |
| 5 | Two label titles | Fixed: "A Beta badge beside the portal name", "Follow Kingsway from the sidebar" |
| 6 | Home row eyebrow read as a command | Fixed: "New in the portal" |
| 7 | Empty state stranded "live." | Fixed: "New portal features will be listed here.", 0 widow flags |
| 8 | Space before colon in sr label | Fixed: aria-label "Try it: {title}" |

## Can it SHIP without the marker?
No, not as the page stands. Every other score is at 4 and every gate passes. Surprise is the one blocker, and it's blocked for one reason: the idea is "the portal answers back", and the page never visibly answers anyone. The marker isn't the only way to fix that. Fix B above respects a strict no-credit ruling (no names, nothing on any single entry) and still lets staff see their asks land. If Dwayne rules out both, the honest position is that this ships as a well-made changelog at Surprise 3, and it can't pass this gate.
