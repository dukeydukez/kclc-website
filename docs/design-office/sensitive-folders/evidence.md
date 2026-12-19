# Sensitive folders: Design Office evidence pack

Worktree: kclc-website-sensitive-folders, branch feat/sensitive-folders, fix round 1 (base 4a15deb). Captured from the dev preview routes on localhost:3300 (`next dev`, PORTAL_PREVIEW_FIXTURES=1, no hosted credentials, no .env read). Evidence only, no design judgement. Fix round 1 (this version) answers the three round 1 reviews (murray-r1, canon-r1, screen-motion-r1) and the code review; every render below was recaptured after the fixes. See [brief.md](brief.md) and [strings.md](strings.md).

## Captures (PNG at 390 and 1440 px, full page)
Round 2 added the preview states for record full, missing file, the admin Sensitive switch and the two-step setup page, so every requested piece now has a capture.

| Piece | Route (all under /portal/preview) | Files |
|---|---|---|
| Files tab, locked card in the library | /files | files-library-locked-card-{390,1440}.png |
| Locked card, code entry | /files/sensitive | unlock-locked-* |
| Wrong code | /files/sensitive?state=wrong | unlock-wrong-code-* |
| Paused | ?state=paused | unlock-paused-* |
| Factor too new | ?state=too_new | unlock-factor-too-new-* |
| No factor / set up two-step | ?state=no_factor | unlock-no-factor-* |
| Unlocked banner with the time | ?state=unlocked | unlocked-banner-* |
| Locked again | ?state=expired (banner flips on load) | locked-again-* |
| Record full | ?state=record_full (folder open, error under the first file) | file-record-full-* |
| Missing file | ?state=missing | file-missing-* |
| Admin Sensitive switch on a folder | /admin/folders (Altar Call on, Hospitality off; the switch shows on ministry folders only) | admin-folders-sensitive-switch-on-*; ?state=off: admin-folders-sensitive-switch-off-* |
| Two-step setup, one-day-wait line shown | /security/setup | setup-with-wait-line-* |
| Two-step setup, line hidden | /security/setup?state=nowait | setup-without-wait-line-* |
| Super admin access record, names and emails | /admin/sensitive-access | access-record-*, access-record-one-folder-* (?folder=...), access-record-empty-* (?state=empty) |
| Focus on the code field and the button | /files/sensitive | focus-code-input-*, focus-unlock-button-* |
| Tab order on every screen (numbered stops) | all the routes above | tab-order-{name}-{390,1440}.png, tab-order.json |
| Four alert emails as HTML | rendered from src/lib/portal/security-alerts/emails.ts | emails/email-{1-person-added,2-person-removed,3-admin-changed-added,4-admin-unledgered}-{390,1440}.png, plus .html and .txt; extra: email-extra-admin-changed-removed-*, and email-1b-person-added-no-sensitive-line-* (email 1 without the one-day-wait line, for people who cannot open a sensitive folder). Round 4 adds, per email: email-*-inbox-390.png (the phone inbox row and the opened message) and email-*-dark-390.png (rendered with real prefers-color-scheme: dark emulation, since the emails now ship a dark rule) |

## Not captured
- Nothing from the requested list. Two limits: the setup preview is a fixture (grey square for the QR code, a dummy setup key, a code typed into it would try a real Supabase call and show an error), and record full / missing show the error line a failed View or Download leaves, not the click that causes it.
- The "wait" line is shown by ?state=wait (the default); the real page shows it only to sensitive-folder members and super admins.

