# Design Office review: What's New, screen and motion standard (round 2)

Reviewer: fresh standards reviewer (screen-motion.md), read-only. Checked: PortalShell.tsx and globals.css at 0ceec49 and 9645550, re-shot renders (home-unread-dots 375 and 1440 opened), EVIDENCE.md Round 2. Ratios computed from the tokens (WCAG relative luminance).

## Verdict: PASS (one condition, below)

No BLOCK fails.

## Round 1 items
- #17 BLOCK, dot on white: FIXED. `UnreadDot` now fills `bg-gold-deep` (#9A7A0E) when the ring is white, gold on navy. Measured 4.07:1 on white against a 3:1 minimum for a meaningful graphic. The render shows the darker dot on the white tab bar and More tab. The sr-only ", new items" stays.
- Active-row ring (optional item): FIXED. `RING_NAVY_ACTIVE` is `color-mix(navy 90%, white)`, the same mix as the row's `bg-white/10` over navy (#131537), so no halo. Gold on that surface stays above 8:1; the 1440 render shows a clean dot on the Updates, Calendar and Forum icons.
- Search placeholder (optional item): FIXED. `placeholder:text-subtext` on SearchBox and ForumScreen. Subtext #555566 is 7.3:1 on white.
- #20 Web Vitals: PARTLY FIXED, open item below.

## #20 judgement
Lighthouse mobile on a production build of /portal/sign-in: Performance 100, LCP 1.2 s, TBT 10 ms, CLS 0. That is adequate evidence for the shared shell, fonts and CSS. It is not evidence for the What's New card or search results, which no signed-out run can reach, and the preview routes correctly 404 in production. TBT is also only an INP proxy. Keyboard half of #20 passes (round 1). The risk is low (server-rendered lists, no images in the card), so this does not hold the ship. It stays open: after deploy, run Lighthouse mobile or a Chrome DevTools trace on a signed-in /portal and /portal/search, and add the numbers to EVIDENCE.md before the Dec 31 public launch. Beta launch Dec 14 may proceed.

## Passes (unchanged from round 1)
15, 14, 19, 7, 8, other text contrast >= 4.5:1, tap targets >= 44px, focus visibility, safe zones. New in round 2: the "4 more: 2 in Updates, 2 in Forum" line and the "All ..." links sit in the same type scale; widow check shows 0 flags. No new defects from the fixes. N/A: 1-6, 9-13, 16, 18.

## Scores
Idea 4, Ownable 4, Copy 4, Surprise 3 (utility screens, 6 N/A), Craft 4 (held at 4, not 5, until the signed-in vitals run).

## Standing items for Dwayne
- Daylight check of the dot on a real phone (#29).
- Signed-in vitals run after deploy.
