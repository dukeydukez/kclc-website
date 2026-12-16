# KCLC staff portal phone alerts: Design Office evidence pack

Worktree: kclc-website-notifications, branch feat/portal-notifications, HEAD 65d41f7. Captured from the dev preview routes (PORTAL_PREVIEW_FIXTURES=1, PORTAL_PUSH_ENABLED=true) on localhost:3200. Evidence only, no design judgement.

## Brief
- What the screens are for: approved church staff turning on phone alerts for portal updates (event decisions, forum replies, updates, plan reviews, birthdays), from the home card and the Account > Alerts section.
- Audience: approved KCLC staff, many on older iPhones. iPhone needs the Home Screen app and iOS 16.4 or later, so the guide and update states matter most.
- Constraints: lock screens never show content (fixed wording table, no names or free text); the browser permission prompt only fires from a tap on "Turn on alerts".
- Brand: KCLC navy #131430, gold #F1C22A, burgundy #692638, existing portal components (Card, Button, Badge, Section).

## Captures (22 PNGs, this folder)
- home-card-ready-390.png
- home-card-ready-1440.png
- home-card-lost-SIMULATED-390.png
- home-card-lost-SIMULATED-1440.png
- home-guide-390.png
- home-guide-1440.png
- account-ready-390.png
- account-ready-1440.png
- account-subscribed-390.png
- account-subscribed-1440.png
- account-denied-390.png
- account-denied-1440.png
- account-guide-390.png
- account-guide-1440.png
- account-needs-update-390.png
- account-needs-update-1440.png
- account-unsupported-390.png
- account-unsupported-1440.png
- account-lost-390.png
- account-lost-1440.png
- lockscreen-sheet-390.png
- badge-sheet-800.png

Notes on capture:
- The home preview route only has two alert states (?alerts=card = ready, ?alerts=guide). There is no home "lost" route, so home-card-lost-SIMULATED-* is the ready capture with the button text swapped to "Turn alerts back on" by script. The real component renders that text for context "lost" (PushOptInCard.tsx:79).
- "Guide on its own at 390": home-guide-390.png (the guide card on home) and account-guide-390.png (guide inside Account).
- Account full-page shots show the fixed bottom nav bar floating mid-page; that is a full-page screenshot artifact, not a layout bug.
- Mock lock screens: lockscreen-sheet.html / lockscreen-sheet-390.png (iOS and Android style cards for all 11 table rows plus the worker FALLBACK, icon-192.png, badge-96.png at 24 px). Mock only, not real OS rendering.
- Badge sheet: badge-sheet.html / badge-sheet-800.png (96, 48, 24, 16 px on black and white). The badge is a single-colour glyph in practice; Android masks it, so check it reads as a silhouette.

## Machine checks
Scope for stranded words, tap targets and contrast is the alerts card/section only. Stranded = a paragraph or heading whose last rendered line holds one word (measured by word Range rects). Overflow = documentElement scrollWidth > clientWidth.

