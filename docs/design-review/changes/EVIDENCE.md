# What’s new in the portal (changes page): visual evidence pack, round 2

Re-shot December 14, 2026 on branch `feat/portal-changelog` after Design Office round 1. Facts only: what was captured and what the machine checks found.

## What changed since round 1

- The page idea line the brief carries: staff see what was built, and asking for something leads somewhere.
- Ask line is now "Tell us what would make the portal easier. When we build it, it shows up here." and sits in the header, under the "Ask for a feature" button, same column (max-w-xs).
- Eyebrow "Portal updates" (was "Staff portal"). Home card row eyebrow "New in the portal" (was "Portal").
- Titles: "A Beta badge beside the portal name", "Follow Kingsway from the sidebar".
- Entry body capped at 65ch. Empty state reads "New portal features will be listed here."
- Each "Try it" link has the accessible name "Try it: <entry title>".
- Icon: megaphone replaces the spoked burst that read as a spinner.
- Entry times are the first staff-visible commit on main (see Dates below).
- Home card fixture used a hard-coded title; it now reads `CHANGES[0]`.

## Round 2 (Fix B)

- Entries can carry `asked: true` (no names, no credit text). Three do: web addresses clickable, super admins tidy forum posts, and a new entry for this page, "What’s new in the portal" (newest, no link, placeholder time 23:59 that the controller sets at release).
- Under each day heading a subtext line counts them: "1 of these began as a staff idea." or "{n} of these began as staff ideas." No line when the count is 0. Nothing points at an individual entry. December 14 shows "3 of these began as staff ideas."
- The Home Portal row now shows the new entry’s title ("What’s new in the portal").
- Populated 375/768/1440 and the Home shots were re-shot (35 files). Widow check: 0 flags. `contrast.json` no longer holds "element not found" rows. New row: staff-idea line, #555566 on #f5f5f0, 6.67:1, 14 px.

## Environment proof

`next dev --webpack -p 3058` (3058 free first; 3001 held by another process). Status codes from `curl`:

| Route | Status |
|---|---|
| /portal/preview/changes | 200 |
| /portal/preview/changes?state=empty | 200 |
| /portal/preview?unread=changes | 200 |
| /portal/preview?whatsnew=portal | 200 |
| /portal/changes (signed out) | 307 |

Server stopped after capture (port 3058 confirmed closed). Chrome via `playwright-core`, reduced motion on, Next dev badge hidden. Reproduce: `BASE=http://localhost:3058 node scripts/design-review-changes.cjs` (rewrites every PNG, `widow-check.json`, `contrast.json`).

## Screenshots (35 files)

| File | What it shows |
|---|---|
| `{changes-populated,changes-empty,home-whatsnew-portal}-{768,1440}.png` | Full page |
| `…-375.png` | Full page at 375 with fixed bars hidden, so no card is cut |
| `…-375-slice{n}.png` | Stitched 800 px viewport slices at 375, tab bar kept where it really sits |
| `…-375-viewport-with-tabbar.png` | First viewport at 375 with the fixed tab bar |
| `nav-dot-changes-only-{375,768,1440}.png` | Home viewport with only the What’s new dot on |
| `nav-dot-sidebar-navy-1440-crop.png`, `nav-dot-more-sheet-white-375.png` | Dot on navy sidebar, dot in the More sheet |
| `icon-changes-real-size.png`, `icon-changes-4x.png` | Directory, Admin, What’s new (megaphone) at 1x and 4x |
| `focus-*.png` | Focused states (see Keyboard) |

## Contrast (live cascade, WCAG relative luminance; translucent text composited on its surface)

Each row names the element measured and the screen it was measured on. `contrast.json` holds every run; a row is "element not found" only on screens where the element does not exist.

