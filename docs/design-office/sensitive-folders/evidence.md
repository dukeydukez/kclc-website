# Sensitive folders: Design Office evidence pack

Worktree: kclc-website-sensitive-folders, branch feat/sensitive-folders, HEAD 2ee89ae. Captured from the dev preview routes on localhost:3300 (`next dev`, PORTAL_PREVIEW_FIXTURES=1, no hosted credentials, no .env read). Evidence only, no design judgement. See [brief.md](brief.md) and [strings.md](strings.md).

## Captures (PNG at 390 and 1440 px, full page)
| Piece | Route | Files |
|---|---|---|
| Files tab, locked card in the library | /portal/preview/files | files-library-locked-card-{390,1440}.png |
| Locked card, code entry | /portal/preview/files/sensitive | unlock-locked-{390,1440}.png |
| Wrong code | ?state=wrong | unlock-wrong-code-* |
| Paused | ?state=paused | unlock-paused-* |
| Factor too new | ?state=too_new | unlock-factor-too-new-* |
| No factor / set up two-step | ?state=no_factor | unlock-no-factor-* |
| Unlocked banner with the time | ?state=unlocked | unlocked-banner-* |
| Locked again | ?state=expired (banner flips on load) | locked-again-* |
| Super admin access record, names and emails | /portal/preview/admin/sensitive-access | access-record-*, plus access-record-one-folder-* (?folder=...) and access-record-empty-* (?state=empty) |
| Focus on the code field and the button | /portal/preview/files/sensitive | focus-code-input-*, focus-unlock-button-* |
| Four alert emails as HTML | rendered from src/lib/portal/security-alerts/emails.ts | emails/email-{1-person-added,2-person-removed,3-admin-changed-added,4-admin-unledgered}-{390,1440}.png, plus .html and .txt; extra: email-extra-admin-changed-removed-* |

## Not captured: no preview route exists (none built, per the brief)
- **Record full** and **missing file**: these are server-action error lines (recordFull, "We couldn’t find that file.") that FolderScreen shows after a real download or view. No ?state= value covers them (the sensitive preview supports locked, wrong, paused, too_new, no_factor, unlocked, expired). Wording is in strings.md.
- **Admin Sensitive switch on a folder**: the switch lives in FolderEditor (/portal/admin/folders), which has no preview route. PlanSwitch supports a preview prop, but nothing mounts it for this switch. Wording is in strings.md.
- **Two-step setup page, with and without the one-day-wait line**: /portal/security/setup reads Supabase (`my_access`) and TotpSetup enrols a factor through the browser client, and there is no preview route. Both lines are in strings.md.

