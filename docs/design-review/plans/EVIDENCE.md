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

## Screenshots (81, all in this folder)

Each name exists as `<name>-375.png`, `-768.png`, `-1440.png`.

| Name | What it shows |
|---|---|
| `board-admin` | Board as admin, Enter from Word form links |
| `board-leadership` | Board as leadership |
| `board-dates-cleared` | Board with the plan dates cleared |
| `editor-blank` | Blank plan at section 1, section nav (Done / "{n} to answer"), submit panel with the Missing list |
| `editor-blank-missing-open` | Blank plan, the submit panel's first section row opened (Round 2) |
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

Same detector as the What's New pack (single-word lines in multi-line text, text past its box, hyphen breaks, page-level horizontal scroll, text past the viewport; skips sr-only text). 27 screens x 3 widths = 81 runs (Round 2 added one).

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

## Round 2 changes

Made after the Design Office came back REVISE. Re-captured December 15, 2026 with `next dev --webpack -p 3002` (3000 and 3001 were taken; 3002 was free per `lsof`, `curl` returned 200 for `/portal/preview/plans/editor?state=blank`), from a clean `.next`. The server was stopped afterwards. Every screen above was re-captured at all three widths.

| # | Fix | Where to see it |
|---|---|---|
| 1 | Submit panel leads with "{n} answers to go. Start with section {n}.", keeps Submit above the list, and groups the open answers into one native `<details>` row per section ("4. Monthly Theme Alignment · 12 to answer"), collapsed, with that section's links inside. Summaries and links are `inline-flex min-h-11 items-center`. | `editor-blank`, `editor-blank-missing-open`, `editor-entering` |
| 2 | Section nav: a section with nothing required reads **Optional** until something in it is answered, then Done. Sections 7 and 8 read Optional on a blank plan. | `editor-blank` (nav at 768/1440, select at 375), `editor-budget` |
| 3 | Final panel headed "Pastor’s sign-off", with "Marking it Final locks the plan. You can reopen it later." (Reopen exists: `reopenPlan`, the `reader-reopen` state) and "{n} comments are still open." The `window.confirm` is unchanged. The reader's locked banner is now a navy block with a 2 px gold top rule, and the Final pill on the board and reader is navy with a gold ring. | `reader-mark-final`, `reader-final-locked`, `reader-reopen`, `board-admin` |
| 4 | One plain-words pill from the real status model (round x review state): Not started, Initial plan with reviewers, Revising initial plan, Revised plan with reviewers, Revising revised plan, Final. "Revising revised plan" is the real `revised` + `revising` state (a revised plan reopened or edited after review). On board cards the pill sits on its own row above the name below `sm`, and moves right of the name from `sm` up. | `board-admin`, `board-leadership`, `editor-revising-tabs`, `reader-revising` |
| 5 | Board: "No budget yet" for no snapshot or a $0.00 total; "No open comments" for zero (also in each section's comment count). | `board-admin`, `board-leadership` |
| 6 | Reader: a measure whose first field shares the question's label (all four in section 10) shows the value straight under the heading, without the repeated label. | any `reader-*` at section 10 |
| 7 | Conflict notice has a **Reload** button styled like "Keep the saved plan" (`PRIMARY`). It reloads the page. Nothing typed is lost: every change is written to the device copy before saving, a conflict never clears it, and the reloaded editor offers it back as "Someone saved this plan after you." (tested in `PlanEditor.test.tsx`). `router.refresh()` was not used: the editor never takes new props into its state and autosave stays stopped until a real reload. | `editor-conflict`, `keyboard/focus-conflict-reload-375.png` |
| 8 | Section headings focused by script (`tabindex="-1"`) keep focus and hide the outline (`focus:outline-none`). | `editor-budget` after picking a section |
| 9 | Hand-typed focus classes in `PlanEditor` (section nav) and `PlanViewTabs` replaced by the shared `RING` plus `focus-visible:outline-navy`; `RING` is now exported from `ui.tsx` (also used in `PlanBoard`, `PlanReader`, `SubmitPanel`). | `editor-revising-tabs`, `reader-writer-tabs` |
| 10 | Fixtures: "Ministry leader full name" is Grace Adeyemi-Williamson; the budget state's first "Linked date/activity" is "Easter egg hunt, April 3"; the Revised plan reads submitted January 30, 2027, 11:30 AM. | `reader-mark-final`, `editor-budget` |

### Stranded-word check, Round 2

**10 flags, unchanged from Round 1**: the accepted section 10 heading ("Accountability") on the 10 reader screens at 375. Zero overflow, hyphen-break, past-viewport or page-scroll flags. The new grouped list first produced flags ("Participation/attendance" alone, a "pastoral-care" hyphen break) when the links were indented; dropping the indent so links keep the panel's full width cleared them. Raw output: `widow-check.json`.

### Keyboard tab-through at 375

Chrome via `playwright-core`, Tab from page load. Full list with outline styles: `keyboard/tab-order.json`.

- **Blank editor** (27 stops): Skip to content, Kingsway, Account, Section select, the seven section 1 fields, Next: Ministry Purpose & 2027 Outcomes, the eight submit-panel section rows (sections 7 and 8 have none), then the mobile tab bar. The disabled Submit button is skipped, as a disabled button should be. Every stop shows an outline (2 px gold on the navy bar, 2 to 3 px navy or dark text elsewhere) except one: the date input's built-in calendar-picker segment (stop 12), which Chrome draws itself. That control predates this round.
- **Reader, Mark Final** (36 stops): Skip to content, Kingsway, Account, **Mark Final** (first stop in the page body), then Reply / Add a comment / Add an offline note per section, Show resolved (1), the tab bar. All 36 show an outline.
- Screenshots: `keyboard/focus-submit-summary-375.png` (a section row focused), `keyboard/focus-mark-final-375.png`, `keyboard/focus-conflict-reload-375.png`.

### Disabled Submit contrast

The disabled button is navy `rgb(19, 21, 55)` with white text at `opacity: 0.6` over the white panel. Effective colours: background `rgb(113, 115, 135)`, text white. **4.68:1** (AA for normal text; disabled controls are exempt from 1.4.3 anyway). Enabled: 17.65:1.

### Lighthouse (mobile)

Previews call `notFound()` in production and the plan pages need a sign-in (`/portal/preview/plans/editor?state=blank` and `/portal/plans` both answer 307 under `next start`), so no plan screen can be scored in production.

- **Production** (`next build --webpack && next start -p 3004`), `/portal/sign-in`, the one portal page that renders signed out: Performance 100, Accessibility 100, Best Practices 96, SEO 63. SEO fails only `is-crawlable` (the portal is `noindex` on purpose); Best Practices only `errors-in-console`.
- **Dev mode, labelled as such** (`next dev`, unminified, HMR): `/portal/preview/plans/editor?state=blank`: Performance 71, Accessibility 100, Best Practices 92, SEO 63. Dev-mode performance is not representative. Failing audits: `is-crawlable` (noindex), `errors-in-console` and `inspector-issues` (the preview logs `PortalEnvError` without Supabase, noted above).

## Core Web Vitals (production build)

**Method.** The plan pages need a sign-in and the preview routes 404 in production, so the guards were relaxed on disk for the measurement only: the `NODE_ENV === "production"` check in the board, editor and reader preview pages, and `isDevPreview` in `src/lib/portal/access.ts`, each opened by a `PREVIEW_IN_PROD` env var set only for this run. Then `PREVIEW_IN_PROD=1 npx next build --webpack` and `PREVIEW_IN_PROD=1 npx next start -p 3055`. Those edits were reverted with `git checkout` and are not in any commit. The production build was not changed.

**Lighthouse** (`npx lighthouse`, mobile emulation, Lighthouse's default mobile throttling: simulated Slow 4G, 150 ms RTT, 1.6 Mbps down, 4x CPU slowdown). Performance and Accessibility categories, one run per page.

| Page | LCP | CLS | TBT | Performance | Accessibility |
|---|---|---|---|---|---|
| `/portal/preview/plans/editor?state=budget` | 0.9 s | 0 | 40 ms | 100 | 100 |
| `/portal/preview/plans/editor?state=blank` | 0.9 s | 0 | 60 ms | 100 | 100 |
| `/portal/preview/plans/reader?state=reviewer` | 0.9 s | 0 | 60 ms | 100 | 100 |
| `/portal/preview/plans` (board) | 1.1 s | 0 | 60 ms | 100 | 100 |

**INP** (`scripts/measure-plans-inp.cjs`). Lighthouse cannot measure INP, and `web-vitals` is not in `node_modules`, so the script records `PerformanceObserver` event-timing entries (the data `web-vitals` reads), groups them by `interactionId` and takes the longest entry per interaction. Chrome via Playwright, 4x CPU slowdown and Slow 4G set through CDP, real clicks and keystrokes after a 2.5 s hydration wait. Mobile viewport 412x823, except section switching at 1280x900 where sections are buttons (on mobile it is a native select).

| Interaction | Worst duration |
|---|---|
| Budget editor: type in a text field | 48 ms |
| Budget editor: switch section (three clicks) | 80 ms |
| Reader: open the comment form | 64 ms |
| Reader: type in the comment box | 16 ms |

**Result against targets (LCP 2.5 s, CLS 0.1, INP 200 ms): all pass.** Worst LCP 1.1 s, CLS 0, worst interaction 80 ms. Single runs on fixtures with no network data, so real signed-in pages with Supabase reads will be slower on LCP; treat this as the render and interaction floor.

## Round 3 changes

Final polish after the Round 2 review, re-captured with `scripts/design-review-plans.cjs`.

- Status pill: a revised plan back with the lead now reads "Reworking revised plan". "Revising initial plan" and every other pill are unchanged.
- Submit button: "Submit initial plan" and "Submit revised plan", lower-case round name.
- Submit panel rows: summaries are `items-start`, the chevron has `mt-1` and the label sits in a `flex-1` span. In `editor-blank-375.png` a wrapped second line ("Outcomes · 7 to answer", "Needs · 2 to answer") now hangs under the text, not under the section number. `min-h-11` and the focus ring are kept.
- Board budget line: "No budget yet" when nothing has been submitted (null), "No budget" when the plan was submitted with a $0 budget, otherwise "Budget $x". Tests added for both.
- Stranded-word check: 10 flags, all the accepted section 10 heading ("Accountability" on line 2 of 3 at 375). No overflow, no horizontal scroll.
- Checks: `npx vitest run` 2874 passed, 1 skipped. `npx tsc --noEmit` clean. `npx next build --webpack` exit 0.
