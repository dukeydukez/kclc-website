# Screen and motion review, round 2: "What’s new in the portal"

Reviewer: fresh standards reviewer (not the maker). Checklist: screen-motion.md. Evidence read: portal-changes.md, EVIDENCE.md, contrast.json, widow-check.json, ChangesScreen.tsx, ui.tsx (buttonClass), PortalShell.tsx, globals.css, renders (375 slice 1, More-sheet focus shot).

## BLOCK questions
- #4 [BLOCK] N/A: in-app screen, no Meta/TikTok placement.
- #17 [BLOCK] PASS: measured on the live cascade. Body 7.30, title 17.65, h1 16.13, eyebrow 9.72, date heading 16.13, Try it 17.65, primary button label 17.65, ask line 6.67, Home eyebrow 10.63, nav label inactive 8.99, current 17.65, tab bar label 7.30, gold dot on navy 9.50, gold-deep dot on white 4.07 (graphic, needs 3:1). Smallest margin is the dot, still passes.
- #18 [BLOCK] N/A: no video.
- #19 [BLOCK] PASS: no flashing content. globals.css has a prefers-reduced-motion block (transition/animation 0.01ms, scroll auto); remaining motion is 200ms transform/opacity with motion-reduce:transition-none; renders captured with reduced motion on.
No BLOCK failures.

## Other questions
- #7 PASS: only motion is nav indicators, 200ms, one easing token (ease-standard).
- #13 PASS: one ask, "Ask for a feature"; Try it links are entry content.
- #14 PASS: 375 render shows eyebrow "Portal updates", title, theme line and the one button in the first screen.
- #15 PASS: navy, gold, gold-deep, burgundy, offwhite, subtext; Georgia display; tracking-eyebrow token. No stray hex seen.
- #16 PASS (close): theme line, burgundy/navy and Kingsway shield tie it to KCLC. Entry cards are a generic changelog pattern, acceptable for a tool screen.
- #20 PARTIAL: keyboard half PASS, CWV half not run (pre-launch item owned by the client, per brief). Keyboard: real Tab/Enter pass recorded, every stop has a 2 px ring (navy on page, gold on navy sidebar), 8 Try it links in order, More button and More-sheet link reached; focus shots seen (More-sheet ring visible). Tap targets: Try it 44x44 (min-h-11 min-w-11), button min-h-11, nav min-h-11/12, tab bar min-h-14. Not scored as a fail because of the owner note, but not claimed as passed.
- Stranded words: widow-check.json flags [], empty-state "live." gone (copy now "New portal features will be listed here.").
- N/A: 1, 2, 3, 5, 6, 8, 9, 10, 11, 12.

## Round 1 defects
1. #20 no tab-through: FIXED (recorded, 4 focus renders). CWV: deferred to pre-launch, owned by client.
2. Empty-state stranded "live.": FIXED (zero flags, 9 runs).
3. contrast.json mislabels / unmeasured items: PARTLY FIXED. EVIDENCE.md now names element and screen for each row and adds button label, nav labels and Home eyebrow. But contrast.json itself still carries the stale generic labels: on the Home and More-sheet runs "first list-item paragraph (entry body...)" and "tab bar label (Home)" (burgundy, 10.63 on Home, 7.30 on changes) remain ambiguous, and many "element not found" rows sit in it. EVIDENCE.md table is the readable record.
4. sr-only "Try it : Title" spacing: FIXED (aria-label "Try it: <title>", sr-only span gone; label starts with the visible text).
5. Tab bar cutting a card in 375 shot: FIXED (hidden-bars full page, stitched slices; slice 1 shows tab bar in its real place, cards whole).

## Remaining defects
1. Minor, evidence only: contrast.json labels still generic and full of "element not found" rows; rely on the EVIDENCE.md table, or prune per-screen rows.
2. Open, not a fail: signed-in Core Web Vitals (LCP/INP/CLS) on a mid-range phone, plus real-phone check. Client-owned, pre-launch.
3. Minor: tab bar labels are 11 px (shell, not this change); passes contrast at 7.30.

## Scores
Idea 4, Ownable 4, Copy 4, Surprise 4, Craft 4 (CWV unrun, noted, not penalized per brief).

## Verdict
SHIP, conditional on the client-owned pre-launch CWV run and phone check being completed before public release.
