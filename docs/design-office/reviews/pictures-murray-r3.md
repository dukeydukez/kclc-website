# Design Office: Idea and Campaign head (Murray lens), KCLC staff portal, profile pictures + /events + admin digest + Follow Kingsway, round 3

Spot-check of my round 2 defects against the fix-wave captures (harness at fe07fdf plus 58ef7d4, real build at fe07fdf). I opened every render named below myself. I didn't make this work.

```
VERDICT: SHIP
SCORES: Idea 4/5  Ownable 4/5  Copy 4/5  Surprise 4/5  Craft 4/5
GATES: Insight [pass, inherited]  Idea-as-verb [pass, inherited]
       Ownable [pass]  Hook-with-payoff [pass]
DEFECTS:
None open in this lane.
```

## Round 2 defects

| # | Defect | Result | Render checked |
|---|---|---|---|
| 1 | Former member's grey circle collapses in the forum list; that title starts at x=348 | **Fixed.** "A quiet room for parents during the 11:00 service" has its silver circle back, the same size as the faces above and below it, and the title lines up with the other four. At 390 the circle and title sit at the same left edge as every other row (full-page shot; the fold ends at the third thread). The pack's measurements (32x32, every title at x=380 and x=80) match what I see, and the SHAPES and FORUM checks in `capture.mjs` now fail the run if either comes back | `preview-forum-1440-fold`, `preview-forum-390`, `preview-forum-390-fold` |
| 2 | "(you)" stranded on a third line in People | **Fixed per the controller's ruling.** The row reads "Keisha / Campbell-Richards", then "Youth Pastor · You" in the role line, left-aligned with the name. Nothing sits alone | `preview-admin-people-1440-fold`, `admin-people-1280-fold` |

## Glance at the rest of the wave (my lane only)
- **Public footer** (`events-filled-1440`, `-390`): it looks the same as before, which is right for a change to heading levels and focus rings only. The gold-on-navy section labels, the tagline and the social row are untouched, and the h2 change has no visible cost.
- **Sidebar fade** (`social-short-1440x600-top`, `sidebar-fade-mid-1440x600`): it's navy into navy, so it only shows over content passing beneath it. In the mid-scroll shot it softens "Follow Kingsway" at the box's edge. It's quiet furniture and doesn't compete with the theme. Its motion is screen and motion's call.
- **Person page** (`preview-admin-person-1440-fold`): consent line, formats line and the Account card all hold. There's no capture of the pending or self states. I read 7b40e3d instead: pending drops the Account card, and self drops the consent line. Both changes only remove content, and unit tests cover them.

## Scores
- **Craft 4 (up from 3).** The regression on the screen staff open most is gone, and the harness now catches it. People reads clean at 1280 and 1440.
- Idea, Ownable, Copy and Surprise hold at 4 for the same reasons as round 2.

## Notes, not defects
- **Self state copy.** When an admin opens their own person page, the editor now shows only "JPEG, PNG or WebP, up to 10 MB". The admin path never shows the policy line ("A profile picture is a clear photo of you…"), so removing the consent line leaves no picture rule on that screen. Optional fix: when `consent` is false, show the policy line, as My account does. An optional `?state=self` and `?state=pending` capture would make that state visible to the next reviewer.
- At 1440 the name column still wraps "Keisha / Campbell-Richards" and "Grace / Adeyemi-Williamson" even with room in the table. It's tidy now, so it's not a defect, but a wider name column would let both sit on one line.
- Canon #29 (real-phone check) is still Dwayne's to clear before the LEDGER SHIP line. This seat doesn't hold it.
