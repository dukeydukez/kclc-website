# Design Office, Idea and Campaign head (Murray lens), round 3
Piece: KCLC staff portal "What’s new in the portal". Branch feat/portal-changelog, Fix B in cfeafc8. Renders re-shot December 14, 2026.

```
VERDICT: SHIP (conditional: defects 1 and 2 before release; no new Murray round needed if done exactly as written)
SCORES: Idea 4/5  Ownable 4/5  Copy 4/5  Surprise 4/5  Craft 4/5
GATES: Insight [pass]  Idea-as-verb [pass]
       Ownable [pass]  Hook-with-payoff [pass]
DEFECTS:
1. entries.ts asked flags - the pack's fact check predates the flags, and no source is recorded for any of the three. The flag on "What’s new in the portal" is the weakest: the brief frames this page as Dwayne's initiative, not a staff request. A wrong count breaks the promise the page exists to keep. - Add a one-line source comment above each `asked: true` (where and when the staff request was made, no name). Remove `asked` from the "What’s new in the portal" entry unless a staff request for it is on record; the line then reads "2 of these began as staff ideas."
2. entries.ts newest entry title - "What’s new in the portal" repeats the h1 directly above it (changes-populated-375/1440), and on Home it reads "NEW IN THE PORTAL / What’s new in the portal" (home-whatsnew-portal-375), which says nothing. - Retitle the entry "One page for every portal change".
3. entries.ts placeholder `at` 23:59 - a made-up time on a page whose credibility is dates. - Set the real push time in the release commit, as the file's own rule requires; add it to the release checklist.
```

## Round 2 defect
| # | Defect | Status |
|---|---|---|
| 1 | No visible "you asked, it’s here" payoff | Fixed (Fix B): "3 of these began as staff ideas." under the December 14 heading at 375 and 1440, 14 px subtext, 6.67:1, no names, no per-entry pointer |

## Why Surprise is now 4
A changelog that counts how much of itself came from staff is the move nobody expects from release notes. It sits right under the date, so the header's promise ("When we build it, it shows up here") pays off on the first scroll. It's quiet enough to respect the no-credit ruling. It'd stay at 4 rather than 5 because the count can't yet be traced to a specific ask, which a staff member would need to recognize their own.
