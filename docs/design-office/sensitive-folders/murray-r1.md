# Murray lens (Idea and Campaign), round 1: sensitive folders

```
VERDICT: REVISE
SCORES: Idea 3/5  Ownable 4/5  Copy 3/5  Surprise 3/5  Craft 3/5
GATES: Insight [pass]  Idea-as-verb [fail]
       Ownable [pass]  Hook-with-payoff [fail]
DEFECTS:
1. locked-again-390/1440.png - says "Enter your code to keep going" with no field or button on the page. Render the full lock card (field + Unlock folder) under that line.
2. unlock-factor-too-new-*.png - field and Unlock button stay live under a message saying the code can't work. Hide both in this state, as no-factor does; hide lockedBody too.
3. unlock-no-factor-*.png - lockedBody tells someone with no authenticator to enter its code. Hide lockedBody in this state.
4. unlock-paused-*.png - button greys out but the field keeps its live burgundy border. Disable the input, and give a clock time: "Too many tries. Try again after 7:15 p.m."
5. access-record-*.png - "Code attempt" and "Entered code" read as the same event; a super admin can't spot the unlock. Rename "Entered code" to "Unlocked with code".
6. emails/email-3-admin-changed-added-390.png, email-extra-admin-changed-removed-390.png - name splits "Odette / Fraser". Bind the full name with no-break spaces in the HTML.
7. file-record-full-*.png - record-full line sits under one file, so it reads as that file's fault, far from Lock now. Show it in the unlocked banner beside Lock now.
8. brief.md - no why-chain; idea sentence isn't verb-first and holds three actions. Write: "Guard the altar call lists with the one code staff already carry", plus a three-step why-chain and an ingredient list.
9. emails 1, 2 and factorTooNew - "tell a super admin" names nobody; a worried staff member won't know who to call. Name them. Approved copy: Dwayne decides.
10. emails/email-4 heading "An authenticator the portal didn't see added" is awkward. Try "An authenticator we have no record of". Approved copy: Dwayne decides.
```

Gate notes: Insight passes as adapted for a utility screen (brief: staff need to know it's locked, what to type, why a refusal happened). Hook-with-payoff fails because the promised loop (unlock, then lock again on its own) ends on the dead-end screen in defect 1.
