# Design Office: canon review, round 1. KCLC portal pictures, `/events`, admin digest, Follow Kingsway (HEAD d664cea)

Reviewer: canon standards (fresh, not the maker). I read `canon.md`, the evidence pack `portal-pictures.md`, and opened the renders myself at 390 and 1440 for every piece, plus `admin-people-1280*`/`-1300*`, the crop dialog, the six `social-*` captures and both `meta-channel-focus-*`.

## Verdict block

BLOCK 1 to 5: all pass. The round carries Phase 1's idea sentence; pictures serve "together" by putting faces to names (about 60 staff who know each other by name). No pictures on `/events` or in the digest, as the spec requires.

- #12 FAIL: the pack's consent rests on admins uploading "with the person's OK", and no admin screen says so (maker's note 12).
- #14 FAIL: person page shows the same face twice; `/events` repeats weekly worship and Bible study 29 times in 90 days.
- #15 FAIL: People rows run 225px from four stacked controls; on short screens Follow Kingsway pushes Sign out out of view.
- #17 FAIL: forum-list avatars line up with the badge on badged rows and with the title on the rest; the `/events` hero cuts through the speaker's head at 1440.
- #21 FAIL: hyphenated names break at their own hyphen (1280, 1300 **and 1440**); "Team" sits alone in Ministries cells; the digest splits "7:00 PM – / 9:30 PM".
- #29 FAIL (evidence): no phone check of the new screens; `meta-channel-focus-390.png` doesn't show the focused link.

Pass: 1–11, 13, 16, 18–20, 22–25, 27, 30. N/A: 26, 28.
Close passes: #25 (the `/events` hero is a real Kingsway photo, source known; consent still needs the client's confirmation). #16 (the former-member grey circle is 1.61:1 on white. That's acceptable because it carries no information).

Scores: Idea 4 · Ownable 4 · Copy 4 · Surprise 4 · Craft 3

**REVISE.** Craft is below 4, so this can't SHIP. These are fixes, not a concept return.

## Defects

1. **#21. Names break at their own hyphen.** `preview-admin-people-1440.png` shows "Grace Adeyemi- / Williamson" and "Keisha Campbell- / Richards (you)". `admin-people-1280-fold.png` and `-1300-fold.png` show Grace the same way. The pack only reports 1280 and 1300, so it understates this. Fix: in display names, swap hyphens for U+2011 (non-breaking hyphen) at render time, or wrap each hyphenated surname in a `whitespace-nowrap` span. Apply it across the portal (directory, forum, People, person header, digest greeting) and recheck at 1280, 1300 and 1440.
2. **#21. "Team" alone on a line in the Ministries cell.** `admin-people-1280-fold.png` (Chloé: "Youth, Hospitality / and Welcome / Team") and `preview-admin-people-1440.png` (Grace: "...Hospitality and Welcome / Team"). The paragraph-widow measure misses `<td>` text. Fix: `text-wrap: balance` on the Ministries cell, plus a non-breaking space inside each ministry name ("Welcome&nbsp;Team"). Extend the widow check to table cells.
3. **#21. The digest splits a time range at the dash.** `preview-admin-digest-390.png` shows "Friday, March 19, 2027, 7:00 PM – / 9:30 PM". Fix: join the whole range with no-break spaces in the HTML (`7:00&nbsp;PM&nbsp;–&nbsp;9:30&nbsp;PM`), or put the time on its own line under the date. Do the same for the date-only line. Add "line ends on an en dash" to the strands check.
4. **#14. The person page shows the face twice.** `preview-admin-person-390-fold.png` and `-1440-fold.png`, plus the none and broken states: a 64px header circle and a 96px editor circle sit within about 250px of each other. Fix: on the person page, drop the header avatar whenever the editor card renders. Keep the 96px editor (see Q4).
5. **#12. The admin editor never asks for consent.** `preview-admin-person-1440-fold.png` has only "JPEG, PNG or WebP, up to 10 MB." Fix: add one line above the formats line: "Add a picture only with Jordan's OK. It should be a clear photo of them: no children, no group shots, no logos." Use the name, and keep it in the same subtext style as the My account policy line.
6. **#15. People rows are too tall, and the Account column has no order.** `preview-admin-people-1440.png` and `admin-people-1280-fold.png`: every row is about 225px, set by Picture (link), Suspend (button), Offboard (link) and Reset two-step sign-in (button) alternating down the column. At 60 staff that's roughly 13,500px of table. Fix: keep Picture and Suspend/Reinstate in the row, and move Offboard and Reset two-step sign-in to the person page, which already exists for rare and destructive actions. Rows should drop to about 110px. Keep the table starting at `xl` (Q1).
7. **#15. People below xl reads as one long form.** `preview-admin-people-390.png`: each person is about 540px of label/value pairs. A hairline separates one person from the next, and the name (16px) barely outranks the 12px section labels. Fix: one card per person with a 16–24px gap, the name at 18px, and Status shown next to the name instead of as its own labelled row. With defect 6 applied, cards fall to about 350px.
8. **#15. On short screens, the social links push Sign out away.** `social-short-1440x600-top.png`: at 600px, My account and Sign out sit below the fold while three social icons stay in view. Fix: pin the account row to the bottom of the sidebar (sticky footer). Let the nav and Follow Kingsway scroll above it. Re-run the 1440x600 e2e case, expecting Sign out in view with no scroll.
9. **#14/#15. `/events` buries the one-off events.** `events-filled-390.png` (8330px tall) and `events-filled-1440.png`: Sunday worship and Bible study fill most of the list, so "Community food drive" and "Youth night" are easy to miss. Fix: show weekly events once, in an "Every week" block above the months ("Sundays, 10:00 AM: worship, with opening prayer at 9:45 · Wednesdays, 7:00 PM: Bible study online"). List only dated one-off events by month. Drop the year from each date line, since the month heading already carries it.
10. **#12/#14. The empty `/events` state contradicts itself.** `events-empty-1440.png` and `-390-fold.png` say "No public events are on the calendar right now. Join us on Sunday." Fix: when there are no one-off events, still show the "Every week" block from defect 9, with the line "Nothing special on the calendar right now." under it.
11. **#17. The `/events` hero crops the speaker's head.** `events-filled-1440-fold.png` and `events-empty-1440.png`: the top of his head is cut off by the frame, and the nav runs across his face. It's intact at 390. Fix: set `object-position` on the `/events` PageHero to about `center 25%`, or pass a focal point, so the full head clears the nav at 1440. Get the client to confirm consent for this photo before launch.
12. **#17. Forum-list avatars aren't anchored to the same thing.** `preview-forum-1440-fold.png` and `preview-forum-390.png`: on "Watch Night" (Pinned) and "Consecration fast" (Locked) the avatar lines up with the badge, while on the other rows it lines up with the title. Fix: align the avatar to the title's first line on every row. Either the badge goes above the title row, outside the avatar–title flex, or the avatar gets a top offset equal to the badge height when a badge is present.
13. **#17 (minor). The account editor's circle floats at 1440.** `preview-account-1440-fold.png`: the 96px circle sits left in a 192px column, leaving about 110px of dead space before the text. `preview-admin-person-state-broken-1440-fold.png` squeezes the broken note into that column at about 30 characters a line. Fix: shrink the column to 96px plus a 32px gap, and move the broken-picture note into the text column above the formats line. Width stays constant, so M8's no-shift goal holds.
14. **#29. Evidence.** `meta-channel-focus-390.png` shows the tab bar over the post title and no visible focus ring. Either the focused "Youth" link sits under the tab bar, or the capture clipped wrong. Fix: recapture with the link scrolled clear, and confirm `scroll-padding-bottom` covers the tab bar on Updates. Run the Updates walk through `keywalk.mjs`. Check the new screens on a real iPhone (Safari) and log it, as Phase 2 did.
15. **Capture gap (Q7).** Capture the digest page with the test banner and the unfinished warning together before SHIP. They share one burgundy-tint style, so check they still read as two separate messages.

