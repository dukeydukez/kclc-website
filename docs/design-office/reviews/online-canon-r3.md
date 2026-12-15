# Design Canon review, "Online now", round 3

Reviewer: fresh Design Office standards reviewer (did not make the work). Evidence read: canon.md, online-canon-r2.md, EVIDENCE.md (Round 3 changes), contrast.json, widow-check.json, and the round-3 PNGs home-online-longname-768, home-online-8-375, home-online-8-768-viewport-with-tabbar, home-row-closeup (focus-home-more-375), directory-online-768, directory-online-empty-375, directory-online-filter-search-1440, account-switch-on-768.

## 1. BLOCK (Q1 to 5)
No BLOCK fails. Not "back to concept".
- #1 PASS: "Let every staff member choose whether admins can see they're here."
- #2 PASS: Dwayne's two quoted lines (Dec 14, 2026) and the staff-trust insight chain.
- #3 PASS, close: the dot is a category convention; the staff-held switch, the plain help line and the Kingsway/KCLC shell are the ownable part.
- #4 PASS: one message across three touchpoints.
- #5 PASS: matches the brief (admin-only, on by default, owner can switch off).

## 2. Other fails
- #22 FAIL: dot and ring still not seen on a real photo. Substitute is three generated shapes at lg plus synthetic md and sm. Honest accounting, but the canon wants the real image.
- #29 FAIL: Playwright at 375, 768, 1440 only. No phone, projector or paper evidence.

## 3. Passes
6 to 21, 23 to 25, 30 pass. 26, 27, 28 N/A (no mark, one-off, no data).
- #14 now passes: empty state is one box with no count line (`directory-online-empty-375`). With search "Samuel" the count line and "Nobody matches that search." are different messages, not redundant.
- #9 now passes: "+N" is underlined at rest and reads as a link (`focus-home-more-375`).
- #18/#14 close, N1 fixed: "Oluwaseun" is whole at 768 (`home-online-longname-768`). At 375 it still truncates; acceptable, the link keeps the full name as its accessible name.
- #21: 4 widow flags, all the same pre-existing fixture email hyphen break on Account at 375. Zero on new copy.
- #12: help line states the 10-minute grace; filter empty state no longer claims "nobody online" under a search or ministry.
- #2/#23 close: dot colour has a job (presence) and a text twin (sr-only "Online"); dot vs navy face 2.96:1 is rescued by the white ring (15.93:1).

## 4. Round 2 defects, status
| # | Status |
|---|---|
| Q22 | OPEN. Needs the client, see section 6. |
| Q29 | OPEN. Needs the client, see section 6. |
| N1 truncation at 768/1440 | FIXED (seen in the 768 render; 54 px item, whole name). |
| N2 "+N" cue | FIXED (underline at rest, 44 x 44, focus ring kept). |
| N3 "Showing 0 people." | FIXED (empty-state render shows none). |
| N4 floating tab bar | FIXED. Full pages carry no fixed bars; separate viewport shots keep the bar where it sits (checked the 768 viewport shot: bar docked at the bottom, not mid-page). |
| N5 track snaps | ACCOUNTED FOR. Controller ruling stands: project rule is animate only transform and opacity, so the track colour snaps and only the thumb travels. It is a deliberate, documented constraint, the thumb frames are labelled (x686, 674, 667, 666) and reduced motion lands at rest. Not a canon fail. A reviewer could still call the snap slightly abrupt; I rate it accepted.

## 5. New defects
None blocking. Two notes, no action required for SHIP:
- "Online now" checkbox looks louder than the Ministry select because of the filled navy box. Computed type is identical (600, 14 px, #131537). Judgment call; I leave it.
- At 375 the Account switch is still below the first screen; the `#online` deep link from What's new covers the entry. Settings page, acceptable.

## 6. What closes Q22 and Q29 (client only)
- Q22: one consented real photo, Dwayne's own portrait, uploaded through the portal's own avatar flow on the branch preview, then screenshots of the real Directory card at lg showing the dot and white ring on that photo. Need three crops: the actual portrait on a light-backed area, a dark-backed area (crop the avatar so the dot sits over dark clothing or background) and, if possible, a busy area. Add measured dot vs image and ring vs image ratios as in `dot-test-avatars-4x`. Pass if the ring is at least 3:1 against the pixels under it and the dot reads at 1x.
- Q29: screenshots taken on a real iPhone and a real Android phone from the branch deploy or the preview routes: Home with the Online now row (6 faces and "+2"), Directory with dots and the filter ticked, Account with the switch on and off. Taken at the device's native size (no zoom), plus a one-line note of device and browser. Pass if the dot, the 12 px first names and the switch are legible and tappable at that size.

## 7. Scores
Idea 4, Ownable 4, Copy 4, Surprise 4, Craft 3.

Craft stays at 3 only because Q22 and Q29 lack evidence. Every craft fix from r2 is closed.

## 8. Verdict: REVISE
Not a design rework. All design defects are fixed or ruled. SHIP follows once Q22 and Q29 are evidenced, provided the real photo and phone captures show nothing new (Craft would move to 4, every other score is already 4). If the real photo shows the ring failing 3:1 on a busy area, that becomes a new craft fix, otherwise no further round is needed beyond a quick evidence check. Until then the piece stays labelled "not yet reviewed on device".