## Notes on capture
- The Next.js dev indicator showed "4 Issues" in the first pass. They are PortalEnvError logs from the portal shell (me, admin check, plans check, what's new) because no Supabase credentials exist locally; the shell falls back. The indicator is hidden in the PNGs.
- Full-page shots show the fixed bottom nav floating mid-page at 390. That is a full-page screenshot artifact, as in the portal-alerts pack.
- The "countdown" is a clock time ("Unlocked until 7:15 p.m."), not a ticking timer. The preview computes it from the request time, so the time in each PNG is the capture time plus 15 minutes.
- Dummy people: Odette Fraser (odette.fraser@kclc.test) and Pastor Marcus Reid (long address, to test wrapping).
- Round 3 recaptured the admin-folders and setup renders after the tap-target fixes (the Sign out button also appears on the pending and about-you pages, which are not in this pack).
- Round 2 recaptured the access record (label fix), all email renders (paragraph fix), record full and missing (width fix) and the five new previews. Other PNGs are from round 1 and unchanged by the code changes.

## Fixes made in round 2 (code, no wording changes)
- "Refused: two-step new or changed" now has a no-break space before "changed" (src/lib/portal/files/sensitive.ts).
- Alert email HTML binds the last two words of each paragraph with a no-break space (emails.ts, bindEnd). That covers "right away." and the admin "{name} (email)." ending, which now reads "Tia Team (email)." glued from "Team" to the bracket. The plain-text bodies are untouched and contain no no-break space.
- The first capture of record full showed a defect: the error line was one long unbroken line in the buttons column, which squeezed the file name to a few letters wide at 1440. FileActions now caps the error line at max-w-xs and wraps it.
- The new Admin Folders preview found a real defect on the live Folders page: the table was 720 px wide with hidden text outside the viewport at 390, so the page scrolled sideways (scrollWidth 666) and the overflow guard flagged it. The table is now a new `FoldersTable` in FolderEditor.tsx that stacks each folder as a card below 640 px (labels for "Who can see it", "Ministry" and "Order"), and both the live page and the preview use it.

## Fixes made in fix round 1 (code)
- Locked again now shows the full lock card (6-digit code field, Unlock folder, record notice) in place of the list. The "← All folders" link is still there: it is FolderScreen's own link above the banner (the earlier note saying there was no back link was wrong). Test: UnlockedBanner and FolderScreen "locked again" tests.
- Factor too new hides the code field, the Unlock button and the "Enter the 6-digit code..." line. No factor hides that line. Paused disables the field as well as the button, and shows a clock time ("Too many tries. Try again after 3:45 p.m.").
- Access record: label "Unlocked with code"; emails break only after "@" or "." (wbr, and overflow-wrap:normal on the email); folder names kept whole.
- Record full moved into the unlocked banner beside Lock now (a context from the banner to the file buttons); the missing-file line stays under the file.
- Whole personal names in the email HTML are bound with no-break spaces; `bindEnd` skips a last word over 20 characters. Ministry and folder names stay whole in the screens. The setup intro keeps "gets out." together (shared SETUP_INTRO constant, real page and preview).
- Admin Folders table: stacks to cards up to 1280 px (was 640), explicit table roles, a "Sensitive" column holding only the switch, accessible name "Sensitive folder: {folder name}" and the hint linked by aria-describedby. The overflow spec now also runs the folders previews at 700, 768, 1024 and 1280 px.
- Record notice is body size (text-sm, 7.3:1 on white) and names code attempts, opens, downloads, uploads and deletes.
- Minors: the setup preview's Sign out is inert (`preview`); the TotpSetup `preview` prop carries a "never pass outside /portal/preview" comment.
- Dwayne's two copy decisions (LEDGER 2026-12-16 20:00): "tell Dwayne" in emails 1 and 2 and factorTooNew; email 1's one-day-wait line only for approved super admins and members of a ministry with a sensitive folder, frozen in the outbox (migration 20261226000200, pg tests added).

### Mono font on the setup key (kept on purpose)
The setup key is typed into an authenticator app by hand and must be copied exactly, so it stays in a monospace face: it separates 0 from O and 1 from l.

## Machine checks
Measured in Chromium by script (scope: the main region). Raw data: machine-checks.json, emails/email-checks.json, tab-order.json, focus-and-motion.json, web-vitals.json, emails/email-inbox-checks.json.

Stranded-word check, widened in fix round 1: it now tests every element that holds its own text (paragraphs, headings, buttons, labels, list items, table cells, spans, and plain div text such as the setup intro), with two or more words, and skips only elements that contain a block-level child. The earlier selector missed div text. A last line holding one word fails, except a single token over 20 characters (a long email on its own line is a full address, not a stranded word). The check ran on every render below, the emails included. Fix round 2 adds a hyphen-break check: any hyphenated word (up to 20 characters) whose pieces land on two lines fails. It tested 118 hyphenated words across the 34 screens and found 0 breaks (the first run caught "follow-up" splitting at 390 on the access record; the folder name is now bound at its last two words and the File and Folder cells keep hyphenated words whole). Overflow = documentElement scrollWidth > clientWidth. Taps under 44 px = links, buttons and inputs.

### Screens
| Capture | Overflow | Elements checked for stranded words | Stranded | Taps under 44 px | Contrast fails |
|---|---|---|---|---|---|
| access-record-1440.png | pass (1440/1440) | 51 | 0 | 0 of 10 | 0 of 83 (min 7.3) |
| access-record-390.png | pass (390/390) | 101 | 0 | 0 of 10 | 0 of 133 (min 7.3) |
| access-record-empty-1440.png | pass (1440/1440) | 7 | 0 | 0 of 9 | 0 of 14 (min 7.3) |
| access-record-empty-390.png | pass (390/390) | 7 | 0 | 0 of 9 | 0 of 14 (min 7.3) |
| access-record-one-folder-1440.png | pass (1440/1440) | 41 | 0 | 0 of 9 | 0 of 68 (min 7.3) |
| access-record-one-folder-390.png | pass (390/390) | 81 | 0 | 0 of 9 | 0 of 108 (min 7.3) |
| admin-folders-sensitive-switch-off-1440.png | pass (1440/1440) | 19 | 0 | 0 of 26 | 0 of 45 (min 7.3) |
| admin-folders-sensitive-switch-off-390.png | pass (390/390) | 23 | 0 | 0 of 26 | 0 of 59 (min 7.3) |
| admin-folders-sensitive-switch-on-1440.png | pass (1440/1440) | 19 | 0 | 0 of 26 | 0 of 45 (min 7.3) |
| admin-folders-sensitive-switch-on-390.png | pass (390/390) | 23 | 0 | 0 of 26 | 0 of 59 (min 7.3) |
| file-missing-1440.png | pass (1440/1440) | 16 | 0 | 0 of 12 | 0 of 31 (min 6.67) |
| file-missing-390.png | pass (390/390) | 16 | 0 | 0 of 12 | 0 of 31 (min 6.67) |
| file-record-full-1440.png | pass (1440/1440) | 16 | 0 | 0 of 12 | 0 of 31 (min 6.67) |
| file-record-full-390.png | pass (390/390) | 16 | 0 | 0 of 12 | 0 of 31 (min 6.67) |
| files-library-locked-card-1440.png | pass (1440/1440) | 27 | 0 | 0 of 13 | 0 of 42 (min 6.67) |
| files-library-locked-card-390.png | pass (390/390) | 27 | 0 | 0 of 13 | 0 of 42 (min 6.67) |
| locked-again-1440.png | pass (1440/1440) | 6 | 0 | 0 of 3 | 0 of 9 (min 7.3) |
| locked-again-390.png | pass (390/390) | 6 | 0 | 0 of 3 | 0 of 9 (min 7.3) |
| setup-with-wait-line-1440.png | pass (1440/1440) | 14 | 0 | 0 of 4 | 0 of 16 (min 7.3) |
| setup-with-wait-line-390.png | pass (390/390) | 14 | 0 | 0 of 4 | 0 of 16 (min 7.3) |
| setup-without-wait-line-1440.png | pass (1440/1440) | 13 | 0 | 0 of 4 | 0 of 15 (min 7.3) |
| setup-without-wait-line-390.png | pass (390/390) | 13 | 0 | 0 of 4 | 0 of 15 (min 7.3) |
| unlock-factor-too-new-1440.png | pass (1440/1440) | 3 | 0 | 0 of 1 | 0 of 6 (min 7.3) |
| unlock-factor-too-new-390.png | pass (390/390) | 3 | 0 | 0 of 1 | 0 of 6 (min 7.3) |
| unlock-locked-1440.png | pass (1440/1440) | 5 | 0 | 0 of 3 | 0 of 8 (min 7.3) |
| unlock-locked-390.png | pass (390/390) | 5 | 0 | 0 of 3 | 0 of 8 (min 7.3) |
| unlock-no-factor-1440.png | pass (1440/1440) | 5 | 0 | 0 of 2 | 0 of 8 (min 7.3) |
| unlock-no-factor-390.png | pass (390/390) | 5 | 0 | 0 of 2 | 0 of 8 (min 7.3) |
| unlock-paused-1440.png | pass (1440/1440) | 6 | 0 | 0 of 3 | 0 of 9 (min 7.3) |
| unlock-paused-390.png | pass (390/390) | 6 | 0 | 0 of 3 | 0 of 9 (min 7.3) |
| unlock-wrong-code-1440.png | pass (1440/1440) | 6 | 0 | 0 of 3 | 0 of 9 (min 7.3) |
| unlock-wrong-code-390.png | pass (390/390) | 6 | 0 | 0 of 3 | 0 of 9 (min 7.3) |
| unlocked-banner-1440.png | pass (1440/1440) | 15 | 0 | 0 of 12 | 0 of 30 (min 6.67) |
| unlocked-banner-390.png | pass (390/390) | 15 | 0 | 0 of 12 | 0 of 30 (min 6.67) |

### Emails (560 px column; no buttons or links in the bodies)
| Capture | Overflow | Stranded | Contrast fails |
|---|---|---|---|
| emails/email-1-person-added-390.png | pass (390/390) | 0 | 0 of 7 (min 9.5) |
| emails/email-1-person-added-1440.png | pass (1440/1440) | 0 | 0 of 7 (min 9.5) |
| emails/email-1b-person-added-no-sensitive-line-390.png | pass (390/390) | 0 | 0 of 6 (min 9.5) |
| emails/email-1b-person-added-no-sensitive-line-1440.png | pass (1440/1440) | 0 | 0 of 6 (min 9.5) |
| emails/email-2-person-removed-390.png | pass (390/390) | 0 | 0 of 6 (min 9.5) |
| emails/email-2-person-removed-1440.png | pass (1440/1440) | 0 | 0 of 6 (min 9.5) |
| emails/email-3-admin-changed-added-390.png | pass (390/390) | 0 | 0 of 5 (min 9.5) |
| emails/email-3-admin-changed-added-1440.png | pass (1440/1440) | 0 | 0 of 5 (min 9.5) |
| emails/email-4-admin-unledgered-390.png | pass (390/390) | 0 | 0 of 5 (min 9.5) |
| emails/email-4-admin-unledgered-1440.png | pass (1440/1440) | 0 | 0 of 5 (min 9.5) |
| emails/email-extra-admin-changed-removed-390.png | pass (390/390) | 0 | 0 of 5 (min 9.5) |
| emails/email-extra-admin-changed-removed-1440.png | pass (1440/1440) | 0 | 0 of 5 (min 9.5) |

Emails in context: `emails/email-*-inbox-390.png` shows the row a phone inbox displays (sender "Kingsway Staff Portal", subject, two lines of preview) and the opened message below it. Every inbox mock had scrollWidth 390 (emails/email-inbox-checks.json). The sender name and time are dummy values; the real from-name is set by PORTAL_EMAIL_FROM.

Dark mode, `emails/email-*-dark-390.png`: since fix round 2 the emails declare `color-scheme: light dark` (meta and supported-color-schemes) and carry a `@media (prefers-color-scheme: dark)` rule. The renders use real dark colour-scheme emulation on the unmodified HTML, with no inversion filter. The navy band is never recoloured and stays navy (rgb 19,21,55) with its gold "STAFF PORTAL" line; the page goes near-black (#0B0C1C), the card a lifted navy (#1B1D40), body text #F1F1EA, links gold #E8B820, row labels #F0C4D2. A contrast check ran on all six dark renders (`emails/email-dark-checks.json`): 0 fails, minimum 9.5:1, no overflow, no stranded words. Apps that force their own dark algorithm (some Gmail and Outlook builds) can still recolour the email; that cannot be tested here and the 4.5:1 floor holds for the declared rules only.

### Worst-state contrast
Lowest ratio across every screen: 6.67:1 on "3 files" in file-missing-1440.png. Need 4.5:1 for normal text. All screens pass.

### Keyboard tab order, every screen
Tab from the top of the page; the table lists the stops inside the page (the portal's sidebar, bottom bar and the admin tab strip are the same on every screen and are left out). Each stop is numbered on `tab-order-{name}-{width}.png`. Checks: every stop shows a focus ring (outline or shadow), and the order never jumps back up or left to an earlier place on the page.

| Screen | 390 px stops | 1440 px stops | Stop without a ring | Out of reading order |
|---|---|---|---|---|
| access-record | Account > All sensitive foldersA > Show > Older | All sensitive foldersA > Show > Older | 0 | 0 |
| access-record-empty | Account > All sensitive foldersA > Show | All sensitive foldersA > Show | 0 | 0 |
| access-record-one-folder | Account > All sensitive foldersA > Show | All sensitive foldersA > Show | 0 | 0 |
| admin-folders-sensitive-switch-off | Account > fn-00000000-0000-4000- > Sensitive folder: Alta > fo-00000000-0000-4000- > Save > Delete > fn-00000000-0000-4000- > Sensitive folder: Hosp > fo-00000000-0000-4000- > Save > Delete > fn-00000000-0000-4000- > fo-00000000-0000-4000- > Save > Delete > fn-00000000-0000-4000- > fo-00000000-0000-4000- > Save > Delete | fn-00000000-0000-4000- > Sensitive folder: Alta > fo-00000000-0000-4000- > Save > Delete > fn-00000000-0000-4000- > Sensitive folder: Hosp > fo-00000000-0000-4000- > Save > Delete > fn-00000000-0000-4000- > fo-00000000-0000-4000- > Save > Delete > fn-00000000-0000-4000- > fo-00000000-0000-4000- > Save > Delete | 0 | 0 |
| admin-folders-sensitive-switch-on | Account > fn-00000000-0000-4000- > Sensitive folder: Alta > fo-00000000-0000-4000- > Save > Delete > fn-00000000-0000-4000- > Sensitive folder: Hosp > fo-00000000-0000-4000- > Save > Delete > fn-00000000-0000-4000- > fo-00000000-0000-4000- > Save > Delete > fn-00000000-0000-4000- > fo-00000000-0000-4000- > Save > Delete | fn-00000000-0000-4000- > Sensitive folder: Alta > fo-00000000-0000-4000- > Save > Delete > fn-00000000-0000-4000- > Sensitive folder: Hosp > fo-00000000-0000-4000- > Save > Delete > fn-00000000-0000-4000- > fo-00000000-0000-4000- > Save > Delete > fn-00000000-0000-4000- > fo-00000000-0000-4000- > Save > Delete | 0 | 0 |
| file-missing | Account > ← All folders > Lock now > View Altar call follow > Download Altar call fo > Delete Altar call foll > Download Prayer partne > Delete Prayer partner  > View Salvation card sc > Download Salvation car > Delete Salvation card  > file > Upload file | ← All folders > Lock now > View Altar call follow > Download Altar call fo > Delete Altar call foll > Download Prayer partne > Delete Prayer partner  > View Salvation card sc > Download Salvation car > Delete Salvation card  > file > Upload file | 0 | 0 |
| file-record-full | Account > ← All folders > Lock now > View Altar call follow > Download Altar call fo > Delete Altar call foll > Download Prayer partne > Delete Prayer partner  > View Salvation card sc > Download Salvation car > Delete Salvation card  > file > Upload file | ← All folders > Lock now > View Altar call follow > Download Altar call fo > Delete Altar call foll > Download Prayer partne > Delete Prayer partner  > View Salvation card sc > Download Salvation car > Delete Salvation card  > file > Upload file | 0 | 0 |
| files-library-locked-card | Account > q > Search > Templates & FormsChurc > Brand & MediaChurch-wi > PoliciesChurch-wideAll > 2027 VisionChurch-wide > Meeting NotesChurch-wi > Board & FinanceChurch- > Altar CallIntercession > Marriage course handou > Worship team resources > YouthYouthThis ministr > Photos  | q > Search > Templates & FormsChurc > Brand & MediaChurch-wi > PoliciesChurch-wideAll > 2027 VisionChurch-wide > Meeting NotesChurch-wi > Board & FinanceChurch- > Altar CallIntercession > Marriage course handou > Worship team resources > YouthYouthThis ministr > Photos  | 0 | 0 |
| locked-again | Account > ← All folders > code > Unlock folder | ← All folders > code > Unlock folder | 0 | 0 |
| setup-with-wait-line | Copy setup key > code > Turn on two-step sign- > Sign out | Copy setup key > code > Turn on two-step sign- > Sign out | 0 | 0 |
| setup-without-wait-line | Copy setup key > code > Turn on two-step sign- > Sign out | Copy setup key > code > Turn on two-step sign- > Sign out | 0 | 0 |
| unlock-factor-too-new | Account > ← All folders | ← All folders | 0 | 0 |
| unlock-locked | Account > ← All folders > code > Unlock folder | ← All folders > code > Unlock folder | 0 | 0 |
| unlock-no-factor | Account > ← All folders > Set up two-step sign-i | ← All folders > Set up two-step sign-i | 0 | 0 |
| unlock-paused | Account > ← All folders | ← All folders | 0 | 0 |
| unlock-wrong-code | Account > ← All folders > code > Unlock folder | ← All folders > code > Unlock folder | 0 | 0 |
| unlocked-banner | Account > ← All folders > Lock now > View Altar call follow > Download Altar call fo > Delete Altar call foll > Download Prayer partne > Delete Prayer partner  > View Salvation card sc > Download Salvation car > Delete Salvation card  > file > Upload file | ← All folders > Lock now > View Altar call follow > Download Altar call fo > Delete Altar call foll > Download Prayer partne > Delete Prayer partner  > View Salvation card sc > Download Salvation car > Delete Salvation card  > file > Upload file | 0 | 0 |

Findings: no stop is missing a focus ring and none is out of order. Paused leaves "All folders" as the only stop on the screen, since both the code field and the Unlock button are disabled (by design). Factor too new has only the back link, since there is nothing to do but wait. The code field comes before Unlock folder on locked, wrong code and locked again. At 390 the header's logo link and Account link come first (the logo is left out of the table, Account shows as the first stop).

The earlier code-entry capture (focus-code-input-*.png, focus-unlock-button-*.png, focus-and-motion.json) was re-run.

### Reduced motion on the countdown
- With prefers-reduced-motion: reduce and with no-preference, the banner has no CSS animation, no running Web Animations, and its text did not change over 2.5 seconds (it is a fixed clock time, not a ticking countdown). Compared at 390 and 1440 (focus-and-motion.json, re-run in fix round 1).
- Under reduce, the global stylesheet collapses transition durations to 1e-05s. The Lock now button keeps its 0.2s colour transition under no-preference only.
- The flip to "This folder locked again..." happens by a one-shot timer at lockAt with no motion; locked-again-*.png shows it after load.

### Web Vitals on a production build
Method, stated plainly: Lighthouse is not installed here, so this uses Playwright and the browser's own PerformanceObserver APIs. The preview routes return 404 in a production build by design, so a temporary copy of the project (outside the repo) had the `NODE_ENV === "production"` gate in each preview page and the dev-only preview exemption in `src/lib/portal/access.ts` patched out. It was built with `next build` and served with `next start` on localhost. The repo itself is unchanged. Each cell is the median of 3 fresh page loads. Mobile = 390 x 844 with a 4x CPU slowdown; desktop = 1440 x 900, no slowdown. No network throttling (localhost), so LCP and FCP are optimistic and equal in most cases (the largest paint is text). LCP and FCP: PerformanceObserver. CLS: layout-shift entries without recent input. TBT: sum of (long task - 50 ms) after first contentful paint. INP: the longest event-timing entry over one real interaction per page (typing a code, clicking Lock now, flipping the switch, Copy setup key, typing in search; 0 means no interaction over 16 ms). These are lab numbers on fixture data, not field data, and the copy tested predates the "tell Dwayne" wording change, which does not affect timing.

| Screen | Profile | LCP | FCP | CLS | TBT | INP |
|---|---|---|---|---|---|---|
| unlock-locked | mobile | 100 ms | 100 ms | 0 | 2 ms | 0 ms |
| unlocked-banner | mobile | 104 ms | 104 ms | 0 | 6 ms | 16 ms |
| access-record | mobile | 104 ms | 104 ms | 0 | 0 ms | 0 ms |
| admin-folders | mobile | 108 ms | 108 ms | 0 | 10 ms | 16 ms |
| setup | mobile | 100 ms | 100 ms | 0 | 0 ms | 48 ms |
| library | mobile | 96 ms | 96 ms | 0 | 0 ms | 0 ms |
| unlock-locked | desktop | 40 ms | 40 ms | 0 | 0 ms | 0 ms |
| unlocked-banner | desktop | 44 ms | 44 ms | 0 | 0 ms | 16 ms |
| access-record | desktop | 100 ms | 100 ms | 0 | 0 ms | 16 ms |
| admin-folders | desktop | 52 ms | 52 ms | 0 | 0 ms | 16 ms |
| setup | desktop | 56 ms | 56 ms | 0 | 0 ms | 48 ms |
| library | desktop | 48 ms | 48 ms | 0 | 0 ms | 0 ms |

Reading: every figure is inside the "good" bands (LCP 2500 ms, CLS 0.1, INP 200 ms, TBT 200 ms). Largest INP is 48 ms (Copy setup key, both profiles).

## Real-device check
Dwayne opened the portal on his own iPhone in Safari over the local network on December 16, 2026 at 9:14 to 9:15 p.m. and looked at four screens: the locked card (`iphone-locked-card.png`), the access record (`iphone-access-record.png`), Admin Folders (`iphone-admin-folders-before-fix.png`) and two-step setup (`iphone-two-step-setup.png`). No text was cut off, nothing scrolled sideways, and tap sizes felt right. The one defect: the "Only this ministry's members and super admins can open it..." hint showed under every ministry folder, including "Hospitality schedules" with the switch off, which reads as if that folder is locked. Fixed in the final fix: the hint now follows the live switch. On shows the original line; off shows the approved "Turn this on to limit it to this ministry's members and super admins, with their two-step code each time." Recaptured `admin-folders-sensitive-switch-on-*` and `-off-*` at 390 and 1440; all four pass overflow, stranded-word, hyphen, contrast (min 7.3:1) and tap-target checks. Test: FolderEditor "switch-off hint" tests, including the refused-save case.

### Mail-app render check (canon #29), December 19, 2026
The four alert emails, sent for real on production during the live hidden test (test account Portal Test, dwayne+anything@corexcreative.com): "a new authenticator was added" and "an authenticator was removed" to the person, and two "Two-step sign-in changed: Portal Test" to the super admin (dholness@kclcministries.org). Delivered 9:34:46 and 9:40:46 a.m. Toronto through Resend. Dwayne opened them on his iPhone in Apple Mail and in the Gmail app and reported on December 19: "the emails look good on iPhone Mail and Gmail". Dwayne also confirmed on December 19 that he checked light and dark mode. Canon #29 condition met.

## Fix round 2
No wording changed. Changes: the paused field is styled like the disabled button (grey fill, grey border, not-allowed cursor, no burgundy border); "follow-up" no longer breaks across lines; dark-mode emails (above); a record-full refusal on upload goes to the banner like download and delete; a component test runs a real Download click to the banner message; record-page email addresses can wrap anywhere at 390 only; a pg test proves an unapproved member gets no sensitive line; no-break spaces in source and tests are `\u00a0` escapes; stacked JSDoc merged.
Paused clock time: the refusal carries no timestamp, so the screen keeps "now + 15 minutes", which is the longest the pause can last. It is documented on `pauseEnds`, and tests cover the November fall-back (1:10 a.m.), the March spring-forward (3:10 a.m.) and midnight (12:10 a.m.).
Recaptured at 390 and 1440: every screen and email, plus six dark emails. Full checks: tsc clean, vitest 4416 of 4416, lint 29 (baseline), build OK.

## Machine-check failures left
- None. Every screen, email and mid-width run passes overflow, stranded-word (widened), contrast (min 4.5:1) and tap-target (44 px) checks; every tab stop shows a focus ring.
