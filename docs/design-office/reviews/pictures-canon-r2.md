# Design Office: canon review, round 2. KCLC portal pictures, `/events`, admin digest, Follow Kingsway (HEAD aa19f6c, code a2ff19d)

Reviewer: canon standards (fresh, not the maker). Spot-check against the 94 fresh renders, which I opened myself, plus the fix-wave section of `portal-pictures.md`. I took pixel measurements where my eye wasn't enough (avatar widths in the People table) and read three components to confirm causes.

## Verdict block

BLOCK 1 to 5: all pass. Nothing in the fix wave touched the idea.

- #17 FAIL: two layout regressions. On rows where the name wraps, the People table squeezes the avatar into an oval: 22x33 (Grace) and 26x33 (Keisha) at 1440, 18x33 and 22x33 at 1280, against 32x32 on other rows. In the forum list, the former member's neutral circle renders 0px wide, so "A quiet room…" starts at x=348 while every other title starts at x=380.
- #21 FAIL (minor): "(you)" sits alone on its own line after "Campbell-Richards", indented 4px by `ml-1` (People table at 1280, 1300 and 1440).
- #29 FAIL (evidence): there's still no real-phone check. I treat it as an **open condition on the stamp, not a return to the maker**. The maker can't clear it. Dwayne's iPhone and Android log, already on the launch checklist, clears it before the Dec 28 pilot.

Pass: 1–16, 18–20, 22–25, 27, 30. N/A: 26, 28.
Close pass: #12. The consent line is in, and Dwayne confirmed consent for the hero photo on Dec 14, though no written record exists.

Scores: Idea 4 · Ownable 4 · Copy 4 · Surprise 4 · Craft 3

**REVISE.** Three small fixes, in two components and one name link. Round 3 can be a check of six renders.

## Round 1 defects

| # | Defect | Result | Render checked |
|---|---|---|---|
| 1 | Names break at their hyphen | **Fixed.** "Grace / Adeyemi-Williamson" and "Keisha / Campbell-Richards" now break at the space. It caused new defect A below | `preview-admin-people-1440.png`, `admin-people-1280-fold.png`, `admin-people-1300-fold.png` |
| 2 | "Team" stranded in Ministries | **Fixed.** "and Welcome Team" holds together at every width. At 1280 and 1300, "Children's" opens Grace's cell on a line by itself. That's a first line, not a widow, so I'm accepting it | same three |
| 3 | Digest splits "7:00 PM – / 9:30 PM" | **Fixed.** The range sits on one line | `preview-admin-digest-state-test-unfinished-390.png` |
| 4 | Face twice on person page | **Fixed.** One 96px circle, in all four states | `preview-admin-person-1440.png`, `-390-fold`, `-state-none-390-fold`, `-state-broken-1440-fold`, `-state-missing-1440-fold` |
| 5 | No consent line for admins | **Fixed.** "Add a picture only with Jordan's OK…" sits above the formats line | `preview-admin-person-1440.png` |
| 6 | People rows 225px | **Ruled and fixed.** The name links to the person page, Suspend stays in the row, and Reset and Offboard moved to the Account card. Rows are 89–118px | `preview-admin-people-1440.png`, `preview-admin-person-1440.png` |
| 7 | People below xl reads as a form | **Ruled and fixed.** Below xl it's a `<ul>` of cards with a 20px gap and an 18px name with status beside it. From xl it's a real table | `preview-admin-people-390.png` |
| 8 | Sign out pushed off short screens | **Ruled and fixed.** The account row is pinned, and My account and Sign out are visible at 1440x600 | `social-short-1440x600-top.png` |
| 9 | `/events` buries one-offs | **Fixed.** The Every week block comes first, one-offs are listed by month, and date lines drop the year | `events-filled-1440.png`, `events-filled-390-fold.png` |
| 10 | Empty `/events` contradicts itself | **Fixed.** The real build shows "No public events…" with "Plan your visit". Weekly-but-empty is covered by tests, not by a render | `events-empty-1440-fold.png` |
| 11 | Hero crops the speaker's head | **Fixed.** His head clears the frame, and the nav runs over the signage, not his face | `events-empty-1440-fold.png`, `events-filled-1440.png` |
| 12 | Forum avatars anchored inconsistently | **Fixed.** The badge row is gone and every avatar is level with the first line of its title. A new defect turned up in the same list (B) | `preview-forum-1440-fold.png`, `preview-forum-390.png` |
| 13 | Account editor circle floats | **Fixed.** The column is 96px plus a 32px gap, and the broken note now opens the text column | `preview-account-1440-fold.png`, `preview-admin-person-state-broken-1440-fold.png` |
| 14 | Focus ring not shown at 390 | **Fixed (evidence).** "Youth" shows the navy ring, clear of the tab bar. The real-phone half of the defect remains open as #29 | `meta-channel-focus-390.png` |
| 15 | Combined digest state not captured | **Fixed.** The test banner sits above the card and the unfinished warning inside it, so they read as two messages | `preview-admin-digest-state-test-unfinished-390.png` |

## Open defects

**A. #17: People avatars squash to ovals on two-line names.**
- Renders: `preview-admin-people-1440.png` (Grace 22x33, Keisha 26x33) and `admin-people-1280-fold.png` / `-1300-fold.png` (18x33 and 22x33).
- Cause: in `src/components/portal/admin/PersonRow.tsx`, the wrapper `<span className="pt-1.5">` is the flex item, and it has no `shrink-0`. The circle's own `shrink-0` doesn't help. The unbreakable surname widens the min-content and the wrapper gives way. The same wrapper appears in `PersonCard`.
- Fix: change both wrappers to `className="shrink-0 pt-1.5"`. Add an aspect check to `capture.mjs` that fails any `img`/circle under `th` whose width and height differ by more than 1px.

**B. #17: The former member's circle collapses in the forum list.**
- Render: `preview-forum-1440-fold.png`. The "A quiet room for parents…" title sits at x=348, the others at 380, and there's no grey circle.
- Cause: in `src/components/portal/Avatar.tsx` line 51, the `unknown` branch returns an inline `<span>` with `h-8 w-8`. Inside `ForumScreen`'s wrapper span it stays inline, so the size is ignored. It works in `ThreadView` only because the span is a direct flex item there.
- Fix: add `inline-block` to that span. Extend the `ForumScreen` test to assert the circle's class includes `inline-block`, or measure its box in `capture.mjs`.

**C. #21 (minor): "(you)" is stranded and indented.**
- Renders: `preview-admin-people-1440.png`, `admin-people-1280-fold.png`.
- Fix: in `NameLink`, drop `ml-1` and render the self marker as `<span className="block text-sm font-normal text-subtext">(you)</span>` under the name in the table layout. Or join it to the surname with a no-break space inside the nowrap run, so it never begins a line. The card layout at 390 is fine as it is.

**#29: open condition.** Dwayne checks the new screens on a real iPhone (Safari) and an Android phone (Chrome) before the pilot: pinned sidebar, crop dialog, People cards and `/events`. He logs the result in the pack. It doesn't block the maker's next round. It does block the LEDGER SHIP line until it's logged.

## Round 3 scope
Six renders: `preview-admin-people-1440.png`, `admin-people-1280-fold.png`, `admin-people-1300-fold.png`, `preview-admin-people-390.png`, `preview-forum-1440-fold.png`, `preview-forum-390.png`. Plus the phone log.

LEDGER: no stamp. Status stays **not yet reviewed / REVISE**.
