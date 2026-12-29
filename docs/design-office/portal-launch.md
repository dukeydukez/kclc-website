# Design Office evidence pack: KCLC staff portal, launch review (all screens)

Status: launch review evidence. Built by the maker at HEAD 51cb47d (branch feat/staff-portal). The maker captured and measured; the maker did not judge or approve. Defects found are listed, not fixed. Not yet reviewed by the Design Office.

## Piece
A private, signed-in web app at kclcministries.org/portal for Kingsway Community Life Centre staff. Screens under review: sign-in, request access, forgot password, home (filled and empty), calendar (month, agenda, approval queue, propose event, event detail), files (library, folder, search, upload states), updates (feed, filter, new/edit/error/done), ministries, directory (list, contact dialog, limit, sent, empty). Daily-use tool, not a campaign.

## One-page brief
About 60 approved church staff use the portal, and no one else. There are no volunteers and no congregation access; an administrator approves every account. The job: know what is happening this week, read what leadership posted, find a file, reach a colleague, and propose an event without chasing WhatsApp threads. The idea, carried over from the checkpoint: open every week on the month's theme, the way a bulletin opens on Sunday, so the portal reads as the church's own room and not a SaaS dashboard. The theme and the three Manifest priorities (Growth, Provision, Impact) run through every screen. Source for facts and scope: the spec (see Facts source).

## Palette and type tokens (from src/app/globals.css)
| Token | Value | Use |
|---|---|---|
| navy | #131537 | sidebar, top bar, theme hero, primary button |
| navy-light | #1a1d4a | hover and raised navy |
| burgundy | #6B2640 | eyebrows, links, ministry accents |
| gold | #E8B820 | rules, active marker, focus ring on navy, "Proposed" chips |
| gold-dark | #C99E1A | folder icons |
| offwhite | #F5F5F0 | page ground |
| darktext | #1A1A2E | body text |
| subtext | #555566 | secondary text |
| line | #7C7D8F | form control borders |
| silver | #CCCCCC | dividers |
| font-display | Georgia, Times New Roman, serif | headings |
| font-body | Calibri, Segoe UI, system-ui, sans-serif | body and UI |

