# Online now: screen-motion standard, round 1

Reviewer: fresh standards reviewer. Evidence: all PNGs in docs/design-review/online (incl. 375 viewport-with-tabbar and focus-* shots), contrast.json, widow-check.json, plus ShowOnlineSwitch.tsx, OnlineNow.tsx and globals.css read for the motion claims.

## BLOCK questions
- #4 N/A: not social/Reels. Tab bar checked on the three 375 viewport shots: nothing sits under it.
- #17 PASS: every text pair measured (lowest 4.05:1 off-track UI, 5.37:1 dot on ring, 7.30:1 help text). Caveats in defects 6 and 7.
- #18 N/A: no video, no captions.
- #19 PASS: no flashing, no looping or autoplay. Switch thumb has motion-reduce:transition-none. Caveat in defect 2.

Not blocked.

## Other results
- FAIL #7: thumb uses transition-transform duration-200 with Tailwind's default ease, not the portal's --ease-standard (cubic-bezier(.25,.1,.25,1)) used elsewhere. No motion frames in the pack; captures ran with reduced motion on.
- FAIL #15: colour, type and sizes trace to tokens (--color-online), but the easing is off-token.
- FAIL #20: no Core Web Vitals run (parked). Tab-through done at 1440 only; committed preview routes return 500.
- PASS #16: Kingsway shield, Georgia, navy/gold/burgundy placeholders would not fit another brand. The green dot itself is generic convention.
- N/A with reason: #1, 2, 3, 5, 6 (not social/video); #8 (no timed text); #9, 10 (no film, no loop); #11, 12 (not deck/carousel); #13 (no CTA surface); #14 (not a public site hero).

## Scores
Idea 4, Ownable 4, Copy 4, Surprise 3, Craft 3.

## Verdict: REVISE

## Defects
1. Switch easing is off-token (default ease, not ease-standard). Fix the class and re-capture.
2. No motion evidence. Provide a frame-step or short capture with reduced motion off, and one with it on showing no travel.
3. No Core Web Vitals run; committed preview routes 500 (server component using a client Provider), so evidence came from a patched scratch copy.
4. Home row faces carry no visible name. A sighted admin can't tell who is online without tapping each face, and "+N" is plain text with no route to the hidden people. Add names (at least on tap/hover-free fallback) or make "+N" a link to the Directory.
5. Home row includes the viewer (Keisha) in the 8-online render. Confirm the loader excludes them.
6. Avatar outline on the light "CD" initials face against the #f5f5f0 page is unmeasured (3:1 non-text). Measure it.
7. Dot vs navy initials face is 2.96:1, under 3:1; passes only because of the 2 px white ring. Acceptable, but state it in the ledger.
8. Switch sits below the fold at 375. Pending (opacity-60 disabled) and error states are not rendered in the pack.
9. md and sm dotted avatars are synthetic; only lg is real.
10. globals.css comment says the dot is 5.5:1; measured 5.37:1. Correct the comment.
11. Focus rings were checked at 1440 only; add a 375 focus shot.