| Capture | Overflow (scrollW/clientW) | Stranded last-line words | Taps <44 px | Contrast fails |
|---|---|---|---|---|
| home-card-ready-390.png | pass (390/390) | 0 | 0 of 2 | 0 of 4 |
| home-card-ready-1440.png | pass (1440/1440) | 0 | 0 of 2 | 0 of 4 |
| home-card-lost-SIMULATED-390.png (simulated) | pass (390/390) | 0 | 0 of 2 | 0 of 4 |
| home-card-lost-SIMULATED-1440.png (simulated) | pass (1440/1440) | 0 | 0 of 2 | 0 of 4 |
| home-guide-390.png | pass (390/390) | 0 | 0 of 1 | 0 of 8 |
| home-guide-1440.png | pass (1440/1440) | 0 | 0 of 1 | 0 of 8 |
| account-ready-390.png | pass (390/390) | 0 | 0 of 1 | 0 of 3 |
| account-ready-1440.png | pass (1440/1440) | 0 | 0 of 1 | 0 of 3 |
| account-subscribed-390.png | pass (390/390) | 0 | 0 of 10 | 0 of 22 |
| account-subscribed-1440.png | pass (1440/1440) | 0 | 0 of 10 | 0 of 22 |
| account-denied-390.png | pass (390/390) | 0 | 0 of 0 | 0 of 2 |
| account-denied-1440.png | pass (1440/1440) | 0 | 0 of 0 | 0 of 2 |
| account-guide-390.png | pass (390/390) | 0 | 0 of 0 | 0 of 7 |
| account-guide-1440.png | pass (1440/1440) | 0 | 0 of 0 | 0 of 7 |
| account-needs-update-390.png | pass (390/390) | 0 | 0 of 0 | 0 of 2 |
| account-needs-update-1440.png | pass (1440/1440) | 0 | 0 of 0 | 0 of 2 |
| account-unsupported-390.png | pass (390/390) | 0 | 0 of 0 | 0 of 2 |
| account-unsupported-1440.png | pass (1440/1440) | 0 | 0 of 0 | 0 of 2 |
| account-lost-390.png | pass (390/390) | 0 | 0 of 1 | 0 of 3 |
| account-lost-1440.png | pass (1440/1440) | 0 | 0 of 1 | 0 of 3 |
| lockscreen-sheet-390.png | pass (390/390) | 0 | 0 of 0 | 0 of 0 |
| badge-sheet-800.png | pass (800/800) | 0 | 0 of 0 | 0 of 0 |

Result: no failures in any check (overflow, stranded words, tap targets, contrast). The repo's own Playwright overflow spec also lists all 9 alert routes at 390 and 1440 (e2e/overflow.spec.ts:80-88); not re-run here.

## Contrast (lowest ratios found; need 4.5 body, 3 large)
| Text | Colours | Size | Ratio | Need |
|---|---|---|---|---|
| Alerts need iOS 16.4 or later. | rgb(85, 85, 102) on rgb(255,255,255) | 14px | 7.3 | 4.5 |
| Alerts wait from 9 p.m. to 7 a.m., and o | rgb(85, 85, 102) on rgb(255,255,255) | 14px | 7.3 | 4.5 |
| Alerts you on the morning of a staff bir | rgb(85, 85, 102) on rgb(255,255,255) | 14px | 7.3 | 4.5 |
| Added | rgb(85, 85, 102) on rgb(255,255,255) | 12px | 7.3 | 4.5 |
| December 1, 2026 | rgb(85, 85, 102) on rgb(255,255,255) | 12px | 7.3 | 4.5 |
| · Last used | rgb(85, 85, 102) on rgb(255,255,255) | 12px | 7.3 | 4.5 |
| January 4, 2027 | rgb(85, 85, 102) on rgb(255,255,255) | 12px | 7.3 | 4.5 |
| November 20, 2026 | rgb(85, 85, 102) on rgb(255,255,255) | 12px | 7.3 | 4.5 |

Lowest of all alert text is the subtext grey rgb(85,85,102) on white at 7.3:1. Text over rgba backgrounds was composited against its ancestors; the error-line burgundy tint was included.

## Tap targets (every button/link/switch in the alert UI; flag < 44 px)
| Control | Size (px) |
|---|---|
| Turn on alerts | 112 x 44 |
| Not now | 58 x 44 |
| Turn alerts back on | 143 x 44 |
| button | 48 x 44 |
| Send me a test | 120 x 44 |
| Turn off on this device | 137 x 44 |
| Remove iPhone, added December 1, 2026 | 55 x 44 |
| Remove Mac, added November 20, 2026 | 55 x 44 |

Switches are 48 x 44, Remove buttons 55 x 44, so everything sits at the 44 px floor with none above it except the wider buttons. No gap measured between adjacent targets.

## Strings
/private/tmp/claude-501/s/184248363267/scratchpad/alerts-design/strings.md (file:line for every user-facing string). One flag for the copy pass: the worker fallback uses a straight apostrophe ("what's") where all other copy uses a curly one.
