# What's New: visual evidence pack

Built December 14, 2026 on branch `feat/portal-whats-new`, for the Design Office review. No design judgements here, only what was captured and what the machine checks found.

## Environment proof

`next dev -p 3000` (port 3000 was free first). Status codes from `curl`:

| Route | Status |
|---|---|
| /portal/preview | 200 |
| /portal/preview?whatsnew=caught-up | 200 |
| /portal/preview/forum?q=parking | 200 |
| /portal/preview/search | 200 |

Screenshots: Chrome (`/Applications/Google Chrome.app`) driven by `playwright-core`, because puppeteer isn't installed in this repo. Reduced motion on, full page, 375, 768 and 1440 wide. The Next dev error badge is hidden in every shot.

Reproduce: `BASE=http://localhost:3000 node scripts/design-review-whats-new.cjs` (also rewrites `widow-check.json`).

## Preview routes used

| Route | Shows |
|---|---|
| `/portal/preview?whatsnew=items` | Card with three items, no overflow line (new switch) |
| `/portal/preview` | Card with three items and "and 4 more" |
| `/portal/preview?whatsnew=caught-up` | "You're all caught up." with the search box still showing (new switch) |
| `/portal/preview?unread=1` | Gold unread dots on Updates, Calendar, Forum, plus the More dot on mobile (new switch) |
| `/portal/preview/forum?q=the` | Forum list, search active, two matching threads (new `?q=`) |
| `/portal/preview/forum?q=xylophone` | Forum list, search active, no match |
| `/portal/preview/search` | Grouped Updates, Events, Forum, plus "See all forum results" (new route) |
| `/portal/preview/search?state=short` / `none` / `error` | Too-short, nothing-matches, error states |

All new switches are dev-only: the pages call `notFound()` under `NODE_ENV=production`, and the existing `preview.test.ts` covers the new search page.

## Screenshots (33, all in this folder)

Each name below exists as `<name>-375.png`, `-768.png`, `-1440.png`.

| Name | What it shows |
|---|---|
| `home-items` | Home, "New since your last visit" with items, Mark all as seen, search box |
| `home-overflow` | Same card with "and 4 more" |
| `home-caught-up` | Card empty state, search box still above it |
| `home-unread-dots` | Home with unread dots: sidebar at 1440 and 768 (tab bar), tab bar plus More dot at 375 |
| `nav-focus-dotted` | Viewport shot after Tab lands on the Updates link (dotted): sidebar at 1440, tab bar at 375 and 768 |
| `forum-search-results` | "Threads matching "the"" heading, Clear search, results |
| `forum-search-nomatch` | Same heading and Clear search, "No threads match" empty state |
| `search-results` | /portal/search grouped Updates, Events, Forum with "See all forum results" |
| `search-too-short` | "Type at least 2 characters." |
| `search-nothing-matches` | "Nothing matches" empty state |
| `search-error` | Error alert state (extra, not asked) |

Capture notes:
- Full-page shots of the fixed mobile tab bar show it once, mid-image, where the viewport ended. That is a screenshot artefact, not layout.
- At 1440 the sidebar is viewport height (900), so it stops partway down full-page shots.
- The forum search term is `the` rather than a more natural word because the fixture filter is a plain title match and the six fixture titles share few words.

## Stranded-word and overflow check

Adapted from `canadian-tire/2027-renewal/proposal/tools/check-widows.cjs`: single-word lines in any multi-line text block, text past its box, hyphen breaks. Added a page-level horizontal-scroll test and a past-the-viewport test; skips sr-only text. Run on 10 screens x 3 widths = 30 runs, plus the dotted-focus variants share the home-unread-dots run. The detector was sanity-checked on a synthetic page (it flags a widowed heading and an overflowing word).

**Result: zero flags.** Raw output: `widow-check.json`.

## Gaps

- The check measures line breaks at capture time in Chrome only. Safari and Firefox wrap differently.
- Focus shot at 768 uses the tab bar (below lg), not the sidebar.
- No dark mode, no print, no screen-reader pass.
- Fixture data is invented: real titles longer than these could still strand a word.
- Preview routes render without Supabase, so dev logs `PortalEnvError` for the shell checks. The unread dots and card content come from fixtures, not live data.

## Round 2

Fixes from Design Office round 1: unread dot uses gold-deep on white surfaces (gold stays on navy, sidebar ring now matches the active row), placeholder colour set to subtext, Home card order (items, linked "N more: 2 in Updates, 2 in Forum", Mark all as seen at the foot, search last), /portal/search header (eyebrow, h1, box), "See all forum results" restyled to the "All …" link pattern.

**Re-shoot:** all 33 shots re-captured at 375/768/1440 against `next dev`. Stranded-word and overflow check: **0 flags** (raw output in `widow-check.json`). The dotted tab-bar shots show the darker dot on white.

**Lighthouse, mobile, production build (`next build` then `next start`):** the preview routes redirect to sign-in in production (proxy 307 to `/portal/sign-in?error=1`, and the pages call `notFound()` in production), so `/portal/preview` and `/portal/preview/search` can't be measured. The numbers below are for `/portal/sign-in`, the only portal page reachable without a session. They cover the shared shell, fonts and CSS, not the What's New card or search results.

| Page | Performance | LCP | TBT (INP proxy, no interaction in a lab run) | CLS |
|---|---|---|---|---|
| /portal/sign-in (Lighthouse 13.8.0, default mobile throttling, 1 run) | 100 | 1.2 s | 10 ms | 0 |

Still open: vitals on a signed-in /portal and /portal/search need a real session; the real-device daylight check on the dot (#29) stays with Dwayne.
