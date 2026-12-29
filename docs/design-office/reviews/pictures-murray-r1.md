# Design Office: Idea and Campaign head (Murray lens), KCLC staff portal, profile pictures + /events + admin digest + Follow Kingsway, round 1

I reviewed HEAD d664cea from `portal-pictures.md` and opened these renders myself, at both widths: account (none, picture, crop), admin person (picture, none, broken, missing), directory, forum list, thread as admin, People (390, 1280, 1300, 1440), `/events` filled and empty, digest (send, test, unfinished, as staff), and the Follow Kingsway captures (More sheet 390, 1440x600 top and bottom). I didn't make this work.

```
VERDICT: REVISE
SCORES: Idea 4/5  Ownable 4/5  Copy 3/5  Surprise 4/5  Craft 3/5
GATES: Insight [pass, inherited]  Idea-as-verb [pass, inherited]
       Ownable [pass]  Hook-with-payoff [pass]
DEFECTS:
1. preview-admin-person-*-390/1440 - the admin editor has no policy line, and nothing on screen says the admin needs the person's OK, although the brief depends on it. Under "Profile picture", above the formats line, add: "Add a picture only with Jordan's OK. The same rules apply: a clear photo of them, no children, no group shots, no logos."
2. events-filled-390/1440 - weekly Sunday worship and Bible study fill 22 of 29 entries and bury the three one-off events (food drive, youth night, prayer breakfast). Put an "Every week" block above the first month (Sundays: worship, 10:00 AM to 12:00 PM, main church area. Wednesdays: Bible study online, 7:00 to 8:00 PM). Then list only the dated one-off events by month. Treat as a series any event with the same title, weekday and time three or more times in the window.
3. preview-admin-people-1440-fold, admin-people-1280/1300-fold - "Grace Adeyemi- / Williamson" breaks at its hyphen at 1440 too, not only at 1280 and 1300. When rendering names, swap "-" for a non-breaking hyphen (U+2011) in the People name cell, the directory and the forum.
4. preview-admin-people-1440-fold - rows run 225px, so you see three of about 60 staff per screen. The Account column stacks four controls. Make the name the link to the person page and drop the separate "Picture" link. Set "Suspend" and "Reset two-step sign-in" side by side, with "Offboard" as a link beneath them. Target a row of 120px or less.
5. preview-account-1440-fold, preview-admin-person-1440-fold - the 192px picture column leaves about 110px of dead space between the 96px circle and the buttons that act on it. Set the column back to 96px (w-24) and move the broken-picture note into the right column, as its first line.
6. preview-admin-person-*-1440/390 - the same face appears twice: 64px in the header and 96px in the editor. On the person page, drop the header avatar. The editor circle is the face.
7. preview-forum-1440-fold, preview-forum-390-fold - on Pinned and Locked rows the avatar lines up with the badge. On every other row it lines up with the title. Move the badge into the meta line ("Pinned · General · Elena Rossiter") so every avatar sits on the title's first line.
8. social-short-1440x600-top/-bottom-focus - Follow Kingsway pushes My account and Sign out below the fold on short windows (a 1366x768 laptop is about 650px tall). Move the Follow Kingsway row under the account row, as the sidebar's last item. Then the social icons are what scrolls away, not Sign out.
9. preview-admin-digest-state-* - test mode plus an unfinished run is a real live combination, and it has no capture. Add a `?state=test-unfinished` preview and capture it at 390 and 1440 before SHIP.
```

## Gates
- **Insight and Idea-as-verb: pass, inherited.** The pack quotes Phase 1's passed sentence and adds one ingredient under it rather than a second idea. That's the right call for a feature round.
- **Ownable: pass.** Cover the crest and Kingsway still owns the work in three places. The theme line runs under the Directory and Forum h1s, next to the faces. The initials come in fixed navy, burgundy and gold pairs. The fixture art is drawn from brand shapes. `/events` passes only through its hero photo (see below).
- **Hook-with-payoff: pass.** The hook is still home opening on the month's theme. The payoff is the Directory and Forum, where the "Manifest" line sits directly above faces. "The year Kingsway set together" now shows the people you set it with.

## Scores under 4
| Score | Why | What moves it to 4 |
|---|---|---|
| Copy 3 | The account policy line is the best copy in the round. "A former member" and "Join us on Sunday." are right. But the admin side is silent on consent, and `/events` is a list of the same two lines repeated | Defects 1, 2 |
| Craft 3 | One system held across every screen, with no overflow. But People density, the hyphen break, the dead gap, the double face and the forum avatar misalignment are visible in the renders | Defects 3 to 7 |

Surprise is 4. A faces feature is expected. Two moves aren't: the initials in church colour pairs, and the former member shown as a plain grey circle with no name. That treatment is dignified, and staff won't expect it.

## Open questions in my lane
1. **Admin editor policy line:** yes, it needs one. Defect 1 gives the wording.
2. **`/events` hero photo (`/community.jpg`):** keep it. It's the only ownable cue on the page: their stage, their tagline, their pastor. Swap in a generic image and the page could belong to any church. Before launch, get a written OK from KCLC's media team that the person pictured has cleared its use on the public site. That's an open condition, not a design defect.
3. **Scrolling sidebar:** acceptable as a fallback, but the order is wrong (defect 8).
4. **People layout:** the table starting at `xl` is fine. The density isn't (defect 4). For Q2, below `xl` I'd render a `<ul>` of cards rather than a block-displayed table. The canon head should rule on semantics.
5. **96px initials (Q4):** keep 96 in the editor. It previews what the crop will produce. Show the face once on the person page (defect 6).
6. **`/events` and the theme (Q6):** that's a separate brief. Don't add staff theme language to the public page in this round.
7. **Forum date line (Q3):** no. The date doesn't need its own line now that the dots are clean.

## Withdrawn, not reopened
"(blackout)" in the digest key dates was ruled KCLC's own term in Phase 2 r2. It isn't a defect here.

## Open conditions (not passes)
- Written consent on file for the `/events` hero image.
- The Phase 2 conditions still stand: KJV monthly verses labelled "(KJV)", a real-inbox digest test, and Dwayne's real-phone check.
