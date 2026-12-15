# 2027 ministry Plans: visual evidence pack

Built December 15, 2026 on branch `feat/portal-ministry-plans`, for the Design Office review. No design judgements here, only what was captured and what the machine checks found.

## Environment proof

`next dev --webpack -p 3000`. Port 3000 was free first (`lsof -i :3000` empty). Webpack rather than Turbopack because Turbopack can fail on this worktree's symlinked `node_modules`. The server was stopped when capture finished. Status codes from `curl` after a clean `.next`:

| Route | Status |
|---|---|
| /portal/preview/plans | 200 |
| /portal/preview/plans?as=leadership | 200 |
| /portal/preview/plans?dates=none | 200 |
| /portal/preview/plans/editor?state=blank | 200 |
| /portal/preview/plans/editor?state=conflict | 200 |
| /portal/preview/plans/reader?state=reviewer | 200 |
| /portal/preview/plans/reader?state=final | 200 |
| /portal/preview/admin/person?state=approver | 200 |
| /portal/preview/admin/ministries | 200 |
| /portal/preview/admin/key-dates | 200 |
| /portal/preview/admin/key-dates?dates=none | 200 |

Screenshots: Chrome (`/Applications/Google Chrome.app`) driven by `playwright-core`. Reduced motion on, full page, 375, 768 and 1440 wide, a fresh page per screen. The Next dev badge is hidden in every shot.

Reproduce: `BASE=http://localhost:3000 node scripts/design-review-plans.cjs` (also rewrites `widow-check.json`). `ONLY=name,name` and `WIDTHS=1440` narrow a run.

## Preview routes

All dev-only: each page calls `notFound()` under `NODE_ENV=production`, and `preview.test.ts` finds every `page.tsx` under `preview/` and checks that, so the four new pages are covered. The real components render with fixture data (`PlanEditor`, `PlanReader`, `SectionComments`, `FinalPanel`, `SubmitPanel`, `PlansScreen`, `PlanDatesForm`, `PersonScreen`, `MinistriesScreen`). Fixture plans run through the real `planViewer`, `planPageView` and `planDatesView`.

| Route | Shows |
|---|---|
| `/portal/preview/plans` (`?as=leadership`, `?dates=none`) | Board: admin with Enter from Word form links, leadership, dates cleared (existing route) |
| `/portal/preview/plans/editor?state=` | `blank`, `budget`, `restore`, `stale`, `entering`, `leadonly`, `conflict`, `revising` (new) |
| `/portal/preview/plans/reader?state=` | `reviewer`, `revising`, `entered`, `final`, `approver`, `reopen`, `aal1`, `tabs` (new) |
| `/portal/preview/admin/person` (`?state=approver`) | Person page, Can approve plans switch off and on (existing route) |
| `/portal/preview/admin/ministries` | Ministry forms with Writes a 2027 plan (existing route) |
| `/portal/preview/admin/key-dates` (`?dates=none`) | 2027 plan dates block, filled and cleared (new) |

The one change to a real component: `PlanEditor` takes optional `save` and `submit` props that default to the server actions. The preview passes stubs (`PreviewPlanEditor.tsx`), so nothing reaches the server. In `state=conflict` the stub answers the conflict on the first change. Everything else (reader, comments, Final panel, admin forms) only calls the server on a click the capture never makes, or already has its own preview flag.

Fixtures: ministry Kings Kidz; people from the existing preview cast (Keisha Campbell-Richards, Samuel Osei, Grace Adeyemi-Williamson, Jordan Clarke, Marcus Reid). Content covers Manifest Growth, Provision and Impact, the 2027 monthly themes, and Prison Ministry and Media as cross-ministry mentions. No portrait anywhere. `detail-fixtures.test.ts` checks the fixtures parse, which sections read Done or open, and that each state carries the viewer flags it exists to show.

## Screenshots (78, all in this folder)

Each name exists as `<name>-375.png`, `-768.png`, `-1440.png`.

