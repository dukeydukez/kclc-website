# Ministry plans written in the portal: design

Date: December 15, 2026
Status: draft for Dwayne's approval
Replaces: the plan tracker in `2026-12-13-staff-portal-design.md` §6.8, and that spec's non-goal "Rebuilding Patrick's 2027 ministry planning form"

## 1. Intent

At the December 13, 2026 all-staff meeting, Kingsway asked every ministry for "one aligned 2027 plan" to one standard. Patrick Taylor (Director of Operations) wrote that standard as a planning template for Microsoft Forms. Dwayne decided the ministries should write their plan in the portal instead, and Patrick agreed ("Everyone wants to make their life easier").

The current Plans page only tracks a status (Not started, Initial, Revised, Final) and links one file. Leads would still write in Word or Forms, and leadership would still read plans one at a time. The new Plans section lets a lead write the plan in the portal, lets Patrick and the pastor comment on it there, and lets leadership read every plan side by side and see the money.

Source documents (in `10_Active_Clients/kclc/plans-2027/source/`, outside this repo):

- `KCLC 2027 MP MS Forms Checklist.docx`: Patrick's template, 84 questions in 10 sections. **The questions, their order, wording and choices come from this file.**
- `KCLC_All_Staff_2027_Meeting - final Rev.pdf`: the December 13 deck (priorities, monthly themes, roles, cadence).

## 2. Who does what (decided by Dwayne)

1. The **ministry lead** writes the plan and submits it. The first submission is **Initial**.
2. **Patrick** reviews first. Feedback happens in portal comments and offline.
3. **The pastor** reviews next, the same way.
4. The lead revises and resubmits as **Revised**. This can repeat.
5. **The Board and the pastor** decide the Final plan. The pastor records it as **Final** in the portal.

The Board does not use the portal. Portal access stays approved staff only (no volunteers).

## 3. Goals

- A lead writes the full plan in the portal, saving as they go, in any section order, across several sittings and devices.
- Submitting checks that the required answers are there and records which round it is (Initial, Revised).
- Every submission is kept as a snapshot that can't change afterwards, so reviewers can see what the lead sent in each round.
- Patrick and the pastor comment on a section of a plan. The lead sees which sections have comments, and replies.
- Reviewers can record offline feedback as a note on the plan ("Talked with the lead on Dec 20: drop the March event").
- Only the pastor can mark a plan Final. A Final plan is locked.
- Admins set three dates: Initial due, Revised due, Board sign-off. Until they're set, the portal says "Dates to come from Operations".
- Leadership can read every plan, compare plans side by side, see budget totals across ministries, and print or export plans for the Board.

## 4. Non-goals

- Board members getting portal accounts.
- Approval of individual budget lines. Patrick's template says funding in a plan is not approval, and the portal repeats that next to the budget.
- Turning plan events into calendar events automatically. That may come later; a plan's dates are proposals.
- Building the question set so Patrick can edit it himself through a screen. The questions live in one code file; a wording change is a small code change.
- Email notifications beyond what's listed in §9.

## 5. Anti-goals (would be a failure even if it works)

- A lead loses typed work (a timeout, a second tab, a closed laptop).
- A reviewer reads a version of the plan that changed under them without being told.
- A lead marks their own plan Final, or edits a Final plan.
- Leads seeing other ministries' plans.
- The plan feeling longer than the Word form. Patrick cut it to the essentials; the portal must not add fields.

## 6. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| A | A table and column for every question | Strongest reporting; biggest build; every wording change becomes a database migration; not ready by Dec 31. |
| **B (chosen)** | **One structured plan document per ministry, validated by a schema that follows Patrick's 10 sections; goals, budget lines, quarters and major events are typed lists inside it; comments and snapshots in their own tables** | Budget totals and dates still work across plans; Patrick's wording lives in one file; ad-hoc reporting on other answers needs more work later. |
| C | Ten large text boxes with Patrick's questions as prompts | Fastest; goals and budgets become free text, no totals, hard to compare; barely better than Word. |

Dwayne picked B on December 15, 2026.

## 7. The plan's content

The plan follows Patrick's 10 sections in his order, with his question wording, choices and branching:

