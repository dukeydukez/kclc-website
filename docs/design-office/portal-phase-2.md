# Design Office evidence pack: KCLC staff portal, Phase 2

Status: Not yet reviewed by the Design Office. Built by the maker at merge commit 4cd9436 (branch feat/staff-portal-phase-2, which includes Phase 1 and its Design Office fix waves 1 to 4 from feat/staff-portal at 08bbd59), then a pre-review fix wave of 11 commits, then Design Office fix wave 1 (12 commits, c0a92bb to 1b825fe) answering the round 1 REVISE from all three reviewers, then Design Office fix wave 2 (9 commits, d6926e5 to a87eba9) answering round 2. Captures and measurements are from 4b26935 on a production build; a87eba9 after it changes one test file only. The maker captured, measured and fixed; the maker did not judge or approve. The round 1 response is under "Design Office round 1: fix wave 1" and the round 2 response under "Design Office round 2: fix wave 2", both below.

## Piece
Phase 2 of the private staff portal at kclcministries.org/portal: the staff forum (five categories, threads, replies, attachments, moderation), the 2027 ministry plan tracker, the weekly digest email, offboarding with a handover checklist, the public flag on events, and the navigation change that adds Forum and Plans (four tabs plus a "More" sheet on mobile). Daily-use tool and one weekly email, not a campaign.

## One-page brief
About 60 approved KCLC staff use the portal, and no one else. Phase 2 gives them a place to talk that isn't a WhatsApp group (the forum), a single board where leadership sees where every ministry's 2027 plan stands, one Monday email that says what's on this week, and a safe way for an admin to offboard someone in one step. The idea carries over from Phase 1 unchanged (below). Rules the screens must carry: Prayer & Needs threads never appear by title in the digest, only as a count; the Prayer & Needs line reads "Please don't post anyone's private details without their permission."; removed posts are visible to admins only; offboarded accounts stay suspended, never deleted. Source for scope and calls: `.superpowers/sdd/2026-12-14-staff-portal-phase-2/task-14-brief.md` and the Phase 2 plan.

## Idea, ingredients and touchpoint map
Phase 2 adds no new idea. It carries Phase 1's passed idea sentence, quoted from `portal-launch-final.md`:

**Frame every staff task with the month's theme, so planning reads as part of the year Kingsway set together.**

Phase 2 ingredients are Phase 1's three standouts (the month's theme as a line of type, the three Manifest priorities, navy with a gold rule), applied to the new surfaces. One new supporting ingredient: the Kingsway lockup in text ("Kingsway" in Georgia over "STAFF PORTAL" in gold letterspaced caps) now heads every portal email, so the one touchpoint that reaches staff outside the portal opens the same way the sidebar does.