## Notes on capture
- The Next.js dev indicator showed "4 Issues" in the first pass. They are PortalEnvError logs from the portal shell (me, admin check, plans check, what's new) because no Supabase credentials exist locally; the shell falls back. The indicator is hidden in the final PNGs; the console log was reviewed, not kept.
- Full-page shots show the fixed bottom nav floating mid-page at 390. That is a full-page screenshot artifact, as in the portal-alerts pack.
- The "countdown" is a clock time ("Unlocked until 7:15 p.m."), not a ticking timer. The preview computes it from the request time, so the time in each PNG is the capture time plus 15 minutes.
- Dummy people: Odette Fraser (odette.fraser@kclc.test) and Pastor Marcus Reid (long address, to test wrapping).

## Machine checks
Measured in Chromium by script (scope: the main region). Stranded = a paragraph, heading, button or label whose last rendered line holds one word (word Range rects); blocks that stack their own lines on purpose (the name over the email) are skipped. Overflow = documentElement scrollWidth > clientWidth. Raw data: machine-checks.json, emails/email-checks.json, focus-and-motion.json.

### Screens
| Capture | Overflow | Stranded last-line words | Taps under 44 px | Contrast fails |
|---|---|---|---|---|
| files-library-locked-card-390.png | pass (390/390) | 0 | 0 of 13 | 0 of 42 (min 6.67) |
| unlock-locked-390.png | pass (390/390) | 0 | 0 of 3 | 0 of 8 (min 7.3) |
| unlock-wrong-code-390.png | pass (390/390) | 0 | 0 of 3 | 0 of 9 (min 7.3) |
| unlock-paused-390.png | pass (390/390) | 0 | 0 of 3 | 0 of 9 (min 7.3) |
| unlock-factor-too-new-390.png | pass (390/390) | 0 | 0 of 3 | 0 of 9 (min 7.3) |
| unlock-no-factor-390.png | pass (390/390) | 0 | 0 of 2 | 0 of 9 (min 7.3) |
| unlocked-banner-390.png | pass (390/390) | 0 | 0 of 12 | 0 of 30 (min 6.67) |
| locked-again-390.png | pass (390/390) | 0 | 0 of 1 | 0 of 3 (min 9.72) |
| access-record-390.png | pass (390/390) | 0 | 0 of 10 | 0 of 130 (min 7.3) |
| access-record-one-folder-390.png | pass (390/390) | 0 | 0 of 9 | 0 of 107 (min 7.3) |
| access-record-empty-390.png | pass (390/390) | 0 | 0 of 9 | 0 of 14 (min 7.3) |
| files-library-locked-card-1440.png | pass (1440/1440) | 0 | 0 of 13 | 0 of 42 (min 6.67) |
| unlock-locked-1440.png | pass (1440/1440) | 0 | 0 of 3 | 0 of 8 (min 7.3) |
| unlock-wrong-code-1440.png | pass (1440/1440) | 0 | 0 of 3 | 0 of 9 (min 7.3) |
| unlock-paused-1440.png | pass (1440/1440) | 0 | 0 of 3 | 0 of 9 (min 7.3) |
| unlock-factor-too-new-1440.png | pass (1440/1440) | 0 | 0 of 3 | 0 of 9 (min 7.3) |
| unlock-no-factor-1440.png | pass (1440/1440) | 0 | 0 of 2 | 0 of 9 (min 7.3) |
| unlocked-banner-1440.png | pass (1440/1440) | 0 | 0 of 12 | 0 of 30 (min 6.67) |
| locked-again-1440.png | pass (1440/1440) | 0 | 0 of 1 | 0 of 3 (min 9.72) |
| access-record-1440.png | pass (1440/1440) | td: ...changed; span: ...changed | 0 of 10 | 0 of 80 (min 7.3) |
| access-record-one-folder-1440.png | pass (1440/1440) | 0 | 0 of 9 | 0 of 67 (min 7.3) |
| access-record-empty-1440.png | pass (1440/1440) | 0 | 0 of 9 | 0 of 14 (min 7.3) |

### Emails (560 px column; no buttons or links in the bodies)
| Capture | Overflow | Stranded last-line words | Contrast fails |
|---|---|---|---|
| emails/email-1-person-added-390.png | pass (390/390) | p: ...away. | 0 of 7 (min 9.5) |
| emails/email-1-person-added-1440.png | pass (1440/1440) | 0 | 0 of 7 (min 9.5) |
| emails/email-2-person-removed-390.png | pass (390/390) | p: ...away. | 0 of 6 (min 9.5) |
| emails/email-2-person-removed-1440.png | pass (1440/1440) | 0 | 0 of 6 (min 9.5) |
| emails/email-3-admin-changed-added-390.png | pass (390/390) | p: ...(odette.fraser@kclc.test). | 0 of 5 (min 9.5) |
| emails/email-3-admin-changed-added-1440.png | pass (1440/1440) | 0 | 0 of 5 (min 9.5) |
| emails/email-4-admin-unledgered-390.png | pass (390/390) | 0 | 0 of 5 (min 9.5) |
| emails/email-4-admin-unledgered-1440.png | pass (1440/1440) | 0 | 0 of 5 (min 9.5) |
| emails/email-extra-admin-changed-removed-390.png | pass (390/390) | p: ...(odette.fraser@kclc.test). | 0 of 5 (min 9.5) |
| emails/email-extra-admin-changed-removed-1440.png | pass (1440/1440) | p: ...(odette.fraser@kclc.test). | 0 of 5 (min 9.5) |

### Worst-state contrast
Lowest ratio across every screen: 6.67:1 on "Forms, templates, policies and ministry " (rgb(85,85,102) on rgb(245,245,240), 16px) in files-library-locked-card-390.png. Need 4.5:1 for normal text. All screens pass. The lowest text is grey helper copy on the off-white page background in the library; the unlock screens' lowest is 7.3:1 and the unlocked banner is white on navy.

### Keyboard focus order on the code entry (Tab from the top of the page)
- 390, locked and wrong-code: "← All folders" > input#unlock-code > button "Unlock folder". Five stops including the header logo and Account link; the field is the fourth and the submit button the fifth.
- 1440: button "Sign out" > "← All folders" > input#unlock-code > button "Unlock folder", after the shell's header, nav and footer links (18 stops in all).
- Every stop shows a solid 2px outline. The unlock field is reached before the submit button, and "All folders" comes before the field.
- Screens: focus-code-input-*.png, focus-unlock-button-*.png.

### Reduced motion on the countdown
- With prefers-reduced-motion: reduce and with no-preference, the banner has no CSS animation, no running Web Animations, and its text did not change over 2.5 seconds (it is a fixed clock time, not a ticking countdown). Compared at 390 and 1440.
- Under reduce, the global stylesheet collapses transition durations to 1e-05s. The Lock now button keeps its 0.2s colour transition under no-preference only.
- The flip to "This folder locked again..." happens by a one-shot timer at lockAt with no motion. The expired state (locked-again-*.png) shows it after load. Not captured: the exact moment of the flip on a ticking clock, since there is no live countdown.

## Machine-check failures
- access-record-1440.png: the "Refused: two-step new or changed" label wraps and leaves "changed" alone on its last line (td and span).
- Emails at 390 (person added, person removed, admin changed added and removed): a closing body paragraph leaves a one-word last line ("away." or the email address in brackets). admin-removed also at 1440. These are body paragraphs, not headings or buttons.
- No overflow, no contrast, and no tap-target failures.