1. Ministry profile and leadership (ministry is fixed by the plan, not chosen; stage is set by submitting, not by a question)
2. Purpose and 2027 outcomes (Manifest Growth, Provision, Impact: contribution and measure for each)
3. Top three goals (goal, measure, target date, three times)
4. Monthly themes: one answer per month, January Consecration to December Prophetic, with Patrick's shared prompt; then cross-ministry support and pastoral input
5. Rolling delivery calendar by quarter: milestones and support teams (Operations, Events, Media, Administration, Other, No additional support required)
6. People, capacity and volunteer needs, including safeguarding
7. Budget and stewardship: spending yes/no/TBD; then **budget lines as a list** (item, linked date or activity as a month picker plus a short note, estimated cost in dollars, funding source from Patrick's list), the total computed from the lines, lower-cost alternatives
8. Major events and initiatives: yes/no; then **one card per event** with the 13 fields Patrick lists for his separate detail form (name, linked theme or priority, purpose and audience, date/time/location, owner and support teams, approvals, venue/facilities/equipment, volunteers and safeguarding, media and communications, budget and funding, guest follow-up, success measures, risks/contingencies/decisions)
9. Welcome, Belong, Grow: what and how you'll know, for each
10. Reporting, accountability and declaration: the measures table, risks, decisions needed, support needed, anything else, and the lead's confirmation

Branching follows Patrick's map: questions that don't apply are hidden and not required (volunteer details, safeguarding details, budget details, event cards).

"Required" applies only when submitting, and Submit requires exactly the questions Patrick marks Required (plus his conditional ones when their branch applies). Live data check, December 15: all 12 existing plan rows are Not started with no file, so nothing carries over. Saving a draft never fails because something is empty.

## 8. States and permissions

Who "the pastor" is: a **"Can approve plans"** switch on a profile, turned on by an admin (and audited). Only people with the switch can mark Final or reopen. At launch it's on for the senior pastor only; an admin can add a backup.

Dwayne created a "Pastor" group in the ministries list. Approval is deliberately **not** tied to membership of that group: adding someone to a group to share files or a forum shouldn't silently give them the power to finalize every ministry's plan, and the associate pastors would all inherit it. The Pastor group stays as a group (the Ministry structure project reclassifies it under Pastoral Leadership and Governance, per Patrick's December 14 email) and does not write a plan.

Plan state has two parts: the **round** (Not started, Initial, Revised, Final, the existing enum) and the **review state** (Draft, With reviewers, Revising). The board shows both, e.g. "Initial · with reviewers". Editing after a submit starts a new draft (Revising); reviewers keep reading the last submitted snapshot until the next submit.

| State | Lead (own ministry) | Patrick and other leadership/admins | Pastor |
|---|---|---|---|
| Not started / Draft | Edit, submit | Read, comment | Read, comment |
| Submitted (Initial or Revised), in review | Read, reply to comments, start revising | Read, comment, add offline note | Read, comment, add offline note, mark Final |
| Revising | Edit, resubmit as Revised | Read the last submitted snapshot and the draft, comment | Same, plus mark Final |
| Final | Read only | Read only | Read; can reopen (with a reason) if the Board asks for changes |

- Lead means a lead of that ministry (the existing `portal.is_lead`). Ministry team members who aren't leads, and other staff, see nothing, as today.
- Marking Final records who and when, and works from the latest submitted snapshot, never an unsubmitted draft.
- Reopening a Final plan puts it back to Revising and is audited.
- Every rule is enforced in the database (RLS and guard functions), not only in the page, matching the rest of the portal.
- The existing rule that lets a lead mark their own plan Final is removed.

## 9. Comments, notes and notices

- A comment belongs to a plan, a section (1 to 10, or "whole plan"), and optionally the snapshot it was written against. Comments are threaded one level (a reply under a comment).
- A comment can be marked resolved by the lead or the commenter. The plan shows "3 open comments" and each section shows its own count.
- An offline note is a comment with a "Discussed offline" marker and a date, written by a reviewer.
- Comments are visible to the ministry's leads, leadership and admins. Never to anyone else.
- Notices: when a lead submits, Patrick (and leadership) see it on the Plans board. When a reviewer comments, the lead sees an unread count on their plan. The portal already has a weekly digest; plan activity goes into it. No new emails in this build.

## 10. Dates

Admins (and leadership) set three dates in one place: Initial due, Revised due, Board sign-off. Each is optional.

Known so far: Patrick's email of December 14, 2026 says ministry planning submissions are due **Monday, January 11, 2027**. That is the Initial due date, and the first value to enter. After January 11 Patrick consolidates the plans into the 2027 calendar. Revised due and Board sign-off are not set yet. A lead's plan and home screen show the next date and how far away it is; the board shows which plans are late. Until a date is set: "Dates to come from Operations". Dates don't block anything; a late submit still works.

## 11. Screens

- **Plans board** (`/portal/plans`, leadership and admins): every ministry in a row with stage, last submitted, open comments, budget total, and the dates. Leads who open Plans go straight to their own plan (or pick, if they lead more than one ministry).
- **Plan editor** (lead): section list on the side (or a section picker on phones) with done/empty state per section; one section at a time; autosave; a Submit step that lists anything still missing with links to it.
- **Plan reader** (reviewers): the latest submitted snapshot, section comments beside each section, a "changed since last round" marker per section, the offline-note button, and Mark Final (pastor only).
- **Side by side** (leadership): pick a section, see every ministry's answer to it in columns or rows; budget lines across ministries with totals by funding source and by month.
- **Print/export**: one plan or all plans, print-friendly, for the Board.
- **Dates**: a small form in Admin.

## 12. Which groups write a plan (decided by Dwayne: "Everyone can write the plan")

Every active group writes a 2027 plan: the seven ministries and the five operational and support groups in Patrick's December 14 email (12 in all). Paused or in-development groups (Youth and Young Adults, New Converts, Counseling, Marketing and Communications) and governance groups (Pastors, Board, Presbytery, Elders, Strategic Planning Committee) don't, unless an admin turns planning on for them. Each group has a "writes a plan" setting an admin controls.

Within a group, any approved staff member on that group can help write the draft; only the group's lead submits. (Builder's call recorded here; Dwayne can narrow it to leads only.) The live portal's groups don't yet match Patrick's list; the Ministry structure project fixes that, and until then admins turn planning on for the existing rows.

Strategic and Ministry Operations is Patrick's own group: its plan goes to the plan approvers only, never to Patrick as reviewer of his own plan.

## 13. Release in two parts

1. **By December 31, 2026** (leads need the two weeks before the January 11 deadline): content and editor, autosave, submit with snapshots, comments and offline notes, the reviewer reader, Final (pastor only) and reopen, dates, the Plans board with stage and comment counts. Existing tracker rows and statuses carry over.
2. **Early January 2027:** side by side, budget totals across ministries, "changed since last round", print/export, digest entries.

Both parts pass code review, the Design Office (every new screen is a design), and Dwayne's approval before anything is pushed or migrated on the live database.

## 14. Constraints

- Stack and patterns of the existing portal: Next.js 16 App Router, Supabase (Postgres, RLS, `portal.*` helper functions, definer guards with `search_path = ''`, `portal.mfa_satisfied()` restrictive gate on new tables, audit to `public.audit_log`), zod at every boundary, server actions, tests first.
- Canadian English, no em dashes, curly apostrophes in UI copy, KJV for any scripture, KCLC colour tokens only, no `transition-all`.
- Works on a phone: many leads will write on their phone.
- Access: approved staff only; plan content is never readable outside the ministry's leads, leadership and admins.
- No push to main and no migration on the live database without Dwayne's explicit approval.

## 15. Left to the builder

- The storage shape of the plan document (one JSON column versioned by a schema version, or per-section rows), as long as the schema in §7 is the single source of the questions and the budget and event lists stay queryable for totals.
- Autosave timing and how a second open tab is handled (but see anti-goal 1).
- Whether the existing `file_id` on `ministry_plans` stays as an optional supporting file.
- Component structure, the exact board layout, and the print approach.

## 16. Word forms entered by admins (decided by Dwayne, December 14, 2026)

Patrick's December 14 all-staff email asks every ministry and department to fill in `KCLC_2027_Ministry_Planning_Form.docx` and email it to facilities@kclcministries.org by Monday, January 11, 2027. Dwayne decided: **the portal is the only place plans live; ministries fill in the Word form and we enter it into the portal.** A copy of the form is in `10_Active_Clients/kclc/plans-2027/source/`.

**Who enters:** admins only (`portal.can_administer()` after the second sign-in step, `session_aal2()`). An admin can save a draft and submit a round for any ministry that writes a plan, whether or not they belong to it. The snapshot records who submitted it and that it was entered for the ministry; the reader shows "Entered by {name} from the Word form". Leads who use the portal can still write and submit their own plan; entering is an extra route, not a replacement. Review, comments and Final are unchanged.

**The questions match the Word form exactly**, so each form types straight across:
- Questions the Word form doesn't ask stop being required: risks (Q78), the "I confirm" box (Q84; the typed name and date in Q82 and Q83 stay required), the submission stage (Q8, replaced by an optional "Version" text field), and a separate phone number.
- The four yes/no branch questions (more volunteers Q49, safeguarding Q52, any spending Q55, major events Q60) become optional. Unanswered, their follow-up fields show and are optional; answered, the branch rules in §6 apply as before.
- Added, all optional: a Status for each quarter (`Proposed`, `Approved`); an owner's name on each row of the people table (ministry lead, volunteers, children and family safeguards, cross-ministry coordination); a lower-cost alternative on each budget line; a responsible person and due date on each event delivery row (approvals, venue, volunteers, media, budget, guest follow-up).
- Review frequency choices are the Word form's: `Monthly`, `Quarterly`, `Every two months`.
- Goal target dates and the event "Proposed date, time and location" are free text, written as the ministry wrote them.