## Open questions in my lane

1. **People, 1280 to 1300.** The two widths now match, so the breakpoint isn't the problem. The 225px rows come from the Account column at every table width. Keep `xl` and fix the density (defect 6).
2. **Table semantics while stacked.** As built, it isn't right. Pick one: (a) keep one DOM and give it explicit roles (`role="table"`, `row`, `columnheader`, `cell`), keep `<thead>` in the accessibility tree with `sr-only` instead of hiding it, and mark the visible burgundy labels `aria-hidden`; or (b) render a `<ul>` of `<li>` with `<dl>` pairs below `xl`. I'd take (a): one source of truth, and the same reading order in both layouts.
3. **Forum meta wrapping at 390.** Leave it. "December 11, 2026 · Edited" on its own line reads cleanly, and forcing a break would add height to every post.
4. **The 96px initials.** 96 is right for the editor, because a person needs to judge their crop at that size, and the card is about the picture. The gold "KC" outweighs "Add a picture", but on a page whose job is the picture, that's acceptable. Show the face once on the person page (defect 4).
5. **Edge on the dark pairs.** Keep it on every circle. At 1px on navy, burgundy and navy-light it's barely visible (`preview-directory-1440-fold.png`, BC; `preview-directory-390.png`, SO), so it costs nothing, and one rule is easier to maintain than a conditional one.
6. **`/events` and the theme.** That's a separate brief, so don't add it here. Fix the structure first (defects 9 and 10).
7. **Combined digest states.** Yes, capture it (defect 15).
8. **Scrolling sidebar.** A scrolling sidebar is fine. Sign out scrolling out of view isn't. Pin the account row (defect 8).

## Re-review scope
Round 2 can be a spot-check: defects 1–15 against fresh captures at d664cea's successor. That means People at 390, 1280 and 1440; the person page in all four states; the forum list; `/events` filled and empty; the digest at 390 plus the combined state; `social-short-1440x600-*`; and the phone log.

LEDGER: no stamp. Status stays **not yet reviewed / REVISE**.