Rendered body type in the screenshots is a system sans (Calibri is not present on this Mac), so Chromium fell back. Reviewers on Windows or Office-equipped machines will see Calibri. Primary button is navy with white text across the kit (the checkpoint's open decision appears settled in the renders: sign-in is now navy too).

## Routes and screenshots
Folder: docs/screenshots/portal/launch/ (gitignored). Each route has four files: `<slug>-390.png` (full page), `<slug>-390-fold.png` (390x844), `<slug>-1440.png` (full page), `<slug>-1440-fold.png` (1440x900). Dev server: next dev on port 3000 (port was free; curl to /portal/sign-in returned 200). Preview routes are fixture data, dev-only.

| Route | Files |
|---|---|
| `/portal/preview` | `preview-390[-fold].png`, `preview-1440[-fold].png` |
| `/portal/preview?state=empty` | `preview-state-empty-390[-fold].png`, `preview-state-empty-1440[-fold].png` |
| `/portal/sign-in` | `sign-in-390[-fold].png`, `sign-in-1440[-fold].png` |
| `/portal/sign-up` | `sign-up-390[-fold].png`, `sign-up-1440[-fold].png` |
| `/portal/forgot` | `forgot-390[-fold].png`, `forgot-1440[-fold].png` |
| `/portal/pending` (redirects to `/portal/sign-in?error=1`) | `pending-390[-fold].png`, `pending-1440[-fold].png` |
| `/portal/preview/calendar` | `preview-calendar-390[-fold].png`, `preview-calendar-1440[-fold].png` |
| `/portal/preview/calendar?view=agenda` | `preview-calendar-view-agenda-390[-fold].png`, `preview-calendar-view-agenda-1440[-fold].png` |
| `/portal/preview/calendar?view=queue` | `preview-calendar-view-queue-390[-fold].png`, `preview-calendar-view-queue-1440[-fold].png` |
| `/portal/preview/calendar/new` | `preview-calendar-new-390[-fold].png`, `preview-calendar-new-1440[-fold].png` |
| `/portal/preview/calendar/new?state=warnings` | `preview-calendar-new-state-warnings-390[-fold].png`, `preview-calendar-new-state-warnings-1440[-fold].png` |
| `/portal/preview/calendar/event` | `preview-calendar-event-390[-fold].png`, `preview-calendar-event-1440[-fold].png` |
| `/portal/preview/files` | `preview-files-390[-fold].png`, `preview-files-1440[-fold].png` |
| `/portal/preview/files?q=minutes` | `preview-files-q-minutes-390[-fold].png`, `preview-files-q-minutes-1440[-fold].png` |
| `/portal/preview/files/folder` | `preview-files-folder-390[-fold].png`, `preview-files-folder-1440[-fold].png` |
| `/portal/preview/files/folder?state=uploading` | `preview-files-folder-state-uploading-390[-fold].png`, `preview-files-folder-state-uploading-1440[-fold].png` |
| `/portal/preview/files/folder?state=error` | `preview-files-folder-state-error-390[-fold].png`, `preview-files-folder-state-error-1440[-fold].png` |
| `/portal/preview/files/folder?as=leadership` | `preview-files-folder-as-leadership-390[-fold].png`, `preview-files-folder-as-leadership-1440[-fold].png` |
| `/portal/preview/files/folder?state=empty` | `preview-files-folder-state-empty-390[-fold].png`, `preview-files-folder-state-empty-1440[-fold].png` |
| `/portal/preview/updates` | `preview-updates-390[-fold].png`, `preview-updates-1440[-fold].png` |
| `/portal/preview/updates?ministry=church-wide` | `preview-updates-ministry-church-wide-390[-fold].png`, `preview-updates-ministry-church-wide-1440[-fold].png` |
| `/portal/preview/updates?state=empty` | `preview-updates-state-empty-390[-fold].png`, `preview-updates-state-empty-1440[-fold].png` |
| `/portal/preview/updates/new` | `preview-updates-new-390[-fold].png`, `preview-updates-new-1440[-fold].png` |
| `/portal/preview/updates/new?state=error` | `preview-updates-new-state-error-390[-fold].png`, `preview-updates-new-state-error-1440[-fold].png` |
| `/portal/preview/updates/new?state=done` | `preview-updates-new-state-done-390[-fold].png`, `preview-updates-new-state-done-1440[-fold].png` |
| `/portal/preview/updates/new?state=edit` | `preview-updates-new-state-edit-390[-fold].png`, `preview-updates-new-state-edit-1440[-fold].png` |
| `/portal/preview/ministries` | `preview-ministries-390[-fold].png`, `preview-ministries-1440[-fold].png` |
| `/portal/preview/directory` | `preview-directory-390[-fold].png`, `preview-directory-1440[-fold].png` |
| `/portal/preview/directory?state=empty` | `preview-directory-state-empty-390[-fold].png`, `preview-directory-state-empty-1440[-fold].png` |
| `/portal/preview/directory?state=contact` | `preview-directory-state-contact-390[-fold].png`, `preview-directory-state-contact-1440[-fold].png` |
| `/portal/preview/directory?state=limit` | `preview-directory-state-limit-390[-fold].png`, `preview-directory-state-limit-1440[-fold].png` |
| `/portal/preview/directory?state=sent` | `preview-directory-state-sent-390[-fold].png`, `preview-directory-state-sent-1440[-fold].png` |

Note: `/portal/pending` has no preview route. It answers 307 and redirects an unauthenticated visitor to `/portal/sign-in?error=1`, so its screenshots show the sign-in screen, not the pending-approval screen. The real pending screen has not been captured.

### State captures (9 files)
- ContactDialog open on the directory: `preview-directory-state-contact-390[-fold].png`, `preview-directory-state-contact-1440[-fold].png` (also `-state-limit-` and `-state-sent-` variants in the route list).
- Form error on calendar/new: `preview-calendar-new-state-warnings-*` (preset clash and blackout messages) plus `state-calendar-new-empty-submit-{390,1440}[-fold].png`, a real click on "Submit for approval" with empty fields. The empty submit produces only the browser's native required-field bubble; the page shows no styled error (see observations).
- Keyboard focus on the shell nav: `state-nav-focus-1440-fold.png` and `state-nav-focus-1440-tab6-fold.png` (sidebar), `state-nav-focus-390-tabbar-fold.png` (mobile tab bar, Calendar focused), `state-nav-focus-390-fold.png` and `state-nav-focus-390-tab6-fold.png` (four and six Tabs on the home content).

Total: 137 PNG files (128 route captures across 32 routes, 9 state captures).

## Measurements
Method: Playwright Chromium, DOM evaluation per route at each width. Overflow = documentElement.scrollWidth against innerWidth. Clipped text uses the same test as e2e/overflow.spec.ts (outside viewport, or outside an overflow-clipping ancestor; sr-only skipped). Widows = the last rendered line of a heading, button, or button-like link holds one word while the text spans 2+ lines (elements with fewer than 3 words skipped). Tap target = smallest border box among visible links, buttons, inputs, selects, summary and ARIA button roles at 390; inline links inside running text are excluded from the column, listed separately below. Contrast = computed text colour composited over the effective ancestor background (alpha handled); the column shows the worst ratio among visible text, tested against 4.5:1 (3:1 for large text). Background images (hero watermark) are not sampled. Columns with two values are 390 / 1440.

| Route | scrollWidth/innerWidth at 390 | at 1440 | Clipped (390 / 1440) | Widows (390 / 1440) | Smallest tap target below 44px at 390 (non-inline) | Worst contrast (390 / 1440) |
|---|---|---|---|---|---|---|
| `/portal/preview` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 286.2x24 a "21 days of consecratio" | 6.67 / 6.67 |
| `/portal/preview?state=empty` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/sign-in` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 16x16 input "keepSignedIn" | 7.3 / 7.3 |
| `/portal/sign-up` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 45.6x17 a "Sign in" | 7.3 / 7.3 |
| `/portal/forgot` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 98.2x17 a "Back to sign in" | 7.3 / 7.3 |
| `/portal/pending` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 16x16 input "keepSignedIn" | 7.3 / 7.3 |
| `/portal/preview/calendar` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/calendar?view=agenda` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/calendar?view=queue` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/calendar/new` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 20x20 input "allDay" | 7.3 / 7.3 |
| `/portal/preview/calendar/new?state=warnings` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 20x20 input "allDay" | 7.3 / 7.3 |
| `/portal/preview/calendar/event` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/files` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/files?q=minutes` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/files/folder` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/files/folder?state=uploading` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/files/folder?state=error` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/files/folder?as=leadership` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/files/folder?state=empty` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/updates` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 34.3x44 a "Edit “Youth retreat pe" | 7.3 / 7.3 |
| `/portal/preview/updates?ministry=church-wide` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/updates?state=empty` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/updates/new` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/updates/new?state=error` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/updates/new?state=done` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/updates/new?state=edit` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| `/portal/preview/ministries` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 34.3x44 a "Edit “Youth retreat pe" | 6.67 / 6.67 |
| `/portal/preview/directory` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/directory?state=empty` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/directory?state=contact` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/directory?state=limit` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| `/portal/preview/directory?state=sent` | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |

Results in one line each:
- Overflow: none. scrollWidth equals innerWidth on all 32 routes at both widths.
- Clipped text: none on any route at either width.
- Widows: none detected in headings or buttons on any route at either width.
- Contrast: no failure. Worst pair on every route is subtext #555566 on off-white #F5F5F0 (6.67:1) or on white (7.30:1), both above 4.5:1.

Tap targets under 44px at 390 (full list, deduplicated across routes):
- Full-row home links (announcement and ministry-update titles): 286x24, 272x24, 253x24, 240x24, 226x24, 216x24, 201x24, on `/portal/preview` only. These are standalone links, not inline in a sentence.
- Standalone text links: "Back to sign in" 98x17, "Request access" 106x17, "Sign in" 46x17 (auth screens), "Forgot your password?" 155x17 (inline in a centred block).
- "Edit" icon-style link on updates and ministries: 34x44 (width under 44, height 44).
- Checkbox inputs: "Keep me signed in" 16x16 with a label box of 212x20; calendar/new "All day" and "Support needed" inputs are 20x20 but their labels are 318x44, so the touch area meets 44.
- Text, email, password and phone inputs on sign-in, sign-up, forgot: 310x42.
- Inline links in running text, listed for completeness and normally exempt (WCAG 2.5.8): phone numbers and emails on directory cards (17px high), "My account", ministry names in the queue, "planning form", "youth@kclcministries.org".

Focus ring (computed): 1440 sidebar links gold 2px solid; 390 tab bar navy 2px inset (offset -4px); page content links navy 2px, offset 2px; skip link uses the browser default auto ring (blue 1px).

## Observations (looked at the screenshots; not a judgement of the design)
Defects and rough edges seen:
1. Calendar preview heading order: see Known open items.
2. Home links at 390 are 24px tall rows (full-width, but short): announcement and ministry-update titles are under the 44px target the tab bar and buttons meet.
3. Auth text links ("Request access", "Sign in", "Back to sign in") are 17px tall at 390, well under 44.
4. Sign-in, sign-up and forgot inputs are 42px tall at 390, 2px under 44.
5. "Edit" links on updates and ministries are 34px wide at 390.
6. Request access copy says "For KCLC staff, leaders and ministry volunteers" and the role hint reads "Youth Pastor or Media Volunteer". The brief says no volunteers. The spec's goals line also mentions volunteers, so the copy matches the spec but not the audience stated in this brief.
7. Propose an event at 1440: the form column starts at about x=488 and is 720px wide, while every other screen's content starts at x=312. The heading and form sit visibly further right than on calendar, files and updates.
8. Empty submit on calendar/new gives only the browser's native "fill out this field" bubble. No styled errors, no summary. The styled error state exists only as a preset (`?state=warnings`, and `updates/new?state=error` shows a banner plus red field messages).
9. Contact dialog at 390 is pinned near the top and the directory heading and intro paragraph show through the dim layer above and below it. At 1440 it centres over the cards, with card text visible through the dim layer.
10. Sunday and blackout dates: calendar cells show "RESERVED" on March 26 and 28 with a burgundy top rule at 390 as thin bars only; the label is not shown at 390.
11. Home empty state header date reads Monday, December 14, 2026 with "Good evening", while the filled state reads January 4, 2027 with "Good morning". Fixture difference; both are fixtures.
12. Files folder list: "Marriage course handouts and session recordings" wraps to two lines, so that card is taller than its row neighbours at 1440; the badges stay aligned at the bottom.
13. The updates fixture includes a long four-line serif headline at 390 ("Rehearsals move to Thursday evenings ...") that dominates its card; and one file row reads "Uploaded by A former member".
14. The "Waiting for approval (3)" tab drops to a second row under Month and Agenda at 390.

Capture artefacts, not product defects (keep out of the review verdict):
- The Next.js dev overlay badge ("1 Issue" or "2 Issues") sits bottom-left on every dev screenshot and overlaps the 390 tab bar's Home tab. It does not exist in production. The "Issues" count is itself unexplained; the maker did not open it.
- Full-page 390 captures show the fixed tab bar mid-page where the viewport ended; the 390 fold shots show it correctly at the bottom.
- Full-page 1440 captures show the navy sidebar only 900px tall (viewport height) because it is fixed to the viewport.

What looked right: no sideways scroll or clipped text anywhere; consistent navy top bar and sidebar with the gold active marker; chips (Church-wide, Manifest, Proposed) read clearly; the hero on home reads before any data; empty states use a dashed box with a plain sentence; forms use visible labels and hint text above fields.

## Known open items
1. Calendar preview heading order: an h3 with no h2 above it on `/portal/preview/calendar` (month view). Not fixed.
2. Real-phone check is still to be done by Dwayne. All 390px renders are desktop Chromium emulation, so safe-area insets, on-screen keyboard behaviour, native date and time pickers, and real tap feel are unverified.
3. KJV theme verses are not yet supplied by KCLC, so the theme card shows the instruction state. No verse text is rendered on the theme card in these captures. (The updates fixture carries Isaiah 43:19 labelled "(KJV)" as sample content only.)

## Facts source
docs/superpowers/specs/2026-12-13-staff-portal-design.md. Theme names and the Manifest priorities come from the Dec 13, 2026 staff presentation as recorded there. All names, events, phone numbers (555 numbers), emails (example.test) and files in the renders are fixture data, not real people.

## Photo consent
No photography in the portal. There are no photographs, portraits or people imagery in any screen; the only imagery is the KCLC crest logo and line icons. A fixture file named "Church photography release form.docx" appears in the Brand & Media list as a document title only.

## How to reproduce
`cd` to the repo, `npx next dev -p 3000`, open any listed route. The capture script lives in the session scratchpad, not the repo; routes mirror e2e/overflow.spec.ts plus /portal/sign-up, /portal/forgot, /portal/pending.
