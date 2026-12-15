# Design Office review: portal "Online now" (Murray lens, round 2)

Reviewer: fresh Idea and Campaign head. I didn't make this work and I didn't write round 1. Read-only. Evidence: `docs/design-review/online/EVIDENCE.md` (round 2 sections), `widow-check.json`, `contrast.json`, and these renders: `home-online-8-375-viewport-with-tabbar`, `home-row-closeup-4x`, `home-online-longname-375`, `directory-online-filter-375-viewport-with-tabbar`, `directory-online-empty-1440`, `switch-saved-on-closeup-375`, `switch-saved-off-closeup-1440`, `switch-error-closeup-375`. I checked two claims in code on `feat/portal-online-now` (3021497): `entries.ts` href is `/portal/account#online`, and `ShowOnlineSwitch.tsx` has an always-mounted `aria-live="polite"` line with both saved strings.

Adapting the lens, the same way r1 did: this is a utility feature, not a campaign. The touchpoint map is the four screens (Directory dot and filter, Home row, empty state, Account switch). "Ownable" means it reads as the KCLC portal and keeps KCLC's promise to staff. It doesn't need to own a category. "Surprise" means one move that beats the default presence pattern. The "hook" is the What's new entry, and it pays off at the switch.

```
VERDICT: SHIP
SCORES: Idea 4/5  Ownable 4/5  Copy 4/5  Surprise 4/5  Craft 4/5
GATES: Insight [pass]  Idea-as-verb [pass]
       Ownable [pass]  Hook-with-payoff [pass]
DEFECTS (non-blocking polish, fix in the next pass):
1. directory-online-empty-* - "Showing 0 people." sits above "Nobody else is online right now." and says the same thing twice. Hide the count line when the Online now filter returns zero.
2. Directory filter - ticking "Online now" doesn't write ?online=1 to the address bar, so a refresh or a shared link drops it. Call router.replace with ?online=1 on tick and remove it on untick.
3. directory-online-filter-375 - the "Online now" label is bold and the "Ministry" label above it is regular, so the checkbox looks louder than the select. Set the checkbox label to the same weight as the other filter labels.
```

## R1 defects

| # | R1 defect | Round 2 |
|---|---|---|
| 1 | Idea was two ideas, noun-led | Fixed. "Let every staff member choose whether admins can see they're here." One verb-led idea. |
| 2 | Help text promised only a dot | Fixed, and the copy is more honest than r1 asked for: "Admins can see when you're in the portal. A tab left open in the background still counts for up to 10 minutes." It covers every place admins see you and the grace period. |
| 3 | What's new link landed at the top | Fixed. href is `/portal/account#online`, confirmed in code. |
| 4 | Save was silent | Fixed. "Saved. Admins can see you're online." / "Saved. You're hidden from admins." in a polite live region. Errors stay `role="alert"`. |
| 5 | "+2" was a dead end | Fixed. A 44 x 44 link to `/portal/directory?online=1`, named "See all 8 people online". |
| 6 | No Directory filter | Fixed. An admin-only "Online now" checkbox with its own empty state. Filtering without reordering is the right call. |
| 7 | Viewer in her own row | Fixed. Keisha is gone from `home-online-8-*` (Bo through Odette, then +2), and the loader excludes the viewer. |
| 8 | Preview routes returned 500 | Fixed in cceb78e. Captures came from the branch. |

## Gate answers

- **Insight [pass]:** the staff chain still reaches a human truth. An open tab at 9 pm can read as "should be working", and in a church workplace trust comes from choice. That's a truth, not a product fact.
- **Idea-as-verb [pass]:** one sentence, starts with a verb, holds one idea: visibility by consent.
- **Ownable [pass, adapted]:** the green dot is the familiar anchor. Cover the logo and it still reads as KCLC: Georgia display, the burgundy eyebrow, the navy, gold and burgundy placeholder faces, Kingsway's own voice in the empty state. The help line now keeps the promise completely. That's why Ownable moves up to 4.
- **Hook-with-payoff [pass]:** "Choose whether you show as online" lands on the switch, and the saved line confirms the choice in the same words as the idea. "You're hidden from admins" closes the loop.

Copy is 4 because the saved lines turn the idea into feedback in plain language. Surprise holds at 4: only admins see presence, and the Home row disappears when nobody's online. Craft is 4: first names under faces, ellipsis on long names ("Oluwa..."), the row stays on one line at 375 with 27 px to spare, the switch passes contrast in both states, and there are zero widow flags on new copy (the four flags are the pre-existing fixture email). The real-phone check and Core Web Vitals are still open on Dwayne's release checklist. That's outside this lens, but it's not done.
