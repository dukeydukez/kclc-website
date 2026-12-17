# Sensitive folders: Design Office evidence pack

Worktree: kclc-website-sensitive-folders, branch feat/sensitive-folders, HEAD 2ee89ae. Captured from the dev preview routes on localhost:3300 (`next dev`, PORTAL_PREVIEW_FIXTURES=1, no hosted credentials, no .env read). Evidence only, no design judgement. See [brief.md](brief.md) and [strings.md](strings.md).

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
| Four alert emails as HTML | rendered from src/lib/portal/security-alerts/emails.ts | emails/email-{1-person-added,2-person-removed,3-admin-changed-added,4-admin-unledgered}-{390,1440}.png, plus .html and .txt; extra: email-extra-admin-changed-removed-* |

## Not captured
- Nothing from the requested list. Two limits: the setup preview is a fixture (grey square for the QR code, a dummy setup key, a code typed into it would try a real Supabase call and show an error), and record full / missing show the error line a failed View or Download leaves, not the click that causes it.
- The "wait" line is shown by ?state=wait (the default); the real page shows it only to sensitive-folder members and super admins.

## Notes on capture
- The Next.js dev indicator showed "4 Issues" in the first pass. They are PortalEnvError logs from the portal shell (me, admin check, plans check, what's new) because no Supabase credentials exist locally; the shell falls back. The indicator is hidden in the PNGs.
- Full-page shots show the fixed bottom nav floating mid-page at 390. That is a full-page screenshot artifact, as in the portal-alerts pack.
- The "countdown" is a clock time ("Unlocked until 7:15 p.m."), not a ticking timer. The preview computes it from the request time, so the time in each PNG is the capture time plus 15 minutes.
- Dummy people: Odette Fraser (odette.fraser@kclc.test) and Pastor Marcus Reid (long address, to test wrapping).
- Round 2 recaptured the access record (label fix), all email renders (paragraph fix), record full and missing (width fix) and the five new previews. Other PNGs are from round 1 and unchanged by the code changes.

## Fixes made in round 2 (code, no wording changes)
- "Refused: two-step new or changed" now has a no-break space before "changed" (src/lib/portal/files/sensitive.ts).
- Alert email HTML binds the last two words of each paragraph with a no-break space (emails.ts, bindEnd). That covers "right away." and the admin "{name} (email)." ending, which now reads "Tia Team (email)." glued from "Team" to the bracket. The plain-text bodies are untouched and contain no no-break space.
- The first capture of record full showed a defect: the error line was one long unbroken line in the buttons column, which squeezed the file name to a few letters wide at 1440. FileActions now caps the error line at max-w-xs and wraps it.
- The new Admin Folders preview found a real defect on the live Folders page: the table was 720 px wide with hidden text outside the viewport at 390, so the page scrolled sideways (scrollWidth 666) and the overflow guard flagged it. The table is now a new `FoldersTable` in FolderEditor.tsx that stacks each folder as a card below 640 px (labels for "Who can see it", "Ministry" and "Order"), and both the live page and the preview use it.

## Machine checks
Measured in Chromium by script (scope: the main region). Stranded = a paragraph, heading, button or label whose last rendered line holds one word (word Range rects); blocks that stack their own lines on purpose (the name over the email) are skipped. Overflow = documentElement scrollWidth > clientWidth. Raw data: machine-checks.json, emails/email-checks.json, focus-and-motion.json.

### Screens
| Capture | Overflow | Stranded last-line words | Taps under 44 px | Contrast fails |
|---|---|---|---|---|
| files-library-locked-card-390.png | pass (390/390) | 0 | 0 of 13 | 0 of 42 (min 6.67) |
| files-library-locked-card-1440.png | pass (1440/1440) | 0 | 0 of 13 | 0 of 42 (min 6.67) |
| unlock-locked-390.png | pass (390/390) | 0 | 0 of 3 | 0 of 8 (min 7.3) |
| unlock-locked-1440.png | pass (1440/1440) | 0 | 0 of 3 | 0 of 8 (min 7.3) |
| unlock-wrong-code-390.png | pass (390/390) | 0 | 0 of 3 | 0 of 9 (min 7.3) |
| unlock-wrong-code-1440.png | pass (1440/1440) | 0 | 0 of 3 | 0 of 9 (min 7.3) |
| unlock-paused-390.png | pass (390/390) | 0 | 0 of 3 | 0 of 9 (min 7.3) |
| unlock-paused-1440.png | pass (1440/1440) | 0 | 0 of 3 | 0 of 9 (min 7.3) |
| unlock-factor-too-new-390.png | pass (390/390) | 0 | 0 of 3 | 0 of 9 (min 7.3) |
| unlock-factor-too-new-1440.png | pass (1440/1440) | 0 | 0 of 3 | 0 of 9 (min 7.3) |
| unlock-no-factor-390.png | pass (390/390) | 0 | 0 of 2 | 0 of 9 (min 7.3) |
| unlock-no-factor-1440.png | pass (1440/1440) | 0 | 0 of 2 | 0 of 9 (min 7.3) |
| unlocked-banner-390.png | pass (390/390) | 0 | 0 of 12 | 0 of 30 (min 6.67) |
| unlocked-banner-1440.png | pass (1440/1440) | 0 | 0 of 12 | 0 of 30 (min 6.67) |
| locked-again-390.png | pass (390/390) | 0 | 0 of 1 | 0 of 3 (min 9.72) |
| locked-again-1440.png | pass (1440/1440) | 0 | 0 of 1 | 0 of 3 (min 9.72) |
| file-record-full-390.png | pass (390/390) | 0 | 0 of 12 | 0 of 31 (min 6.67) |
| file-record-full-1440.png | pass (1440/1440) | 0 | 0 of 12 | 0 of 31 (min 6.67) |
| file-missing-390.png | pass (390/390) | 0 | 0 of 12 | 0 of 31 (min 6.67) |
| file-missing-1440.png | pass (1440/1440) | 0 | 0 of 12 | 0 of 31 (min 6.67) |
| admin-folders-sensitive-switch-on-390.png | pass (390/390) | 0 | 0 of 26 | 0 of 54 (min 7.3) |
| admin-folders-sensitive-switch-on-1440.png | pass (1440/1440) | 0 | 0 of 26 | 0 of 46 (min 7.3) |
| admin-folders-sensitive-switch-off-390.png | pass (390/390) | 0 | 0 of 26 | 0 of 54 (min 7.3) |
| admin-folders-sensitive-switch-off-1440.png | pass (1440/1440) | 0 | 0 of 26 | 0 of 46 (min 7.3) |
| setup-with-wait-line-390.png | pass (390/390) | 0 | 2 of 4 (Copy setup key 88x20, Sign out 310x42) | 0 of 16 (min 7.3) |
| setup-without-wait-line-390.png | pass (390/390) | 0 | 2 of 4 (Copy setup key 88x20, Sign out 310x42) | 0 of 15 (min 7.3) |
| setup-with-wait-line-1440.png | pass (1440/1440) | 0 | 2 of 4 (Copy setup key 88x20, Sign out 368x42) | 0 of 16 (min 7.3) |
| setup-without-wait-line-1440.png | pass (1440/1440) | 0 | 2 of 4 (Copy setup key 88x20, Sign out 368x42) | 0 of 15 (min 7.3) |
| access-record-390.png | pass (390/390) | 0 | 0 of 10 | 0 of 130 (min 7.3) |
| access-record-one-folder-390.png | pass (390/390) | 0 | 0 of 9 | 0 of 107 (min 7.3) |
| access-record-empty-390.png | pass (390/390) | 0 | 0 of 9 | 0 of 14 (min 7.3) |
| access-record-1440.png | pass (1440/1440) | 0 | 0 of 10 | 0 of 80 (min 7.3) |
| access-record-one-folder-1440.png | pass (1440/1440) | 0 | 0 of 9 | 0 of 67 (min 7.3) |
| access-record-empty-1440.png | pass (1440/1440) | 0 | 0 of 9 | 0 of 14 (min 7.3) |

### Emails (560 px column; no buttons or links in the bodies)
| Capture | Overflow | Stranded last-line words | Contrast fails |
|---|---|---|---|
| emails/email-1-person-added-390.png | pass (390/390) | 0 | 0 of 7 (min 9.5) |
| emails/email-1-person-added-1440.png | pass (1440/1440) | 0 | 0 of 7 (min 9.5) |
| emails/email-2-person-removed-390.png | pass (390/390) | 0 | 0 of 6 (min 9.5) |
| emails/email-2-person-removed-1440.png | pass (1440/1440) | 0 | 0 of 6 (min 9.5) |
| emails/email-3-admin-changed-added-390.png | pass (390/390) | 0 | 0 of 5 (min 9.5) |
| emails/email-3-admin-changed-added-1440.png | pass (1440/1440) | 0 | 0 of 5 (min 9.5) |
| emails/email-4-admin-unledgered-390.png | pass (390/390) | 0 | 0 of 5 (min 9.5) |
| emails/email-4-admin-unledgered-1440.png | pass (1440/1440) | 0 | 0 of 5 (min 9.5) |
| emails/email-extra-admin-changed-removed-390.png | pass (390/390) | 0 | 0 of 5 (min 9.5) |
| emails/email-extra-admin-changed-removed-1440.png | pass (1440/1440) | 0 | 0 of 5 (min 9.5) |

### Worst-state contrast
Lowest ratio across every screen: 6.67:1 on "Forms, templates, policies and ministry " (rgb(85,85,102) on rgb(245,245,240), 16px) in files-library-locked-card-390.png. Need 4.5:1 for normal text. All screens pass.

### Keyboard focus order on the code entry (Tab from the top of the page)
- 390, locked and wrong-code: "← All folders" > input#unlock-code > button "Unlock folder". Five stops including the header logo and Account link; the field is the fourth and the submit button the fifth.
- 1440: button "Sign out" > "← All folders" > input#unlock-code > button "Unlock folder", after the shell's header, nav and footer links (18 stops in all).
- Every stop shows a solid 2px outline. The unlock field is reached before the submit button, and "All folders" comes before the field.
- Screens: focus-code-input-*.png, focus-unlock-button-*.png.

### Reduced motion on the countdown
- With prefers-reduced-motion: reduce and with no-preference, the banner has no CSS animation, no running Web Animations, and its text did not change over 2.5 seconds (it is a fixed clock time, not a ticking countdown). Compared at 390 and 1440.
- Under reduce, the global stylesheet collapses transition durations to 1e-05s. The Lock now button keeps its 0.2s colour transition under no-preference only.
- The flip to "This folder locked again..." happens by a one-shot timer at lockAt with no motion. The expired state (locked-again-*.png) shows it after load. Not captured: the exact moment of the flip on a ticking clock, since there is no live countdown.

## Machine-check failures left
- setup-with-wait-line and setup-without-wait-line, 390 and 1440: "Copy setup key" is a 88x20 px text button, under the 44 px target size. This is the shipped TotpSetup button, not preview code.
- Same pages: "Sign out" is 42 px tall (44 px wanted). Shipped SignOutButton.
- Nothing else: no overflow, no contrast failures, no stranded words in the screens or the emails.
