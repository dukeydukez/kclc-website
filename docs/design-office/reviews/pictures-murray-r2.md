# Design Office: Idea and Campaign head (Murray lens), KCLC staff portal, profile pictures + /events + admin digest + Follow Kingsway, round 2

Spot-check of round 1's defects against the fix-wave captures (harness at a2ff19d, `/events` empty on the real build at 844ea47). I opened every render named below myself. I didn't make this work.

```
VERDICT: REVISE
SCORES: Idea 4/5  Ownable 4/5  Copy 4/5  Surprise 4/5  Craft 3/5
GATES: Insight [pass, inherited]  Idea-as-verb [pass, inherited]
       Ownable [pass]  Hook-with-payoff [pass]
DEFECTS:
1. preview-forum-1440-fold, preview-forum-390-fold - REGRESSION. The former member's grey circle is gone from the forum list. On "A quiet room for parents during the 11:00 service" there's no circle, and the title starts at x=348 when every other title starts at x=380. Cause: 0c0c1d8 wrapped the avatar in `<span className="shrink-0 pt-1.5">`. Inside that wrapper the `unknown` branch of `Avatar.tsx` (an empty inline `<span>`) collapses to 0 wide. The thread view still shows it correctly. Fix: add `block` to that span's classes (`block ${box} shrink-0 rounded-full bg-silver`). Then add a size assertion, 32x32, for the silver circle to `capture.mjs`'s AVATARS pass, because the unit test only checks that the class exists. Recapture the forum list at 390 and 1440.
2. preview-admin-people-1440-fold, admin-people-1280-fold - "(you)" sits alone on a third line under "Keisha / Campbell-Richards". It's a side effect of the unbreakable name, and it doesn't line up with the name. Take "(you)" out of the name cell's heading line and put it in the role line: "Youth Pastor · You". Recapture at 1280 and 1440.
```

## Round 1 defects

| # | Defect | Result | Render checked |
|---|---|---|---|
| 1 | Admin editor has no consent line | **Fixed.** "Add a picture only with Jordan's OK. It should be a clear photo of them: no children, no group shots, no logos." sits above the formats line. In the broken state it comes after the note | `preview-admin-person-1440-fold`, `-390`, `-state-broken-1440-fold` |
| 2 | Weekly events bury the one-offs | **Fixed.** Every week (Sundays 10:00 AM, Wednesdays 7:00 PM) comes first. Then January has 3 one-offs, February 1 and March 1. The food drive is visible above the fold's second screen | `events-filled-1440`, `events-filled-390` |
| 3 | "Grace Adeyemi- / Williamson" breaks at the hyphen | **Fixed.** It now breaks at the space, so the surname holds, in People at 1280 and 1440 and in the directory | `admin-people-1280-fold`, `preview-admin-people-1440-fold`, `preview-directory-1440-fold` |
| 4 | People rows 225px, four stacked controls | **Fixed.** The name is the link and Suspend or Reinstate stays in the row. Rows look 89 to about 118px, so seven people fit in the fold at 1440. Reset two-step sign-in and Offboard now sit in the person page's Account card. The 390 cards read cleanly | `preview-admin-people-1440-fold`, `admin-people-1280-fold`, `preview-admin-people-390-fold`, `preview-admin-person-1440-fold` |
| 5 | 110px dead space beside the 96px circle | **Fixed.** The column is 96px, the text starts about 30px from the circle, and the broken note is the first line of the text column | `preview-account-1440-fold`, `preview-admin-person-state-broken-1440-fold` |
| 6 | Face twice on the person page | **Fixed.** The header avatar is gone. The editor circle is the only face | `preview-admin-person-1440-fold`, `-390` |
| 7 | Forum avatar lines up with the badge on Pinned and Locked rows | **Fixed** for every author with a profile: "Pinned · General · Elena Rossiter" and "Locked · Upcoming · Desmond Achebe" have their avatars level with the title. The same commit broke the former member's row (new defect 1) | `preview-forum-1440-fold`, `preview-forum-390-fold` |
| 8 | Follow Kingsway pushes the account row off short windows | **Ruled.** The controller pinned the account row instead of moving it. At 1440x600, My account and Sign out sit at the bottom without scrolling. The nav and Follow Kingsway scroll in the middle, and the focused YouTube link stays clear of the divider. That ruling meets my intent (Sign out never scrolls away), so I accept it | `social-short-1440x600-top`, `social-short-1440x600-bottom-focus` |
| 9 | No capture of test mode plus an unfinished run | **Fixed.** The test banner sits above the card and the unfinished warning sits inside the card, directly above Send. You can read the two apart at both widths | `preview-admin-digest-state-test-unfinished-1440-fold`, `-390-fold` |

## What the fixes broke
- **The forum list's former-member circle (defect 1 above).** Round 1 named this treatment as one of the two moves that earned Surprise a 4. It now ships as an empty slot and a misaligned title, on the screen staff open most. That's why Craft stays at 3 this round. Fix it and Craft goes to 4.
- **"(you)" stranded in People (defect 2).** This is minor. It came from the U+2011 fix.

## Scores
- **Copy 4 (up from 3).** The consent line gives the admin the rule in plain words with the person's name. "Every week" says what it is in one read, and the empty states ("Nothing special on the calendar right now.") are right.
- **Craft 3 (held).** Five of the six round 1 craft defects are fixed, and People, the person page and the account editor are now tight. Defect 1 is a visible regression on a primary touchpoint. Fixing it moves Craft to 4. Defect 2 should go in the same pass.
- Idea, Ownable and Surprise stay at 4, for the same reasons as round 1.

## Notes, not defects
- My account runs the policy line and the formats line together in one paragraph. The admin editor splits them into two. That's fine as built; matching the two is optional.
- In `preview-admin-person-390.png`, the tab bar shows halfway down the page. That's a full-page capture of a fixed bar, not a layout fault.
- The `/events` hero now keeps the speaker's head in frame at 1440. Consent is recorded as Dwayne's confirmation of December 14, 2026, and nobody holds a written record. The lens has no gate on that, but the media team should still file the written OK.

## Round 3 scope
Recapture `preview-forum-{390,1440}-fold` and `preview-admin-people-1440-fold` / `admin-people-1280-fold` only. If the silver circle measures 32x32 with its title at x=380, and "(you)" no longer sits on its own line, this seat returns SHIP.
