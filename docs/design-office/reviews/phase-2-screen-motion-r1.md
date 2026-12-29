# Design Office review, round 1: screen and motion standard, KCLC staff portal Phase 2 (HEAD b4570f3)

I'm a fresh reviewer. I didn't make the work. I checked it against `screen-motion.md`, and Phase 1's approved pack (`portal-launch-final.md`, plus its screen-motion r2 verdict) set the bar for system consistency.

**What I read:**
- `portal-phase-2.md`;
- `phase-2-measure.json`, every route and width, including the full tap lists;
- `e2e/overflow.spec.ts`;
- the `08bbd59..b4570f3` src diff, checked for motion;
- `digest-staff.html`.

**Renders I opened myself:**
- forum at 390 and 1440;
- the More sheet;
- thread `?as=admin` at full 390, and `?state=attachments` at 1440;
- new thread in its error state at 390;
- plans at 390 and full 1440, and `?as=lead` at 390;
- offboard confirm and `state=done` at full 390;
- admin Ministries at full 390;
- account at 390;
- digest staff at 390 and digest leadership at 600.

**Discipline row:** Website (Q14 to 17, 19, 20). The digest email is held to 15 to 17. Q1 to 13 and Q18 are N/A.

**Unreviewed (pending in the pack, so not covered by this verdict):**
- `/events`, filled and empty (Task 10);
- the admin digest preview, leadership and `?as=staff` (Task 8).

## Verdict

**BLOCK items: none failed.**
- **#17 PASS.** The worst text is 4.68:1, on the disabled "Save member" button. Everything else is 6.67:1 or better. The email is 7.3:1.
- **#19 PASS.** Phase 2 adds two transitions: the tab marker and the "Attach a file" chevron. Both carry `motion-reduce:transition-none`, the global reduced-motion rule covers them too, and nothing flashes.

**Other fails:**
- **#20 FAIL.** The pack has no Lighthouse run for any Phase 2 route and no full keyboard pass. The e2e focus walk stops after 10 tab stops on the forum and 5 on the thread, it never walks plans, offboard, admin Ministries or account, and the pack holds no run output from it.
- **#15 FAIL.** The admin Ministries controls are 32 to 34 px tall, off the 44 px control scale every other portal form uses. The digest header is set in 14 px Arial capitals, off the portal's masthead type.

**Passes:**
- **#14:** the forum and plans name the room and give one action above the fold.
- **#16:** the crest, "Kingsway", the theme line and the Prayer & Needs guidance wouldn't fit another church.
- **#17**, see above.
- **#19**, see above.

**Scores:** Idea 4 · Ownable 4 · Copy 4 · Surprise 4 · Craft 3

**Verdict: REVISE.** Craft is 3. Fix defects 1 to 3 below and re-run the measures; 4 to 9 are minor and can go in the same wave.

## Defects

| # | Route | Width | Defect (measured) | Exact fix |
|---|---|---|---|---|
| 1 | Forum list, thread `?as=admin`, new thread, plans `?as=lead`, offboard (all 5 states), admin Ministries, account | 390 and 1440 | No Core Web Vitals and no full keyboard pass for Phase 2 (#20) | Use Phase 1's method. Run Lighthouse mobile 3 times on forum, thread `?state=attachments`, plans and offboard `?state=done`, and record LCP, CLS and TBT. Tab from load until focus leaves the document on every listed route. Record each stop's ring contrast, its clearance above the tab bar (bar top y=787 at 390), and any traps. Remove the 10 and 5 stop caps in `overflow.spec.ts`, and paste the e2e run result (passed and failed counts) into the pack. |
| 2 | `/portal/preview/admin/ministries` (other admin forms likely the same) | 390 and 1440 | Selects 33 px tall ("Choose a person" 188x33, Role 65x33), inputs 34 px, buttons 32 to 34 px ("Add ministry", "Save ministry", "Save member", "Remove", "Archive ministry"). They pass the 24 px minimum and break the 44 px system (#15). This is the maker's finding 12, confirmed. | Put `min-h-11` on the shared admin input, select and button classes, the same 44 px the forum, plans and account controls already use. Re-measure People, Folders, Key dates and Approvals at 390 afterwards. |
| 3 | Same route | 390 and 1440 | "Edit details" summary is 20 px tall (310x20 at 390, 1024x20 at 1440) | Copy the "Attach a file" summary pattern: `flex min-h-11 items-center`. |
| 4 | Same route | 390 and 1440 | "Add ministry" is a gold-filled button. Every Phase 2 primary is navy ("New thread", "Save", "Post reply"). Two primary styles in one system. | Use the navy primary button. |
| 5 | Admin sub-navigation on offboard (all states) and admin Ministries | 390 | "Audit log" wraps alone onto a second row under five items | Lay the nav out as `grid grid-cols-3` below `sm`, giving two rows of three, and keep the 44x44 minimum. |
| 6 | Digest email, staff and leadership | 390 and 600 | `<html>` has no `lang`, and there is no `<head>`, `<title>`, viewport or colour-scheme meta | In `templates.ts`, open with `<html lang="en">`. Add a `<head>` with charset, `width=device-width` viewport, `color-scheme: light`, `supported-color-schemes: light`, and `<title>Your week at Kingsway</title>`. |
| 7 | Digest email header band (shared by all portal emails) | 390 and 600 | "KCLC STAFF PORTAL" in 14 px Arial capitals. It's the weakest brand moment in Phase 2 and doesn't match the portal masthead. The maker deferred it as a brand call; my call is to fix it. | Set "Kingsway" in Georgia at 20 px white, with "STAFF PORTAL" under it at 11 px, gold #E8B820, letter-spacing 2 px. That's the portal masthead in text (gold on navy is 9.5:1). Make the change once in `templates.ts` so every portal email gets it. |
| 8 | Digest email | 390 and 600 | Event titles are bold and underlined. Update and forum titles are regular weight and underlined. | Use one link style for every item title: bold and underlined. |
| 9 | New thread and thread reply (and the updates post form) | 390 | The Markdown hint shows raw syntax at 12 px over two lines. The maker deferred it as a design call. | Keep the one shared hint, and set each syntax sample in a monospace chip so it reads as an example, not stray asterisks. Change `PostForm.tsx` and the forum together. |

**Checked and accepted:**
- **Disabled "Save member" at 4.68:1.** It passes, and disabled controls are exempt anyway.
- **More sheet at 390.** It's 358x48 per item, focus moves to Forum when it opens, and Escape returns focus to More. Still to confirm: a tap on the scrim closes it. The sheet has no visible close control.
- **The `·` clipped on home at 390.** That's Phase 1, unchanged.
- **Paragraph widows in the email.** They're the ministry label on its own line by design.
- **Thread at 1440.** The 60ch body with full-width attachment rows reads as a list, so it's fine.

**Open conditions carried from Phase 1:**
- a real-phone check;
- a Windows render of the email in Calibri (the captures fall back to Arial);
- KJV verse for the digest theme line;
- a Lighthouse rerun on the Vercel preview.
