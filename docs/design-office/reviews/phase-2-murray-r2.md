# Design Office: Idea and Campaign head (Murray lens), KCLC staff portal Phase 2, round 2

Re-reviewed at HEAD 1b825fe, working from "Design Office round 1: fix wave 1" and the new "Idea, ingredients and touchpoint map" section of portal-phase-2.md. I opened these recaptured renders myself: digest-leadership-600 (full), digest-staff-390-fold, preview-forum-390-fold, preview-plans-1440-fold, preview-plans-as-lead-1440-fold, preview-forum-thread-as-admin-1440-fold and preview-forum-new-category-prayer-and-needs-390-fold. I didn't make this work.

```
VERDICT: SHIP (screens reviewed; /events and the admin digest preview not yet reviewed)
SCORES: Idea 4/5  Ownable 4/5  Copy 4/5  Surprise 4/5  Craft 4/5
GATES: Insight [pass, inherited]  Idea-as-verb [pass, inherited]
       Ownable [pass]  Hook-with-payoff [pass]
DEFECTS (open, minor, none holds a score below 4):
1. digest-staff/leadership.html, 390 - the meta lines now wrap before the separator, so lines open on "· Church-wide" and "· Youth · Manifest Growth" and read like stray bullets. In the template, put the date and time on one line and "Church-wide" or "Youth · Manifest Growth" on its own line below, with no leading dot.
2. /portal/preview/forum (list and categories), 390 - same pattern: "· 7 replies · Last activity..." and "· Started December 11, 2026 · 3 replies" open lines with a dot. Below sm, render the meta as two lines with no leading dot: "Category · Author" on the first, "N replies · Last activity <date>", with "Started <date>" dropped, on the second.
```

## Hook-with-payoff: now passes
The hook is home opening on the month's theme. Phase 2's new screens now follow through, and I checked each one in the renders:
- **Plans:** "Manifest Growth · Manifest Provision · Manifest Impact" sits under "Ministry plans" on the board and the lead view (both at 1440). The 2027 board now names the year it plans for.
- **Forum:** the same line sits under "Forum" at 390.
- **Digest:** "March theme: Life Management" is set in Georgia directly under "Your week at Kingsway", above the greeting. "Youth worship night" carries "· Youth · Manifest Growth". This is the one touchpoint that reaches staff outside the portal, and it now opens on the theme.

The touchpoint map leaves offboard and My account out of the theme on purpose. I agree: a theme line on offboarding would be decoration on a hard moment.

## Round 1 defects
| # | Defect | Verdict | Evidence |
|---|---|---|---|
| 1 | No Phase 2 ingredients or touchpoint map; "church's own room" wording | Fixed | Pack: Phase 1's passed sentence quoted; six touchpoints, each with how it carries the theme or why it doesn't |
| 2 | Plans never names the year | Fixed | plans-1440-fold, plans-as-lead-1440-fold |
| 3 | Forum has no theme line | Fixed | forum-390-fold |
| 4 | Digest theme a grey 13px label | Fixed | digest-leadership-600: Georgia, under the h1, ahead of the greeting. The verse slot stays empty until KCLC sends the verses |
| 5 | Digest drops the Manifest priority | Fixed | "Youth · Manifest Growth" on Youth worship night |
| 6 | "KCLC STAFF PORTAL" band | Fixed | Both digests: "Kingsway" in Georgia white over gold letterspaced "STAFF PORTAL", gold top rule kept. It now matches the sidebar lockup |
| 7 | "Palm Sunday (blackout)" | Accepted as ruled | It's KCLC's own term and appears in admin key dates and seeded data. Staff will know it. I withdraw the defect |
| 8 | Raw Markdown hint | Fixed | new-thread-390-fold: "Leave a blank line between paragraphs. Start a line with a dash for a list." |
| 9 | Plan file shown twice | Fixed | plans-as-lead-1440-fold: one select with "Open" beside it. The Prayer card keeps Save next to Status |
| 10 | Thread meta tight under the h1 | Fixed | thread-as-admin-1440-fold: a clear gap between title and meta |
| 11 | Admin viewer was Elena | Fixed per pack | Edit no longer sits on another person's reply in the fold. Pack and fixtures test name Keisha |

## Scores
- **Idea 4:** Phase 2 now carries Phase 1's idea onto its own working screens, and it says where it doesn't and why.
- **Ownable 4:** with the crest covered, the Manifest line on forum and plans and the Kingsway lockup with the month's theme in the digest still belong only to KCLC.
- **Copy 4:** the digest's opening ("Your week at Kingsway", then the March theme) explains itself in one read. The offboard checklist and the Prayer & Needs line hold, and the hint now speaks plain English. A 5 needs the KJV verse under the theme.
- **Surprise 4:** the move is small, which fits a daily tool. The Monday email leads with the month's theme instead of a list, and events say which priority they serve.
- **Craft 4:** one system with Phase 1. The lockup now runs from the sidebar into the inbox. Two minor wrap defects are open.

## Not reviewed (Phase 2 as a whole can't SHIP until these pass)
- `/events`, filled and empty (Task 10).
- Admin digest preview, leadership and `?as=staff` (Task 8).

## Open conditions (not passes)
- KJV monthly verses from KCLC, labelled "(KJV)", in the digest verse slot and on home.
- A real-inbox digest test (Gmail on iPhone, Outlook on Windows) to prove the Georgia band and the Calibri fallback.
- Dwayne's real-phone check.
- One render dated 2027 (for example `?date=2027-03-15`) of forum and plans at 390, showing the month theme replacing the Manifest fallback line.