| Touchpoint | How it carries the theme, or why it doesn't | Render |
|---|---|---|
| Forum (list and categories) | Theme line under the "Forum" h1 (until January 1, 2027 it reads "Manifest Growth · Manifest Provision · Manifest Impact"; from then the month's theme), the same ThemeLine as files and directory | `preview-forum-390-fold.png`, `preview-forum-category-*-1440-fold.png` |
| Plans (board, lead editor, no form) | Theme line under the "Ministry plans" h1, so the board carries the year it plans for (Manifest priorities until January 1, 2027, then the month's theme) | `preview-plans-390-fold.png`, `preview-plans-as-lead-1440-fold.png` |
| Weekly digest | "March theme: Life Management" directly under the h1 in Georgia 19px navy; the KJV verse line renders under it once KCLC supplies verses. Each event shows its Manifest priority when one is tagged ("· Youth · Manifest Growth") | `digest-staff-390-fold.png`, `digest-leadership-600-fold.png` |
| Offboard | No theme, on purpose. It's an admin safety step about one person leaving; a theme line there would read as decoration on a hard moment. The admin frame keeps the brand (navy shell, crest) without it | `preview-admin-offboard-*-fold.png` |
| My account | No theme line: a settings page, like Phase 1's approvals queue. The digest toggle says what the Monday email holds | `preview-account-390-fold.png` |
| Event form (Public option) | Inherits Phase 1's form: the theme is filled in from the date | `preview-calendar-new-as-leadership-1440-fold.png` |

## Palette and type tokens (from src/app/globals.css after the merge)
| Token | Value | Use |
|---|---|---|
| navy | #131537 | sidebar, top bar, primary button, digest header band |
| navy-light | #1a1d4a | hover and raised navy |
| burgundy | #6B2640 | eyebrows, links, category labels, mobile tab marker (Phase 1: gold is 1.86:1 on the white bar) |
| gold | #E8B820 | sidebar active marker and rule on navy, focus ring on navy, digest top rule and button |
| gold-deep | #9A7A0E | gold for graphics on light surfaces (Phase 1) |
| gold-dark | #C99E1A | folder icons |
| offwhite | #F5F5F0 | page ground |
| darktext | #1A1A2E | body text |
| subtext | #555566 | secondary text |
| line | #7C7D8F | form control borders |
| silver | #CCCCCC | dividers |
| font-display | Georgia, Times New Roman, serif | headings |
| font-body | Calibri, Carlito (next/font), Segoe UI, system-ui, sans-serif | body and UI |
| digest email body font | Calibri, Carlito, Segoe UI, Arial, Helvetica, sans-serif (src/lib/portal/email/templates.ts) | body text |
| digest email display font | Georgia, Times New Roman, serif | the h1 (24px), the theme line and section headings (19px) |
| email band lockup | "Kingsway" Georgia 20px #ffffff over "STAFF PORTAL" 11px bold, letter-spacing 2px, gold #E8B820, on navy under the gold top rule | every portal email (templates.ts `layout`) |

Carlito loads in the portal through next/font, so body type in the portal captures is Carlito, the same line breaks Calibri gives on Windows. The email can't load web fonts: it names Calibri first, which Outlook and Windows mail clients have. This Mac has neither Calibri nor Carlito installed system-wide, so the email captures show the body in the Arial fallback; headings render in Georgia.

## Routes and screenshots
Folder: `docs/screenshots/portal/phase-2/` (gitignored). Each route has four files: `<slug>-390.png` (full page), `<slug>-390-fold.png` (390x844), `<slug>-1440.png` (full page), `<slug>-1440-fold.png` (1440x900). The digest email uses 600 in place of 1440 (`-600.png`, `-600-fold.png` at 600x900). 137 PNG files, all from HEAD 1b825fe. All captures are fixture data on preview routes.

### How the captures were made: production build, proven harness
Same method as Phase 1. Preview routes 404 in production, so the maker built a scratch copy:
1. `git archive HEAD` into a scratch folder outside the repo, with `.env.local` and a `cp -cR` clone of node_modules.
2. Deleted the 19 `if (process.env.NODE_ENV === "production") notFound();` lines from the preview pages, and set `nodeEnv: "development"` in `src/proxy.ts` so the proxy lets `/portal/preview` through. `diff -r` of `src/` against HEAD shows those 20 lines and nothing else.
3. `npm run build` (exit 0) and `next start -p 3231` in the copy. The real repo's build (exit 0) was served the same way for the comparison.

Proof that the harness renders what the real build renders: `docs/design-office/portal-phase-2-tools/realroutes.mjs` captured the real routes `/portal/sign-in`, `/portal/sign-up`, `/portal/forgot`, `/portal/pending` (redirects to `/portal/sign-in?error=1` with no session, on both) and a 404 page, at 390 and 1440, full page, on each build. `diff.py` (Phase 1's, copied, same 24/765 colour-distance test) found 8 of 10 pixel-identical (rerun for wave 1 on builds of a4f346d with the same result; the three later commits touch none of the compared routes). The other two are the 404 page at 0.01% (1440) and 0.02% (390), with the change confined to a 37x11px box: the public site's live "Next service in" countdown, which ticked between runs ("58m 00s" against "57m 33s"). On the real build `/portal/preview/forum` and `/portal/preview/admin/ministries` answer 307 to sign-in; on the harness they answer 200.

Capture settle: each route waits for networkidle (30s cap), then `document.fonts.ready` and 900ms. On the signed-out harness the shell's sidebar links (real routes such as `/portal/calendar`) redirect to sign-in and Next keeps re-prefetching them (15 to 25 requests in 15s on every preview tested). `/portal/preview/ministries` at 1440 never went idle, so the script fell back to the load event plus 3s for that one capture (`settled` in the JSON). Signed-in staff don't get redirected, so this is a harness artefact. No dev overlay appears in these captures.

| Brief item | Route | Files (slug) |
|---|---|---|
| Forum list, all | `/portal/preview/forum` | `preview-forum` |
| Forum list, General | `/portal/preview/forum?category=general` | `preview-forum-category-general` |
| Forum list, Prayer & Needs | `/portal/preview/forum?category=prayer-and-needs` | `preview-forum-category-prayer-and-needs` |
| Forum list, Ideas | `/portal/preview/forum?category=ideas` | `preview-forum-category-ideas` |
| Forum list, Upcoming | `/portal/preview/forum?category=upcoming` | `preview-forum-category-upcoming` |
| Forum list, Help & Questions | `/portal/preview/forum?category=help-and-questions` | `preview-forum-category-help-and-questions` |
| Forum list, empty (extra) | `/portal/preview/forum?state=empty` | `preview-forum-state-empty` |
| Forum list, admin view with removed threads (extra) | `/portal/preview/forum?as=admin` | `preview-forum-as-admin` |
| New thread, Prayer & Needs | `/portal/preview/forum/new?category=prayer-and-needs` | `preview-forum-new-category-prayer-and-needs` |
| New thread, error state (extra) | `/portal/preview/forum/new?category=prayer-and-needs&state=error` | `preview-forum-new-category-prayer-and-needs-state-error` |
| New thread, admin nav (extra) | `/portal/preview/forum/new?category=prayer-and-needs&as=admin` | `preview-forum-new-category-prayer-and-needs-as-admin` |
| Thread, normal | `/portal/preview/forum/thread` | `preview-forum-thread` |
| Thread, locked | `/portal/preview/forum/thread?state=locked` | `preview-forum-thread-state-locked` |
| Thread, removed (as admin) | `/portal/preview/forum/thread?state=removed` | `preview-forum-thread-state-removed` |
| Thread, admin moderation tools | `/portal/preview/forum/thread?as=admin` | `preview-forum-thread-as-admin` |
| Thread, locked, as admin | `/portal/preview/forum/thread?state=locked&as=admin` | `preview-forum-thread-state-locked-as-admin` |
| Thread, with attachments | `/portal/preview/forum/thread?state=attachments` | `preview-forum-thread-state-attachments` |
| Thread, rate-limited error | `/portal/preview/forum/thread?state=limit` | `preview-forum-thread-state-limit` |
| Plans, leadership board | `/portal/preview/plans` | `preview-plans` |
| Plans, lead editor | `/portal/preview/plans?as=lead` | `preview-plans-as-lead` |
| Plans, no form URL | `/portal/preview/plans?form=none` | `preview-plans-form-none` |
| Offboard confirm step | `/portal/preview/admin/offboard` | `preview-admin-offboard` |
| Offboard checklist, items left to do | `/portal/preview/admin/offboard?state=done` | `preview-admin-offboard-state-done` |
| Offboard checklist, nothing left to do | `/portal/preview/admin/offboard?state=clear` | `preview-admin-offboard-state-clear` |
| Offboard, sign-in block failed (extra) | `/portal/preview/admin/offboard?state=retry` | `preview-admin-offboard-state-retry` |
| Offboard, sign-in block unknown (extra) | `/portal/preview/admin/offboard?state=unknown` | `preview-admin-offboard-state-unknown` |
| "No lead" badge on admin Ministries | `/portal/preview/admin/ministries` | `preview-admin-ministries` |
| My account, digest toggle on | `/portal/preview/account` | `preview-account` |
| My account, digest toggle off | `/portal/preview/account?digest=off` | `preview-account-digest-off` |
| Event form, Public offered and chosen (leadership) | `/portal/preview/calendar/new?as=leadership` | `preview-calendar-new-as-leadership` |
| Digest email, staff | rendered file, see below | `digest-staff` (390 and 600) |
| Digest email, leadership | rendered file, see below | `digest-leadership` (390 and 600) |
| Home after the merge, Phase 2 nav (extra) | `/portal/preview` | `preview` |
| Ministries after the merge (extra) | `/portal/preview/ministries` | `preview-ministries` |

Not captured, and why:

| Brief item | Reason |
|---|---|
| Admin digest preview, leadership and `?as=staff` | Pending Task 8. No `/portal/admin/digest` page exists yet. |
| `/events`, filled and empty | Pending Task 10. `/events` answers 404 at HEAD. |

Which nav each preview shows: the forum list, new thread and thread previews default to a staff member's nav (no Admin, no Plans), because that's who most forum users are. `?as=admin` gives them the admin nav and the moderation tools; `thread?state=removed` is admin-only, so it always shows the admin nav. The files folder preview shows the admin nav by default and hides Admin with `?as=leadership`, matching the folder it shows. Every other preview uses the one preview viewer, Keisha Campbell-Richards (Youth Pastor, admin, can see Plans).

### Digest email render
`docs/design-office/portal-phase-2-tools/render-digest.run.ts` calls the Task 7 code path (`buildDigest`, which selects then calls `renderDigest`) with invented fixtures for the week of Monday, March 15, 2027, and writes HTML and plain text to `docs/screenshots/portal/phase-2/email/`. It imports nothing that sends; no email was sent. Two recipients: a staff member ("Odette", not leadership) and a leadership member ("Keisha"). Fixtures: five confirmed staff events, one leadership-only event, one proposed event (left out, as designed), Palm Sunday as a blackout key date, three updates, two named forum threads and two Prayer & Needs threads (shown only as "2 new prayer requests"), and three events waiting for approval (leadership only). For wave 1 the Youth worship night carries the Manifest Growth priority, so the event label shows "· Youth · Manifest Growth". No verse is set, because KCLC hasn't supplied KJV verses, so the verse line is absent, as designed. The plain-text versions sit next to the HTML (`digest-*.txt`).

### State captures (1 file)
- Mobile More sheet open on the staff forum list: `state-more-sheet-390-fold.png`. Measured: sheet items Forum and Directory (a staff member has no Plans or Admin), each 358x48; focus moved to Forum on open; Escape closes the sheet and returns focus to the More button. The admin sheet (Forum, Plans, Directory, Admin) is covered by e2e on `/portal/preview/forum?as=admin`.

## Measurements
Measured at HEAD 1b825fe. Method: the Phase 1 measure function, copied from `portal-launch-tools/capture.mjs` into `docs/design-office/portal-phase-2-tools/capture.mjs`, plus the strands check canon asked for in round 1 (see "Strands" below). Playwright Chromium, DOM evaluation per route at each width. Overflow = documentElement.scrollWidth against innerWidth. Clipped text = outside the viewport, or outside an overflow-clipping ancestor (sr-only skipped). Widows = the last rendered line of a heading, button or button-like link holds one word while the text spans 2+ lines (3+ words); the paragraph column applies the same test to p, li and dd with 4+ words. Strands = in every leaf text block, a rendered line that ends on "·", or on a bare count of 1 to 3 digits, with more text below it; or a date split across lines (a month name ending one line and the day starting the next, or "11," ending one line and the year starting the next). Tap target = smallest box among visible links, buttons, inputs, selects, summary and ARIA buttons, with a checkbox's label counted; inline links in running text are listed separately. Contrast = text colour composited over the effective background; worst ratio on the page, against 4.5:1 (3:1 for large text). Narrow is 390 for every row; wide is 1440 for portal routes and 600 for the email.

| Route | scrollWidth/innerWidth narrow | wide | Clipped (narrow / wide) | Widows, headings and buttons (narrow / wide) | Widows, paragraphs and list items (narrow / wide) | Strands (narrow / wide) | Smallest tap target under 44px, narrow (non-inline) | Worst contrast (narrow / wide) |
|---|---|---|---|---|---|---|---|---|
| `/portal/preview/forum` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/forum?category=general` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/forum?category=prayer-and-needs` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/forum?category=ideas` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/forum?category=upcoming` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/forum?category=help-and-questions` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/forum?state=empty` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 9.5 |
| `/portal/preview/forum?as=admin` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/forum/new?category=prayer-and-needs` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/forum/new?category=prayer-and-needs&state=error` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/forum/new?category=prayer-and-needs&as=admin` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/forum/thread` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/forum/thread?state=locked` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/forum/thread?state=removed` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/forum/thread?state=attachments` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/forum/thread?state=limit` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/forum/thread?as=admin` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/forum/thread?state=locked&as=admin` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/plans` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/plans?as=lead` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/plans?form=none` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/admin/offboard` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/admin/offboard?state=done` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/admin/offboard?state=clear` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/admin/offboard?state=retry` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/admin/offboard?state=unknown` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/admin/ministries` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 4.68 / 4.68 |
| `/portal/preview/account` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/account?digest=off` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/calendar/new?as=leadership` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview` | 390 / 390 | 1440 / 1440 | 1 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/ministries` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| More sheet open, `/portal/preview/forum` (390 only) | 390 / 390 | n/a | 0 / n/a | 0 / n/a | 0 / n/a | 0 / n/a | none | 6.67 / n/a |
| `digest-staff.html` (390 / 600) | 390 / 390 | 600 / 600 | 0 / 0 | 0 / 0 | 4 / 4 | 0 / 0 | none | 7.3 / 7.3 |
| `digest-leadership.html` (390 / 600) | 390 / 390 | 600 / 600 | 0 / 0 | 0 / 0 | 4 / 4 | 0 / 0 | none | 7.3 / 7.3 |

Results in one line each (69 route and width pairs):
- Overflow: none. scrollWidth equals innerWidth on every route and both email files at every width.
- Clipped text: none on any Phase 2 route. Home at 390 still reports one "·" separator clipped by its div (Phase 1 screen, unchanged; screen-motion r1 accepted it).
- Widows, headings and buttons: 0 on every route and the email.
- Widows, paragraphs and list items: 0 in the portal. The email reports 4 list items at each width in each file (16 in all): the update and thread items, whose last line is the ministry or category label that sits on its own line under the title by design ("Church-wide", "Youth", "Media", "Ideas"; screen-motion r1 accepted these). "(blackout)" no longer drops alone: it holds to "Sunday" with a non-breaking space.
- Strands: 0 on every route and the email. The restored check found one on the first wave 1 capture: "Up to 5 / files a post" on the thread reply form at 390 (thread, locked, attachments and limit states), fixed in 97277ce. Run against the round 1 digest HTML, the same check reports 5 strands (the "10:00 AM ·" line ends and "March / 15, 2027"), so it catches what round 1 missed.
- Contrast: no failure. Worst pair is subtext on off-white (6.67:1) or on white (7.30:1) everywhere except admin Ministries, where the disabled "Save member" button measures 4.68:1 against 4.5 needed (exempt as disabled; screen-motion r1 accepted it).

Tap targets under 44px at 390:
- None on any route in the table, admin Ministries included (it listed 32 to 34px controls and a 20px "Edit details" in round 1).
- Email: none. Summary links and "and N more" are inline-block with a 24px line height and 10px padding (44px).
- Email inline links (exempt as running text): event, update and thread titles; "Turn it off in My account".
- People, Folders, Key dates and Approvals have no preview routes, so they can't be captured on the harness. They build every input, select and button from the same shared classes in `admin/format.ts` that now carry `min-h-11` (test `admin-controls.test.tsx`); the one control outside them, the key date "No events" checkbox (16px box, separate label), is now a 44px label row with a 20px box (1b825fe, same test file).

Raw numbers: `docs/screenshots/portal/phase-2-measure.json`. Keyboard walks: `docs/screenshots/portal/phase-2-keywalk.json`. Lighthouse: `docs/screenshots/portal/phase-2/lighthouse/*.json`.

## Defects found and what the fix wave did
The first pass (at 4cd9436) listed 11. Each one now:

| # | Defect at 4cd9436 | Status at b4570f3 | Evidence |
|---|---|---|---|
| 1 | Offboard stamp ended "a.m.." (double full stop) | Fixed, 7198ad1 | `formatStamp` now gives "January 4, 2027, 10:00 AM" with no trailing stop, and the screen adds one. Capture `preview-admin-offboard-state-done-390-fold.png` reads "Offboarded January 4, 2027, 10:00 AM." Tests: `format.test.ts`, `OffboardScreen.test.tsx` |
| 2 | Time style "p.m." on offboard against "PM" in the digest | Fixed, 7198ad1 | Admin stamps use the house `formatTorontoTime` ("10:00 AM"), the same helper the calendar and digest use. No "a.m."/"p.m." left in `src/`. This also changes the Phase 1 approvals and audit log stamps, the same way |
| 3 | Admin sub-navigation links 20px tall at 390 | Fixed, 60fd61c and b4570f3 | `min-h-11 min-w-11` on every link. Measured on all offboard states and admin Ministries: no admin nav link under 44x44. Test: `tap-targets.test.tsx` |
| 4 | Digest summary links 17px tall | Fixed, 8a5bf7a | Prayer, approvals and "More on the calendar" links are inline-block with 10px vertical padding; the measure finds no standalone email link under 44px. Test: `template.test.ts` |
| 5 | Digest email set entirely in Arial; header band "KCLC STAFF PORTAL" | Type fixed, 8a5bf7a. Header left as a design call | h1 and section headings now Georgia (24px and 19px, normal weight); body names Calibri first, then Carlito, Segoe UI, Arial. The header band is the shared email identity: every portal email (sign-up notices, account and event approvals, announcements, directory contact messages and the digest) uses the same band from `templates.ts`. Changing it to "Kingsway / Staff Portal" is a brand call for the Design Office across all of them, not a Phase 2 fix |
| 6 | Leadership-only event with no ministry labelled "Church-wide" | Fixed, 8a5bf7a | It now reads "Leadership only" in the leadership digest. Test: `build.test.ts` |
| 7 | Digest theme line with no verse | Left: content, not design | KJV verses aren't supplied yet; the same open item as Phase 1. The line will carry the verse once the content arrives |
| 8 | Forum category chips ran off the edge at 390 | Fixed, b97bff7 | The chip row wraps: two rows at 390, every category in view, no sideways scroll. Measured clipped text on all forum lists: 0. Capture `preview-forum-390-fold.png`. Test: `CategoryTabs.test.tsx` |
| 9 | Markdown hint shows raw syntax | Left: design call | The hint is shared word for word with Phase 1's updates post form (`PostForm.tsx`). Changing one would split the two; it's for the Design Office to decide on both together |
| 10 | Offboard fixtures named "Grace Thompson" and "Pastor David Clarke" | Fixed, e4d0360 and b6219e6 | Phase 2 tests use plainly invented names (Theo Lindqvist, Pastor Amara Quist). The offboard preview now uses the preview cast in the roles the directory preview gives them: Jordan Clarke (Media lead, Youth team) is offboarded; successors are Marcus Reid and Samuel Osei; the moved event goes to Marcus Reid. "Grace Thompson" stays in two Phase 1 home tests (`src/lib/portal/home/select.test.ts`, `src/lib/portal/home/load.test.ts`), left as Phase 1's |
| 11 | 4xl column leaves about 230px empty at 1440 | Left: design call | Follows Phase 1's `pageClass("4xl")` reading width; text inside now holds Phase 1's measures (thread body 60ch, category guidance and plans intro 56ch, fbd3657) |

New findings from this capture (listed, not fixed):
12. Admin Ministries form controls are 32 to 34px tall at 390 (selects, inputs, buttons) and "Edit details" is 20px. It's Phase 1's admin form code, seen for the first time through the new preview; the other admin forms likely share the same control styles.
13. The disabled "Save member" button on admin Ministries measures 4.68:1. It passes, but it's the lowest pair in the pack.

Capture artefacts, not product defects:
- Full-page 390 captures show the fixed tab bar mid-page where the viewport ended; the fold captures show it at the bottom.
- Full-page 1440 captures show the navy sidebar only 900px tall because it's fixed to the viewport.
- Email body type is Arial here because this Mac has no Calibri or Carlito installed (see tokens).

## Design Office round 1: fix wave 1
Round 1 came back REVISE from all three reviewers (Murray, canon, screen-motion), with every BLOCK passing. The code review of the pre-review fix wave asked for one Important and three Minor changes. The controller's rulings settled the overlaps: the email band at 20px, the plain formatting hint with a "Formatting help" disclosure, "blackout" kept with a non-breaking space, and the real inbox test left open for Dwayne. Every fix below is on a production build at 1b825fe. Nothing was pushed and no email was sent.

### Commits (on top of b4570f3)
| Commit | What it does |
|---|---|
| c0a92bb | Preview forms never call server actions (account, admin Ministries, offboard); digest "and N more" link 44px; leadership event keeps "Leadership only" with its ministry; account preview role follows the preview viewer |
| 1ae1fd1 | Forum and plans carry the month's theme line |
| d1fa63c | Forum list and thread meta lines break only between parts; thread meta 12px below the h1; Keisha is the admin preview's viewer |
| 0ba4f36 | Plan cards show the file once ("Open" beside the select) and keep Save beside Status with no folder |
| a0bdd2e | Admin forms on the 44px scale with the navy primary; "Edit details" a 44px row; admin sub-nav two rows of three below sm; offboard hint at 56ch |
| a68b0a8, 5de70ec | Formatting hint in plain words, syntax behind "Formatting help" in monospace chips (forum forms and the updates post form); second commit moves the sample markup out of module scope so the production-mode preview test passes |
| 5cce227 | Portal emails in the Kingsway lockup; html lang, head, title and light colour scheme; digest theme under the h1, KJV verse slot, priority in event labels, unbreakable dates, bold item titles |
| a4f346d | e2e: keyboard walks run until focus leaves the document on 14 routes, no stop caps; tapping the More scrim closes the sheet |
| 97277ce | "Up to 5 files a post" keeps the count with its noun (found by the restored strands check) |
| 9789f59 | Attachments heading follows the thread's heading order (found by Lighthouse: heading-order, accessibility 98) |
| 1b825fe | Key date "No events" checkbox on a 44px label row (found checking the other admin forms, canon D7) |

### Code review of the pre-review wave
| # | Finding | Status | Evidence |
|---|---|---|---|
| I1 | Account, admin Ministries and offboard previews called real server actions | Fixed, c0a92bb | `preview` prop on AccountScreen, MinistriesScreen, MinistryForm, MinistryMembers, ActionButton, OffboardScreen, OffboardForm, ProfileForm, CalendarFeedSection and `useAdminRun`; each returns before its action. The misleading comment in `account/page.tsx` is fixed. Test: `preview-forms.test.tsx` (8 tests, one per form) |
| M1 | Digest "and N more" link under 44px | Fixed, c0a92bb | `line-height:24px;padding:10px 0` on the block link. Test: `template.test.ts` |
| M2 | Leadership event with a ministry lost "Leadership only" | Fixed, c0a92bb | Reads "Youth · Leadership only", or "Leadership only" with no ministry. Test: `build.test.ts` |
| M3 | Account preview role hard-coded | Fixed, c0a92bb | `churchRole` follows `PREVIEW_VIEWER.isAdmin` |

### Murray r1
| # | Defect | Status | Evidence |
|---|---|---|---|
| 1 | No ingredient list or touchpoint map; "church's own room" wording | Fixed in this pack | "Idea, ingredients and touchpoint map" above, quoting Phase 1's passed sentence; the old wording is gone; offboard and account say why they carry no theme |
| 2 | Plans board never names the year | Fixed, 1ae1fd1 | ThemeLine under the h1 on all three plans states. `preview-plans-390-fold.png`, `preview-plans-as-lead-1440-fold.png`, `preview-plans-form-none-1440-fold.png`. Test: `theme-screens.test.tsx` |
| 3 | Forum has no theme line | Fixed, 1ae1fd1 | ThemeLine under "Forum" on the list and every category. `preview-forum-390-fold.png`. Test: `theme-screens.test.tsx` |
| 4 | Digest theme a grey 13px label | Fixed, 5cce227 | Directly under the h1, Georgia 19px navy; the verse line "(ref, KJV)" renders only when a verse exists. `digest-staff-390-fold.png`. Tests: `template.test.ts` |
| 5 | Digest drops the Manifest priority | Fixed, 5cce227 | "· Youth · Manifest Growth" on the Youth worship night. The live digest reads each series' priority. `digest-staff-390-fold.png`. Tests: `template.test.ts`, `build.test.ts`, `live.test.ts` |
| 6 | Email band "KCLC STAFF PORTAL" in Arial caps | Fixed, 5cce227 (controller ruling: 20px) | "Kingsway" Georgia 20px white over "STAFF PORTAL" 11px bold gold, letter-spacing 2px, gold top rule kept, in `templates.ts` for every portal email. `digest-staff-390-fold.png`, `digest-leadership-600-fold.png`. Test: `templates.test.ts` |
| 7 | "Palm Sunday (blackout)" | Not applied, by ruling | The controller kept KCLC's own term "blackout" (used in admin key dates and seeded data) and applied canon D3's non-breaking space instead |
| 8 | Raw Markdown hint | Fixed, a68b0a8 (controller ruling) | "Leave a blank line between paragraphs. Start a line with a dash for a list." plus a "Formatting help" disclosure (44px summary) with the syntax in monospace chips, on new thread, reply and the updates post form. `preview-forum-new-category-prayer-and-needs-390-fold.png`. Test: `formatting-help.test.tsx` |
| 9 | Plan file shown twice on editable cards | Fixed, 0ba4f36 | Static "Plan file:" line dropped; "Open" link beside the select. `preview-plans-as-lead-1440-fold.png`. Test: `PlanBoard.test.tsx` |
| 10 | Thread meta tight under the h1 | Fixed, d1fa63c | `mt-3` on the thread meta line. `preview-forum-thread-1440-fold.png`. Test: `ThreadView.test.tsx` |
| 11 | Admin preview viewer not Keisha | Fixed, d1fa63c | The admin reply and removals are Keisha Campbell-Richards'. `preview-forum-thread-as-admin-1440-fold.png`. Test: `forum/fixtures.test.ts` |

### Canon r1
| # | Defect | Status | Evidence |
|---|---|---|---|
| D1 | Forum list meta breaks anywhere ("· 7 / replies", split dates) | Fixed, d1fa63c | Each part is a nowrap span with "· " leading the next part. Strands 0 on every forum route at 390. `preview-forum-390-fold.png`. Tests: `ForumScreen.test.tsx` |
| D2 | Thread meta splits the date | Fixed, d1fa63c | Same MetaLine. Strands 0 on every thread state at 390. Test: `ThreadView.test.tsx` |
| D3 | Digest "·" at line ends, split dates, "Palm Sunday / (blackout)" | Fixed, 5cce227 | Ministry and priority labels are nowrap spans; non-breaking space between month and day and before "(blackout)". Strands 0 on both digests at 390 and 600 (5 on the round 1 HTML). Note for reviewers: at 390 the label now starts its own line with "·" ("· Church-wide"), which is canon's specified fix; and the key date label "Palm Sunday" can still break between its two words at 390 ("Palm / Sunday (blackout)"), which the D3 fix didn't cover. `digest-staff-390-fold.png` |
| D4 | Offboard hint 130 characters | Fixed, a0bdd2e | `max-w-[56ch] text-pretty`. `preview-admin-offboard-1440-fold.png`. Test: `admin-controls.test.tsx` |
| D5 | Plans row with no folder strands Save | Fixed, 0ba4f36 | Grid `sm:grid-cols-[minmax(0,12rem)_auto] sm:justify-start`: Save sits beside Status. `preview-plans-form-none-1440-fold.png`. Test: `PlanBoard.test.tsx` |
| D6 | Email band | Fixed, 5cce227 | See Murray 6. Canon asked for 22px; the ruling set 20px (two of three heads) |
| D7 | Admin controls 33px, gold primary | Fixed, a0bdd2e and 1b825fe | `min-h-11` on the shared admin input, select and button classes; navy primary; "Edit details" 44px row; key date checkbox a 44px label row. Admin Ministries: no tap target under 44px at 390. Test: `admin-controls.test.tsx` |
| Process | Restore the stranded-word check | Done | `capture.mjs` MEASURE now reports `strands`; the Strands column above. It found one new strand (97277ce) |
| #29 | Real inbox digest test | Open for Dwayne, by ruling | No real email is sent during the build; see Open conditions |

### Screen-motion r1
| # | Defect | Status | Evidence |
|---|---|---|---|
| 1 | No Lighthouse, no full keyboard pass, capped e2e walk | Done | Lighthouse and keyboard walks below; e2e caps removed and 10 routes added (a4f346d); scrim test added; e2e counts below |
| 2 and 3 | Admin controls under 44px; "Edit details" 20px | Fixed, a0bdd2e and 1b825fe | See canon D7. People, Folders, Key dates and Approvals have no preview routes; they use the same shared classes (see Measurements) |
| 4 | "Add ministry" gold | Fixed, a0bdd2e | `PRIMARY` is now the portal's navy primary. This also turns the other Phase 1 admin primaries navy (Approve, Add folder, Add key date and the rest), since they share the class |
| 5 | "Audit log" alone on a second row | Fixed, a0bdd2e | `grid grid-cols-3` below sm, two rows of three, each link still 44x44. `preview-admin-offboard-390-fold.png`. Test: `admin-controls.test.tsx` |
| 6 | Email has no lang, head or title | Fixed, 5cce227 | `<html lang="en">`, charset, viewport, `color-scheme` and `supported-color-schemes` light, `<title>Your week at Kingsway</title>`. Test: `templates.test.ts` |
| 7 | Email band | Fixed, 5cce227 | See Murray 6 |
| 8 | Update and forum titles not bold | Fixed, 5cce227 | Every item title bold and underlined. Test: `template.test.ts` |
| 9 | Raw Markdown hint | Fixed, a68b0a8 | See Murray 8 |
| Scrim | Confirm a tap on the scrim closes the More sheet | Confirmed | e2e "tapping the More sheet scrim closes it" passes |

### Lighthouse (mobile, 3 runs each)
Phase 1's method: Lighthouse 13.8.0, default mobile emulation (Moto G Power, simulated slow 4G, 4x CPU), performance, accessibility and best practices, on the harness production build at 1b825fe. Every run of a route returned the same category scores.

| Route | Performance | Accessibility | Best practices | LCP (median) | CLS (median) | TBT (median, runs) |
|---|---|---|---|---|---|---|
| `/portal/preview/forum` | 100 | 100 | 96 | 0.75 s | 0 | 14 ms (20, 14, 13) |
| `/portal/preview/forum/thread?state=attachments` | 100 | 100 | 92 | 0.75 s | 0 | 14 ms (14, 14, 14) |
| `/portal/preview/plans` | 100 | 100 | 92 | 0.75 s | 0 | 14 ms (14, 14, 14) |
| `/portal/preview/admin/offboard?state=done` | 100 | 100 | 96 | 0.75 s | 0 | 14 ms (16, 14, 14) |

- The thread scored 98 for accessibility on the first run of this wave (heading-order: the Attachments label was an h4 under the h1). Fixed in 9789f59; the table is the rerun.
- Best practices: every route logs the `/_vercel/insights/script.js` 404, which exists only on Vercel (the same as Phase 1). Thread and plans also log a DevTools "Content security policy" issue, which takes them to 92: the client bundle's validation library (Zod) probes whether it may compile code with `Function("")`, the portal CSP refuses `eval`, and the library falls back to its normal path. Nothing breaks and nothing shows in the console. Found by the maker, not fixed (not a design defect; it could be silenced by switching that probe off in the client).
- bf-cache is flagged on every route (not scored). Localhost has no real network, so LCP is optimistic; a rerun on the Vercel preview stays an open condition.
- Raw: `docs/screenshots/portal/phase-2/lighthouse/<route>-run<n>.json`.

### Keyboard walks (390)
`docs/design-office/portal-phase-2-tools/keywalk.mjs`: Tab from load until focus leaves the document, waiting for any smooth focus scroll to settle after each press. Per stop: the focus indicator, its contrast against the background behind the control, and clearance above the fixed tab bar (bar top y=788 at 390x844 in this run; the review quotes 787).

| Route | Stops | Left the document (no trap) | Stops without a focus indicator | Lowest indicator contrast | Least clearance above the tab bar | Stops hidden under the bar |
|---|---|---|---|---|---|---|
| `/portal/preview/forum` | 20 | yes | 0 | 5.47:1 | 33 px | 0 |
| `/portal/preview/forum/thread?as=admin` | 24 | yes | 0 | 5.47:1 | 16 px | 0 |
| `/portal/preview/forum/new?category=prayer-and-needs` | 15 | yes | 0 | 5.47:1 | 5 px | 0 |
| `/portal/preview/plans?as=lead` | 15 | yes | 0 | 5.47:1 | 91 px | 0 |
| `/portal/preview/admin/offboard` | 17 | yes | 0 | 5.47:1 | 46 px | 0 |
| `/portal/preview/admin/offboard?state=done` | 17 | yes | 0 | 5.47:1 | 71 px | 0 |
| `/portal/preview/admin/offboard?state=retry` | 18 | yes | 0 | 5.47:1 | 44 px | 0 |
| `/portal/preview/admin/offboard?state=unknown` | 18 | yes | 0 | 5.47:1 | 44 px | 0 |
| `/portal/preview/admin/offboard?state=clear` | 15 | yes | 0 | 5.47:1 | 71 px | 0 |
| `/portal/preview/admin/ministries` | 49 | yes | 0 | 5.47:1 | 16 px | 0 |
| `/portal/preview/account` | 18 | yes | 0 | 5.47:1 | 71 px | 0 |

226 stops in all. Indicators seen: navy 2px outline, offset 2px (102 stops, 16:1 or better on white and off-white); navy 2px inset outline on the tab bar (55); gold 2px on the navy top bar (22, 9.5:1); and the browser's default 1px blue ring (47, 5.47:1). The default ring shows on "Skip to content" and the admin sub-navigation links (Approvals, People, Ministries, Folders, Key dates, Audit log), which set no focus style of their own. Both are Phase 1 code. They pass 3:1, but they don't match the navy ring every other control uses. Found by the maker, not fixed. Raw: `docs/screenshots/portal/phase-2-keywalk.json`.

### e2e
`E2E_PORT=3231 npm run e2e` at 1b825fe: **123 passed, 0 failed, 14 skipped** (2.4 min). The 14 skipped are the `portal` project's staging flow, which needs `E2E_BASE_URL`. The 390 walks now cover 14 routes with no stop cap and fail on a trap; the scrim test passes.

### Gates at 1b825fe
`npm test`: 139 files, 1511 tests passed. `npx tsc --noEmit`: clean. `npm run build`: exit 0. `npx eslint src e2e`: 17 errors and 1 warning, all in public-site and Phase 1 files this wave didn't touch; b4570f3 shows the same 18.

### Open conditions (don't block a verdict here; must close before the pilot)
- Real inbox digest test (canon #29): a test digest sent to Gmail on iPhone and Outlook on Windows, screenshots logged here. That's also the only proof of the Calibri-to-Arial fallback and the band's Georgia fallback. Open for Dwayne; no email was sent during the build.
- KJV verses for the monthly themes: the digest's verse line stays absent until KCLC supplies them.
- A Windows and Outlook render of the email.
- The real-phone check carried from Phase 1, and a Lighthouse rerun on the Vercel preview.

### Still pending, not covered by round 1
`/events`, filled and empty (Task 10), and the admin digest preview (Task 8).

## Design Office round 2: fix wave 2
Round 2: Murray SHIP, screen-motion SHIP, canon one #21 failure ("Palm / Sunday" in the digest) and one missing capture away from a spot-check SHIP. The code review of wave 1 was APPROVE with seven Minors, fixed first in their own commits. The controller's ruling on the meta lines: Murray's two-line structure, which removes the stray leading dots and strands nothing, so it answers canon #21 as well. Every fix below is on a production build at 4b26935. Nothing was pushed and no email was sent.

### Commits (on top of 1b825fe)
| Commit | What it does |
|---|---|
| d6926e5 | Preview 404 test stubs NODE_ENV after importing the page (the real cause of wave 1's failure); the formatting help samples are plain JSX again, workaround and comment removed (code review M3) |
| 91d5b3c | Sign out on fixture previews is a plain button with no form, on Account and in the shell; preview forms tested both ways, action called when live and never in preview, 40 cases across 15 forms including the thread, reply, moderation, attachments and plan row (M1, M2) |
| a1f3f97 | Calendar link and two-step code buttons use the navy primary (M4) |
| d09955f | Digest: date and time on line 1, labels on line 2 with no leading dot; labels handed over as an array, so a ministry name holding " · " stays whole; key date name and "(blackout)" in one nowrap span, "(blackout)" only on blackout dates (M7, item 1) |
| 20d355f | e2e: each 390 keyboard walk keeps a floor of about half its stops; the scrim test clicks the backdrop element itself, then checks the URL is unchanged and focus is back on More (M5, M6) |
| 0929729 | Forum list and categories: "Category · Author" then "N replies · Last activity <date>"; "Started <date>" dropped; thread meta unchanged (item 2) |
| 39c9de9 | "Skip to content" takes the gold ring, admin sub-nav links the navy ring; below lg a focused control clears the tab bar by 16px (item 3, item 4) |
| 4b26935 | Forum and plans previews take `?date=` through the shared preview date parser |
| a87eba9 | Drops an unused import from the preview forms test (ESLint back to its baseline) |

### Code review of wave 1
| # | Finding | Status | Evidence |
|---|---|---|---|
| M1 | Sign out in previews called the real signOut | Fixed, 91d5b3c | `SignOutButton` `preview` prop; the shell passes it on `/portal/preview` paths. Tests: `PortalShell.test.tsx` (preview: type=button, no form; real pages: submit inside a form), `preview-forms.test.tsx` |
| M2 | Preview tests only checked the negative | Fixed, 91d5b3c | Each case runs live (action called) and in preview (never called). Only SignOutButton in preview was red before the fix, so the live halves prove the negatives mean something |
| M3 | Workaround instead of the root cause | Fixed, d6926e5 | Import, then `vi.stubEnv("NODE_ENV", "production")`, then call the page. Reverting the samples to JSX reproduced the 3 failures before the fix |
| M4 | Gold primaries on light surfaces | Fixed, a1f3f97 | `buttonClass("primary")`. Test: `primary-buttons.test.tsx` |
| M5 | Walks lost their per-route floor | Fixed, 20d355f | `[route, minStops]`: forum 10, thread ?as=admin 12, admin ministries 24, the rest 5 to 9 (stops inside `#portal-content` only) |
| M6 | Scrim test didn't prove its target | Fixed, 20d355f | `page.locator("[data-more-backdrop]").click({ position: { x: 195, y: 60 } })` fails if anything sits on top; then the URL and focus on More |
| M7 | Template re-split a formatted string | Fixed, d09955f | `labels: string[]` from `selectDigest`. Tests: `build.test.ts` ("Arts · Media" stays one part), `template.test.ts` |

### Murray r2
| # | Item | Status | Evidence |
|---|---|---|---|
| 1 | Digest event meta in two lines, no leading dot | Fixed, d09955f | "Friday, March 19, 2027, 6:30 PM – 9:30 PM" then "Youth · Manifest Growth". `digest-leadership-390-fold.png`, `digest-staff-600-fold.png` |
| 2 | Forum list meta in two lines | Fixed, 0929729 | `preview-forum-390-fold.png`, `preview-forum-category-prayer-and-needs-390-fold.png`. Test: `ForumScreen.test.tsx` |
| Evidence | Forum and plans at 390 dated 2027 | Captured | "March theme: Life Management" in place of the Manifest line: `preview-forum-date-2027-03-15-390-fold.png`, `preview-plans-date-2027-03-15-390-fold.png` (also at 1440). Test: `theme-screens.test.tsx` |

### Canon r2
| # | Item | Status | Evidence |
|---|---|---|---|
| #21 | "Palm / Sunday (blackout)" | Fixed, d09955f | `<span style="white-space:nowrap">Palm Sunday&nbsp;(blackout)</span>`; "(blackout)" only when the date is one. Strands 0 on both digests at 390 and 600. Test: `template.test.ts` (two-word name, both cases) |
| Meta dots | Leading dot on the label line | Fixed by the ruling | No line starts with "·". In the digest the dot is glued to the part before it ("Youth&nbsp;·"); each label is one nowrap span. A single label wider than the 390 measure could still end a line on "·"; no fixture label comes close |
| R2 | Capture "Formatting help" open | Captured | `state-formatting-help-open-390-fold.png`, `state-formatting-help-open-1440-fold.png` (full pages too), measured with strands: 0 overflow, 0 clipped, 0 strands at both widths |

### Screen-motion r2
| # | Item | Status | Evidence |
|---|---|---|---|
| 3 | Keyboard walks at 1440 | Done | Forum, thread ?as=admin and admin Ministries; table below |
| Focus ring | Skip link and admin sub-nav on the browser default ring | Fixed, 39c9de9 | Skip link: gold 2px, offset 2px, 9.5:1 on the navy header (390) and sidebar (1440) behind it. Admin links: navy 2px, offset 2px. Tests: `PortalShell.test.tsx`, `admin-controls.test.tsx` |
| Clearance | New thread message box 5px clear of the tab bar | Fixed, 39c9de9 | The scroll padding was already bar height + 16px (73px). Chrome honours it only when it has to scroll; a control already inside the viewport but in that band stays put. Below lg the shell now nudges a focused control up until it clears the bar by 16px, without pushing a tall control's top under the sticky header. Probe on the build: before, scrollY 0 and the box 5px clear; after, scrollY 11 and 16px clear. Tests: `PortalShell.test.tsx` (4 cases) |

### Keyboard walks (390 and 1440)
Same tool as wave 1, with the 1440 walks added. One measurement fix: the skip link is `position: fixed`, so its ring is now measured against what sits behind it (navy) instead of its DOM parent (off-white), which had read 1.7:1.

| Route | Width | Stops | Left the document | Without indicator | Lowest ring contrast | Least clearance | Hidden under the bar |
|---|---|---|---|---|---|---|---|
| `/portal/preview/forum` | 390 | 20 | yes | 0 | 9.5:1 | 16 px | 0 |
| `/portal/preview/forum/thread?as=admin` | 390 | 24 | yes | 0 | 9.5:1 | 16 px | 0 |
| `/portal/preview/forum/new?category=prayer-and-needs` | 390 | 15 | yes | 0 | 9.5:1 | 16 px | 0 |
| `/portal/preview/plans?as=lead` | 390 | 15 | yes | 0 | 9.5:1 | 16 px | 0 |
| `/portal/preview/admin/offboard` (5 states) | 390 | 15 to 18 | yes | 0 | 9.5:1 | 16 px | 0 |
| `/portal/preview/admin/ministries` | 390 | 49 | yes | 0 | 9.5:1 | 16 px | 0 |
| `/portal/preview/account` | 390 | 18 | yes | 0 | 9.5:1 | 16 px | 0 |
| `/portal/preview/forum` | 1440 | 22 | yes | 0 | 9.5:1 | 24 px | 0 |
| `/portal/preview/forum/thread?as=admin` | 1440 | 28 | yes | 0 | 9.5:1 | 24 px | 0 |
| `/portal/preview/admin/ministries` | 1440 | 53 | yes | 0 | 9.5:1 | 0 px | 0 |

329 stops in all: navy 2px outline on 262, gold 2px on navy on 67. The browser's default ring no longer appears. At 1440 there is no tab bar, so "clearance" is distance to the viewport bottom: on admin Ministries "Edit details" and "Remove" scroll in flush with the bottom edge (0 px), fully visible. Raw: `docs/screenshots/portal/phase-2-keywalk.json`.

### Recapture and measure at 4b26935
Harness refreshed to 4b26935 (19 guards removed, proxy nodeEnv), digest re-rendered, 149 PNG, 0 failures, 76 renders measured: 0 overflow, 0 clipped, 0 widows, 0 strands, 0 tap targets under 44 at 390. The capture measure now skips aria-hidden separators marked `data-clip-ok`, the same rule as `e2e/overflow.spec.ts`; that removes the one "clipped" item wave 1 reported (the Phase 1 home theme card's gold "·", cut off at a line start on purpose).

### e2e and gates
`E2E_PORT=3231 npm run e2e`: **123 passed, 0 failed, 14 skipped** (staging flow, needs `E2E_BASE_URL`), with the per-route floors and the tighter scrim test. `npm test`: 140 files, 1558 tests passed. `npx tsc --noEmit`: clean. `npm run build`: exit 0. ESLint: 17 errors and 1 warning, the same pre-existing set as b4570f3. Lighthouse was not rerun this wave (no change to page weight or scripts beyond a focus listener).

### Still open
Unchanged from wave 1: the real inbox digest test (canon #29), KJV verses, a Windows and Outlook render, the real phone, Lighthouse on Vercel, best practices 92 on thread and plans from Zod's CSP probe, `/events` (Task 10) and the admin digest preview (Task 8).

## Merge notes the reviewers should know
Phase 1's decisions now apply to the Phase 2 screens: the mobile tab marker is burgundy (also on More), the shared checkbox is a 44px label row with a 20px box, forum and plans screens build their column from `pageClass`, and every preview shell takes its Admin and Plans tabs from the one preview viewer (Keisha Campbell-Richards, admin and Youth lead). So every preview that uses that viewer, including Phase 1 screens, shows four tabs plus More (Forum, Plans, Directory, Admin) on mobile, and all eight in the sidebar. The forum previews are the exception: staff nav by default, admin nav with `?as=admin` (see Routes).

## Facts source
Phase 2 plan and the Task 14 brief (`.superpowers/sdd/2026-12-14-staff-portal-phase-2/`), plus `docs/superpowers/specs/2026-12-13-staff-portal-design.md`. All names, threads, plans, files, events and emails in the captures are fixture data (example.test addresses, invented names).

## Photo consent
No photography. The forum attachments fixture includes a file named "gym-door-photo.jpg" shown as a file row only; no image is rendered. The only imagery is the KCLC crest and line icons.

## How to reproduce
From the repo root, with port 3231 free:
1. `npm run build`, then `npx next start -p 3231`. Run `node docs/design-office/portal-phase-2-tools/realroutes.mjs http://localhost:3231 <scratch>/real`, then stop the server.
2. Build the harness as described under "How the captures were made", start it with `npx next start -p 3231`, and check `curl -s -o /dev/null -w "%{http_code}" http://localhost:3231/portal/preview/forum` (expect 200). Run `realroutes.mjs` into `<scratch>/harness`, then `python3 docs/design-office/portal-phase-2-tools/diff.py <scratch>/real <scratch>/harness`.
3. `OUT=$PWD/docs/screenshots/portal/phase-2/email npx vitest run --config docs/design-office/portal-phase-2-tools/render-digest.config.mts`
4. `node docs/design-office/portal-phase-2-tools/capture.mjs http://localhost:3231 docs/screenshots/portal/phase-2 docs/screenshots/portal/phase-2/email`
5. With the harness still on 3231: `node docs/design-office/portal-phase-2-tools/keywalk.mjs http://localhost:3231 docs/screenshots/portal/phase-2-keywalk.json`, then Lighthouse three times per route: `npx -y lighthouse@13.8.0 <url> --quiet --form-factor=mobile --only-categories=performance,accessibility,best-practices --output=json --output-path=docs/screenshots/portal/phase-2/lighthouse/<route>-run<n>.json --chrome-flags="--headless=new"`.
6. Stop the harness, then `E2E_PORT=3231 npm run e2e` (it starts its own dev server).
