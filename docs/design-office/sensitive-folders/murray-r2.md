# Murray lens (Idea and Campaign), round 2: sensitive folders

```
VERDICT: REVISE (one craft fix, then SHIP)
SCORES: Idea 4/5  Ownable 4/5  Copy 4/5  Surprise 4/5  Craft 3/5
GATES: Insight [pass]  Idea-as-verb [pass]
       Ownable [pass]  Hook-with-payoff [pass]
ROUND 1 DEFECTS:
1. locked-again-*.png - FIXED. Full lock card with field and Unlock folder sits under the line.
2. unlock-factor-too-new-*.png - FIXED. Field, button and lockedBody are gone; only the message and record notice remain.
3. unlock-no-factor-*.png - FIXED. lockedBody hidden.
4. unlock-paused-*.png - NOT FIXED (half). The clock time is in, and tab-order.json shows the field is disabled. But it still renders with a white fill and a live burgundy border, so it looks typeable.
5. access-record-*.png - FIXED. "Unlocked with code" now stands apart from "Code attempt".
6. emails/email-3-admin-changed-added-390.png, email-extra-admin-changed-removed-390.png - FIXED. "Odette Fraser" stays on one line.
7. file-record-full-*.png - FIXED. The message sits in the banner under Lock now, at 390 and 1440.
8. brief.md - FIXED. Verb-first idea sentence, three-step why-chain, ingredient list.
9. emails 1, 1b, 2 and factorTooNew - DWAYNE DECIDED. "tell Dwayne" / "ask Dwayne" (LEDGER 2026-12-16 20:00).
10. emails/email-4 heading - DWAYNE DECIDED. Kept as approved.
REMAINING DEFECTS:
1. unlock-paused-390/1440.png - disabled field looks live. Give the disabled input the disabled button's treatment: grey fill, grey border, not-allowed cursor.
2. evidence.md - fix round 1 says locked again shows "no back link", but locked-again-390.png shows "← All folders". Correct the note (the link is fine to keep).
```

Notes, not blocking:
- emails/*-dark-390.png: dark mode flips the navy header to a pale lavender band. It's readable, but the brand band is lost. Add `color-scheme: light dark` meta and a dark-mode rule that keeps the header navy if the team wants the band to hold.
- Email 1 and 2: when the person is Dwayne himself, "tell Dwayne" points back at him. Dwayne's call.
