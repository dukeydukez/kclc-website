# Design Office review: What's New, screen and motion standard (round 1)

Reviewer: fresh standards reviewer (screen-motion.md), read-only. Evidence: renders in docs/design-review/whats-new/ (375, 768, 1440), source in src/components/portal/ and src/app/globals.css. Contrast ratios computed from the globals.css tokens (WCAG relative luminance).

## Verdict: REVISE

Blocked: do not ship until #17 is fixed.

## BLOCK fails
- #17 FAIL: the unread dot is gold (#E8B820) on the white mobile tab bar and on the white More sheet: 1.86:1 against a 3:1 minimum for a meaningful graphic. The dot's 2px ring is white (`ring-white`), the same as the bar, so nothing lifts it. For a sighted user the dot is the only "new" cue (the sr-only ", new items" helps screen readers only). Screens: phone and tablet tab bar (Updates, Calendar, Files, More dots, home-unread-dots-375/768, nav-focus-dotted-375/768), and the More sheet rows. Element: `UnreadDot` with `ring-white` in PortalShell.tsx, used by `NavGlyph` and `MoreTab`.

## Other fails
- #20 FAIL (evidence missing, not a defect found): no LCP, INP or CLS run on a mid-range phone is in EVIDENCE.md. Dev-server numbers don't count. Keyboard route passes by source and render (see below), so only the vitals run is missing.

## Passes, with measured evidence
- #4: N/A (not social).
- #15 PASS: every colour and size traces to tokens (navy, gold, burgundy, offwhite, subtext, line, `text-tab`, `text-nav`, `--ease-standard`). No eyeballed hex in the four screens' components.
- #14 PASS: Home's first card states "New since your last visit", with search and "Mark all as seen" as the visible actions; /portal/search puts the search box above the h1.
- #19 PASS: nothing flashes. Source: globals.css `@media (prefers-reduced-motion: reduce)` sets animation and transition to 0.01ms and scroll to auto. TabMark has `motion-reduce:transition-none`. The dot is static. Only transform and opacity animate. Caveat: all 33 shots were captured with reduced motion on, so the default-motion state wasn't rendered, but the CSS is the same.
- Other text contrast (all PASS, >= 4.5:1): subtext on white 7.3; subtext on offwhite 6.67 (inactive tab labels sit on white, 7.3); burgundy eyebrows on white 10.63; navy on white 17.65; white/70 sidebar labels on navy 9.05, and on the active row's white/10 fill 6.88; gold wordmark and gold dot on navy 9.5. Input border `line` on white 4.05 (3:1 needed for a control, passes). Placeholder "Search the portal" uses the browser default (about 4.6:1 on white in Chrome), which passes but with no margin; not set in tokens.
- Tap targets (all >= 44px by source): Search button and input `min-h-11` (44px); "Mark all as seen" quiet button `min-h-11 min-w-11`; item, "See all forum results" and "Clear search" links `min-h-11`; sidebar links `min-h-11`; tab bar `min-h-14` (56px) full width; More sheet rows `min-h-12`; forum Search `min-h-11`.
- Focus visibility: `focus-visible:outline-2` on every control. Tab bar uses navy, offset -4px, shown on the dotted Updates tab in nav-focus-dotted-375. Sidebar uses gold on navy (9.5). Inputs and links use a navy outline, offset 2px. The dot doesn't hide the outline.
- Mobile safe zones: `<main>` has `pb-[calc(6rem+env(safe-area-inset-bottom))]`, and the fixed bar is 56px + 1px border + inset. `scroll-padding-bottom` plus `useFocusClearsTabBar` keep a focused control 16px above the bar. The bar overlapping mid-image in the full-page shots is a capture artefact (noted in EVIDENCE.md); the last card and "See all forum results" at the end of search-results-375 sit well clear of the bar.
- Keyboard: skip link, native form GET, Escape closes the More sheet and returns focus.
- #7: only the tab mark and sidebar mark use a transition, 200ms on `--ease-standard`, one family. Nothing needs anticipation here.
- #8: no timed text.

## N/A
1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 18: video, social, deck and carousel items, or one ask per landing page (these are signed-in tool screens). #16: utility screens; ownership comes from tokens and Georgia, judged under canon.

## Defect list to fix
1. PortalShell.tsx, `UnreadDot` on white surfaces (phone and tablet tab bar, More button, More sheet rows): lift the dot to 3:1 against white. Cheapest fix: on `ring-white`, fill with `bg-gold-deep` (#9A7A0E, 4.07:1 on white) or add a 1px navy edge around the gold dot (`outline outline-1 outline-navy`), and keep gold on navy in the sidebar. Re-render home-unread-dots and nav-focus-dotted at 375 and 768.
2. Run a mobile Core Web Vitals check (LCP 2.5 s, INP 200 ms, CLS 0.1) on a production build of /portal and /portal/search, and add the numbers to EVIDENCE.md.
3. Optional, not blocking: set the search placeholder colour to `subtext` in the shared INPUT so it doesn't depend on the browser default; give the sidebar dot ring a colour that matches the active row's white/10 fill (the ring is plain navy, a faint halo on the active row).

## Scores
Idea 4 (carried, 9 and 13 N/A), Ownable 4, Copy 4, Surprise 3 (6 N/A, utility), Craft 3 (held down by #17 and #20).