| Element | Screen | Foreground | Surface | Ratio | Size |
|---|---|---|---|---|---|
| Page h1 | changes | #131537 | #f5f5f0 | 16.13:1 | 30 px at 375 |
| Eyebrow "Portal updates" | changes | #6b2640 | #f5f5f0 | 9.72:1 | 12 px |
| Date heading | changes | #131537 | #f5f5f0 | 16.13:1 | 20 px |
| Entry title | changes | #131537 | #ffffff | 17.65:1 | 16 px |
| Entry body | changes | #555566 | #ffffff | 7.30:1 | 16 px |
| "Try it" link | changes | #131537 | #ffffff | 17.65:1 | 16 px |
| Primary button label "Ask for a feature" | changes | #ffffff | #131537 | 17.65:1 | 14 px |
| Ask line under the button | changes | #555566 | #f5f5f0 | 6.67:1 | 14 px |
| Empty state body | changes, empty | #555566 | #f5f5f0 | 6.67:1 | 14 px |
| Eyebrow "New in the portal" | Home card | #6b2640 | #ffffff | 10.63:1 | 12 px |
| Portal row link | Home card | #131537 | #ffffff | 17.65:1 | 16 px |
| Nav label, current page (What’s new) | 1440 sidebar | #ffffff | #131537 | 17.65:1 | 15 px |
| Nav label, other page (Home) | 1440 sidebar | #b8b8c3 (white at 70%) | #131537 | 8.99:1 | 15 px |
| Tab bar label | 375 tab bar | #555566 | #ffffff | 7.30:1 | 11 px |
| Gold dot on navy sidebar | 1440 | #e8b820 | #131537 | 9.50:1 | 8 px |
| Gold-deep dot on white (More button, More sheet row) | 375 | #9a7a0e | #ffffff | 4.07:1 | 8 px |

There is no per-entry "You asked" eyebrow; the day line replaces it.

## Stranded-word and overflow check

Same rules and code as the What’s new pack (`design-review-whats-new.cjs`, lifted verbatim). 3 screens x 3 widths = 9 runs. Result: 0 flags. The empty-state "live." flag is gone.

## Keyboard tab-through (Playwright, real Tab and Enter)

Page at 1440, tabbing from the top: the first stop after the sidebar is the header button, then each "Try it" link in order. Every stop shows a 2 px solid outline with 2 px offset (navy on the page, gold on the navy sidebar).

| Stop | Accessible name | Outline | Visible ring |
|---|---|---|---|
| Header button | Ask for a feature | 2 px navy, offset 2 | yes |
| Try it (x8) | Try it: React to forum posts, Try it: Super admins can tidy forum posts, Try it: Web addresses in forum posts are clickable, Try it: Image thumbnails and a Photos card on Files, Try it: Search the whole portal, Try it: Search the forum, Try it: New since your last visit, Try it: Profile pictures | 2 px navy, offset 2 | yes, all 8 |
| Sidebar link | What’s new | 2 px gold, offset 2 | yes |
| 375, More button | More, new items | 2 px navy, offset -4 | yes |
| 375, More sheet link | What’s new, new items | 2 px navy, offset -4 | yes |

Two entries (Beta badge, Follow Kingsway) have no link, so ten entries give eight "Try it" stops. Screenshots of focused states: `focus-page-ask-button-1440.png`, `focus-page-first-try-it-1440.png`, `focus-sidebar-whats-new-1440.png`, `focus-more-sheet-whats-new-375.png`. Raw log: `widow-check.json`, `notes[].keyboard`. The "Try it" link box measures 44 px by 44 px (`min-w-11` added; the text stays left-aligned and looks like a text link).

## Dates

Each entry’s time is its first staff-visible commit on `origin/main` (Toronto, December 14, 2026), not the last fix: profile pictures 08:51 (upload UI), Follow Kingsway 10:50, New since your last visit 16:18 (dots; Home list 16:23), Search the forum 16:28, Search the whole portal 16:37, Beta badge 17:03, Image thumbnails 17:28, Web addresses 17:32, Super admins edit 17:35, forum reactions 17:39. These are commit times, not deploy times. Profile pictures and Follow Kingsway were already on main earlier the same day, so all ten stay on one date and one day group. Order changed: Super admins now sits above Web addresses, and Beta badge above Search the whole portal.

## Not in this pack

Real-phone check (Canon #29) and Core Web Vitals (Screen and motion #20) are parked to the signed-in pre-launch check.
