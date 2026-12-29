# Design Office: Idea and Campaign head (Murray lens), KCLC staff portal Phase 2, round 1

Reviewed at HEAD b4570f3 from portal-phase-2.md, phase-2-measure.json and the phase-2 renders. I opened these myself: forum list (390, 1440, Prayer & Needs, empty), new thread 390, thread 390 and admin 1440, plans 1440, 390 and lead 390, offboard confirm 1440 and checklist 390, account 1440, event form 1440, and both digests (staff 390, leadership 600). I'm a fresh reviewer. I didn't make this work.

```
VERDICT: REVISE
SCORES: Idea 3/5  Ownable 3/5  Copy 3/5  Surprise 3/5  Craft 4/5
GATES: Insight [pass, inherited]  Idea-as-verb [pass, inherited]
       Ownable [pass, narrow]  Hook-with-payoff [fail]
DEFECTS:
1. portal-phase-2.md - no Phase 2 ingredient list or touchpoint map, and the brief restates "the church's own room", the framing Phase 1 round 1 rejected. Quote Phase 1's passed sentence ("Frame every staff task with the month's theme...") and map forum, plans, digest, offboard, account and event form, one line each on how each carries the theme or why it deliberately doesn't (offboard).
2. /portal/preview/plans (all 3 states), 390 + 1440 - the 2027 plan board never names the year it's planning for; with the crest covered it's any org's status tracker. Put the existing ThemeLine under the h1, home's wording "Manifest Growth · Manifest Provision · Manifest Impact" (month theme from January 1).
3. /portal/preview/forum (list and categories), 390 + 1440 - no theme line, unlike files and directory. Add the same ThemeLine under the "Forum" h1.
4. digest-staff/leadership.html, 390 + 600 - "March theme: Life Management" is a grey 13px label, the weakest type in the one touchpoint that reaches staff outside the portal. Set it directly under the h1 in Georgia 19px navy, and add the month's verse labelled "(KJV)" beneath once KCLC supplies it.
5. digest, 390 + 600 - "The week ahead" shows ministry but drops the Manifest priority the portal tags by hand. Append it when set: "· Youth · Manifest Growth".
6. digest band, 390 + 600 - "KCLC STAFF PORTAL" in Arial caps is the only surface that doesn't use the portal's lockup. Ruling: in templates.ts, set "Kingsway" in Georgia 20px white over "STAFF PORTAL" in gold letterspaced caps, for every portal email.
7. digest key dates, 390 + 600 - "Palm Sunday (blackout)" puts booking jargon on a holy day. Change to "Palm Sunday (no other events)".
8. /portal/preview/forum/new and /forum/thread, 390 + 1440 - the hint shows raw "**bold**, *italic*, [link text](https://...)". Ruling for this and PostForm.tsx: "Leave a blank line between paragraphs. Start a line with a dash for a list.", with full syntax behind a "Formatting help" disclosure.
9. /portal/preview/plans (board and lead), 390 + 1440 - each editable card shows the file twice (the "Plan file:" link and a select on the same file). On editable cards drop the static line and put an "Open" link beside the select.
10. /portal/preview/forum/thread (all states), 390 + 1440 - the meta line sits tight under the h1 and reads as part of the title. Add 12px top margin (mt-3) to the meta line.
11. /portal/preview/forum/thread?as=admin, 1440 - Edit and "Attach a file" sit on Elena Rossiter's reply because the forum's ADMIN_VIEWER is Elena, while every other preview's viewer is Keisha. Make ADMIN_VIEWER Keisha in forum/fixtures.ts and give that reply to her.
```

## Gates
- **Insight and Idea-as-verb: pass, inherited.** Phase 1's chain ("do paperwork for the calling, never for the paperwork") and sentence passed rounds 2 to 4. Phase 2 adds no new chain, which is fine for an extension, but defect 1 has to tie the new screens to it.
- **Ownable: pass, narrow.** The digest ("Your week at Kingsway", the March theme) and the navy-and-gold shell hold it. Forum and plans pass the logo swap only through fixture content (Watch Night, Consecration fast), and fixtures don't ship.
- **Hook-with-payoff: fail.** The hook is home opening on the month's theme. Phase 2's new working screens don't pay it off: plans, the screen literally about 2027, never names the year's priorities; forum drops the theme line; the digest buries it. Defects 2 to 5 restore it.

## Scores under 4
| Score | Why | What moves it to 4 |
|---|---|---|
| Idea 3 | The inherited idea is sound, but Phase 2 doesn't extend it to its own screens | Defects 1 to 3 |
| Ownable 3 | Forum and plans read as any church's, or anyone's | Defects 2, 3, 6 |
| Copy 3 | Offboard copy is the best in the portal ("Their past posts and files stay."). The Prayer & Needs line matches the brief word for word. The theme line, the markdown hint and "(blackout)" hold it down | Defects 4, 7, 8 |
| Surprise 3 | A familiar forum, board and email. The one move on offer is the digest leading with the month's theme and verse, and events carrying their priority | Defects 4 and 5 |

Craft is 4: one system with Phase 1, restraint held, no overflow, no widows, contrast 4.68:1 or better.

## Not reviewed
- `/events` (Task 10): 404 at HEAD. No render.
- Admin digest preview (Task 8): no page exists. No render.
Both need their own round before Phase 2 can SHIP.

## Lane notes (for the other heads)
- Admin Ministries controls at 32 to 34px and "Edit details" at 20px (pack finding 12) are a Phase 1 form surfacing now; canon and the Mark and System head should rule.
- Right edges differ at 1440: account and event form end at 1080, forum and plans at 1208, offboard at 1384.
- Access copy holds: nothing in Phase 2 offers the portal to volunteers. No em dashes; the digest's time ranges use en dashes.

## Open conditions (not passes)
- KJV monthly verses from KCLC (also gate Phase 1's Copy score).
- A Windows/Outlook render of the digest with Calibri.
- Dwayne's real-phone check.
