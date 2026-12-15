# Online now: screen-motion standard, round 2

Reviewer: fresh standards reviewer (did not make the work). Opened: motion-frame-1/2/3, motion-reduced-after-click, focus shots at 375 and 1440 (home face, home "+N", directory toggle, account switch), 375 viewport shots (home-8, directory-filter, account-saved-on), switch-saved-on closeup, dot-test-avatars-4x, contrast.json, widow-check.json. Read ShowOnlineSwitch.tsx and globals.css for the easing claim.

## 1. BLOCK results
- #4 N/A: not social or Reels. Tab bar checked on the 375 viewport shots: nothing sits under it.
- #17 PASS: measured, not eyeballed. Lowest text is 6.67:1 (first names, 12 px); help and saved line 7.30:1; switch off track 4.05:1 (3:1 needed); dot vs ring 5.37:1; light initials edge 3.70:1 on page. Dot vs navy face is 2.96:1, accounted for by the 2 px white ring (ring vs navy 15.93:1). On the busy test avatar the dot vs image is 1.43:1, rescued by the ring at 3.77:1; visible in dot-test-avatars-4x. The dot is never the only cue (sr-only "Online").
- #18 N/A: no video, no captions.
- #19 PASS: no flashing, loops or autoplay. Class string is `transition-transform duration-200 ease-standard motion-reduce:transition-none`, and the unit test asserts both. motion-reduced-after-click shows the thumb already at rest.

Not blocked.

## 2. Other fails
- #20 PARTIAL, not failed by me: keyboard half is proven (tab order, visible 2 px navy ring at 375 and 1440 on face, "+N", directory checkbox and switch; Space toggles). Core Web Vitals not run. Judgment: deferring is acceptable here because this is a logged-in staff feature that adds no images, fonts or heavy script, and a run on a bare preview would say little. It is not acceptable to drop it: the ledger must carry it as a named release-checklist item, with the real-phone check, and the piece must stay labelled "not yet reviewed on device" until the client signs both off.

## 3. Passes
7 (frame-step shows a smooth ease out, 200 ms, one easing family, transform only; no overshoot, which is right for a utility switch), 15 (easing now off a token; colour and sizes trace to tokens), 16 (Kingsway shield, Georgia, navy/gold/burgundy; the green dot is generic convention), 19.

N/A with reasons: 1, 2, 3, 5, 6 (not social or video); 8 (no timed text; the saved line stays until the next action); 9, 10 (no film, no loop); 11, 12 (not deck or carousel); 13 (no CTA surface, each screen has one control); 14 (not a public hero).

## 4. Round 1 defects
1 Easing: FIXED (class and test verified). 2 Motion evidence: FIXED (three frames plus reduced-motion frame; the frames are unlabelled crops, so you take the ms values from the notes). 3 CWV and 500s: routes FIXED, CWV deferred and accounted for truthfully. 4 Names and "+N": FIXED. 5 Viewer in row: ACCOUNTED FOR (hook excludes the viewer, preview drops p-keisha). 6 Initials outline: FIXED (3.70:1). 7 Dot vs navy: ACCOUNTED FOR. 8 Fold, pending, error: FIXED (deep link, closeups). 9 Synthetic md/sm: STANDS, disclosed truthfully, low risk because markup is the lg markup. 10 Comment 5.37: FIXED. 11 Focus at 375: FIXED.

## 5. New defects
1. "+N" has no visible link cue at rest: the 375 home shot shows plain "+2" with no circle or underline. It is a real 44 x 44 link, but a sighted admin may read it as a label. Add an underline or a ring.
2. Motion frames are unlabelled crops with no timestamp or x-position on the image. Add the ms to each filename or caption in the ledger. Minor.
3. Frame 1 shows the track already grey while the thumb is still at the "on" end: the colour change is instant and only the thumb travels. Harmless, but state it as intended.
4. The Directory "Online now" label is heavier than the "Ministry" label above it at 375 (maker flagged it too). Judgment call, not blocking.

## 6. Scores
Idea 4, Ownable 4, Copy 4, Surprise 3 (utility feature, native feel only; no social first-second to earn more), Craft 4.

## 7. Verdict: SHIP (screen-motion lane)
Conditions: defect 1 fixed or consciously waived; CWV and real-phone check logged as open on the release checklist and the label "not yet reviewed on device" kept until done. No GATE or BLOCK failures.