| Name | What it shows |
|---|---|
| `board-admin` | Board as admin, Enter from Word form links |
| `board-leadership` | Board as leadership |
| `board-dates-cleared` | Board with the plan dates cleared |
| `editor-blank` | Blank plan at section 1, section nav (Done / "{n} to answer"), submit panel with the Missing list |
| `editor-budget` | Partly filled plan on Budget: note, two lines, section nav with Done and counts (select at 375). The live total sits below the lines |
| `editor-restore` | "Restore what you typed on this device?" (device copy seeded at the saved revision) |
| `editor-stale` | "Someone saved this plan after you." (device copy seeded at an older revision) |
| `editor-entering` | "You're entering this plan for Kings Kidz from their Word form." |
| `editor-leadonly` | Submit panel for a non-lead member: "Your ministry lead submits the plan." |
| `editor-conflict` | Conflict line after a change (stubbed save answers the conflict) |
| `editor-revising-tabs` | Edit draft / View submitted plan tabs on the editor |
| `reader-reviewer` | Reviewer view of a submitted plan: open comment, a reply, an offline note "Discussed offline", Show resolved (1) closed |
| `reader-reviewer-resolved-open` | Same, with Show resolved opened |
| `reader-revising` | Revising: View current draft toggle, "Showing the last submitted plan." |
| `reader-revising-draft` | Toggle pressed: "Showing the current draft." |
| `reader-entered` | "Entered by {name} from the Word form" (admin viewer, so Enter from Word form link also shows) |
| `reader-final-locked` | Final plan: Locked banner, no comment forms, no Final panel |
| `reader-mark-final` | FinalPanel with Mark Final |
| `reader-reopen` | FinalPanel with Reopen, on a Final plan |
| `reader-aal1` | Admin at aal1: two-step sign-in prompt |
| `reader-writer-tabs` | Writer's reader view with Edit draft / View submitted plan tabs |
| `admin-person-switch-off` | Person page, Can approve plans off |
| `admin-person-switch-on` | Person page, Can approve plans on |
| `admin-ministries-writes-plan` | Ministry forms, Writes a 2027 plan |
| `admin-key-dates-filled` | 2027 plan dates, three dates and the "Plan pages show" lines |
| `admin-key-dates-cleared` | 2027 plan dates cleared, "Dates to come from Operations" |

Capture notes:
- Full-page shots of the fixed mobile tab bar show it once, mid-image, where the viewport ended. A screenshot artefact, not layout.
- At 1440 the sidebar is viewport height (900), so it stops partway down full-page shots.
- `next dev` answers a 500 now and then while it writes build manifests. The script retries the load until it is a 200; four loads needed a second try (listed in `widow-check.json` notes). Interaction screens wait three seconds for hydration first.
- The restore and stale offers read this browser's storage, so the script seeds a device copy and reloads. Storage is cleared after each screen.
- The first board shots reuse the existing `PREVIEW_NOW` (mid-January 2027), so two plans read Late.
- Preview routes render without Supabase, so dev logs `PortalEnvError` for the shell checks.

## Stranded-word and overflow check

Same detector as the What's New pack (single-word lines in multi-line text, text past its box, hyphen breaks, page-level horizontal scroll, text past the viewport; skips sr-only text). 26 screens x 3 widths = 78 runs.

**Result: 10 flags, all at 375, all one finding repeated on the 10 reader screens that show the whole submitted plan.** Raw output: `widow-check.json`. The first run had 40 flags (4 findings); `text-pretty` on the reader's question labels (`dt` in `Row`) cleared the three label cases ("required", "ministries?", "plan?"). The section heading already had `text-balance`.

| Finding | Where | Status |
|---|---|---|
| Line 2 of 3 is the single word "Accountability" | Reader section 10 heading, "10. Reporting, Accountability & Submission" | Not fixable without changing the wording or the type size. Accepted, see below. |

Why it stays: the heading is verbatim from the Word form and is 5 tokens ("10.", "Reporting,", "Accountability", "&", "Submission"), so three lines cannot all hold two words. Two lines do not fit at 375: "Accountability & Submission" is 306 px wide against a 295 px heading box. Gluing "Reporting, Accountability" (273 px) leaves "10." alone on line 1, which is a new stranded word. `text-balance` already gives the most even break. The word sits mid-heading, not as the last line, and is 14 characters long, so it reads as a natural break. If the review insists on zero, the one lever left is `text-xl sm:text-2xl` on the reader section headings (a type-scale change, not made here).

Zero flags at 768 and 1440. Zero overflow, hyphen-break, past-viewport or page-scroll flags anywhere. The board, editor and admin screens are clean at all three widths.

## Gaps

- The check measures line breaks at capture time in Chrome only. Safari and Firefox wrap differently.
- Fixture content is invented; longer real answers could strand words the check did not see.
- No dark mode, print or screen-reader pass.
- The conflict, restore, stale and Final states are reached with stubbed saves and seeded storage, not a live database.
- `editor-budget` is a full-page capture; the live total sits under the second line, below the first screen.
