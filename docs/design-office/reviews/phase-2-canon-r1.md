# Design Office: canon review, round 1. KCLC staff portal Phase 2 (HEAD b4570f3)

Reviewer: fresh canon reviewer. Standard: canon.md. I looked at the fold renders myself for the forum (list, every category, empty, admin, More sheet), new thread, thread (normal, removed), plans (board, lead), offboard (confirm, done), admin Ministries, account, the event form, and both digests at 390 and 600. I read `phase-2-measure.json` and checked the copy in source. Phase 1's system is the bar: canon r3 and r4, SHIP at 08bbd59.

## Verdict (canon format)

**BLOCK (1 to 5): none failed.** The idea carries over from Phase 1. The portal is Kingsway's own room, and the month's theme travels into the digest ("March theme") and the event form.

**Fails (craft):**
- #17 FAIL: on plans, a row with no folder leaves Save stranded about 600px from Status at 1440.
- #20 FAIL: the offboard hint runs about 130 characters on one line at 1440.
- #21 FAIL: forum meta strands "7 / replies" and splits dates at 390. The digest leaves "·" hanging at the line end on every event at 390, the same defect Phase 1 fixed on home.
- #27 FAIL: the digest band reads "KCLC STAFF PORTAL" in sans caps, not the portal's Kingsway lockup. Admin Ministries uses 33px controls and a gold primary button; the rest of the system uses 44px controls and navy.

Pass: 1–16, 18, 19, 22–25, 28, 30. N/A: 26. Open condition: #29.

Scores: Idea 4 · Ownable 4 · Copy 4 · Surprise 4 · **Craft 3**

**Verdict: REVISE.** Fix the seven defects below and re-run the measure with Phase 1's stranded-word check.

**Unreviewed:** `/events` (Task 10) and the admin digest preview (Task 8). They have no captures, and this verdict doesn't cover them.

## Defects (route · width · exact fix)

| # | Q | Route | Width | Defect | Exact fix |
|---|---|---|---|---|---|
| D1 | 21 | `/portal/preview/forum` and every category list (`ForumScreen.tsx` line 48) | 390 | The meta line is one string, so it breaks anywhere. Render shows "· 7" at a line end and "replies" on the next line. "Started December / 11, 2026" also splits. | Render each segment (author, "Started {date}", "{n} replies", "Last activity {date}") as its own `<span className="whitespace-nowrap">`. Put the " · " separator at the start of the following span, so a line never ends on "·" and a number never leaves its noun. |
| D2 | 21 | `/portal/preview/forum/thread` (all states) | 390 | Meta line "· December 11, / 2026 · Edited" splits the date. | Use the same nowrap treatment on the date and "Edited" segments as D1. |
| D3 | 21 | `digest-staff.html`, `digest-leadership.html` (`digest/template.ts` line 79) | 390 | Every event's meta ends "10:00 AM ·" with the ministry stranded on the next line. Also "March / 15, 2027" in the intro and "Palm Sunday / (blackout)". | Wrap the label as `<span style="white-space:nowrap">· ${ministry}</span>`. Put `&nbsp;` between month and day in every formatted date, and before "(blackout)". At 600 nothing changes. |
| D4 | 20 | `/portal/preview/admin/offboard` (`OffboardForm.tsx` line 71) | 1440 | The `text-xs` hint "Events only move to someone who leads…" runs about 130 characters on one line, against canon's 45 to 75. Phase 1 held hints to 64 or fewer. | Add `max-w-[56ch] text-pretty` to the hint `<p>`. |
| D5 | 17 | `/portal/preview/plans?as=lead` (Prayer row) and `/portal/preview/plans?form=none` | 1440 | With no folder, the Plan file select drops out. Save stays pinned to the right edge with an empty gap, which breaks the row grid the Youth row sets. | Keep the empty file column in the grid, or set the row to `justify-start` so Save sits right after Status, as it does at 390. |
| D6 | 27 | Digest email band (`email/templates.ts`, shared by every portal email) | 390 and 600 | The band reads "KCLC STAFF PORTAL" in Arial caps, the only surface in the system without the portal's lockup. **Ruling on the maker's item 5:** change it. It's one template, so it fixes every portal email at once, and nothing splits. | Replace it with the sidebar lockup: "Kingsway" in Georgia 22px white, then "STAFF PORTAL" in 11px bold, letter-spacing 0.18em, gold #E8B820, on navy. Keep the gold top rule. Optional: the crest as a hosted PNG, 28px, alt "Kingsway". |
| D7 | 27 | `/portal/preview/admin/ministries` (Phase 1 admin form code, first seen here) | 390 and 1440 | Selects 33px, inputs 34px, buttons 32 to 34px, "Edit details" 20px. "Add ministry" is a gold primary button, but every other primary (New thread, Save, Open the planning form) is navy. | Use the shared 44px control classes (`min-h-11`) the forum, plans and offboard forms already use, and make "Edit details" a 44px row. Make "Add ministry" the navy primary. Check the other Phase 1 admin forms (Folders, Key dates, People) for the same styles and fix them in the same commit. |

## Rulings on the maker's open items
- **5, the header band:** change it (D6).
- **7, no verse on the theme line:** content, not design. It's the same open item as Phase 1 (M5).
- **9, the Markdown hint:** keep it as it is on both forms. Phase 1 canon passed the identical hint (#13), and it doesn't block posting. Revisit it only if pilot staff trip on it.
- **11, the 4xl column at 1440:** accepted. It's Phase 1's reading width, and admin keeps its own wider width, as in Phase 1.
- **13, disabled "Save member" at 4.68:1:** passes. No action.

## Process note
Phase 1's measure reported a "strands" count. This pack's measure doesn't, and that's why D1 to D3 got past a "0 widows" result. Restore the stranded-word check (a line ending on "·" or on a bare number, and a date split across lines) in `capture.mjs`, and report it per route in round 2.

## Open condition (doesn't block SHIP, must close before the pilot)
**#29, real medium:** Phase 1's iPhone Safari check still stands. For Phase 2, add a real test digest sent to Gmail on iPhone and Outlook on Windows, with screenshots logged in the pack. That's the only proof of the email in its inbox (#6) and of the Calibri-to-Arial fallback (#19).

LEDGER stamp: none this round.
