# Design Canon review, "Online now", round 2

Reviewer: fresh Design Office standards reviewer (did not make the work). Evidence read: EVIDENCE.md, contrast.json, widow-check.json, spec lines 10 to 32, and all 75 PNGs in docs/design-review/online (every file opened, including the 4 motion frames, 12 switch close-ups, 9 focus crops, dot and test-avatar close-ups).

## 1. BLOCK (Q1 to 5)
No BLOCK fails. Not "back to concept".
- #1 PASS: "Let every staff member choose whether admins can see they're here." No layout in it.
- #2 PASS: Dwayne's two quoted lines, Dec 14, 2026, plus the staff-trust insight chain.
- #3 PASS, close: a green dot is a category convention. Ownable part is the staff-held switch, the plain help line, KCLC tokens and the "Kingsway" shell.
- #4 PASS: one message across three touchpoints.
- #5 PASS: matches the brief (admin-only, on by default, owner can switch off).

## 2. Other fails
- #22 FAIL: dot and ring still not seen on a real photo. Substitute is three generated shapes (light, dark, busy) at lg only; md and sm are synthetic; the Directory "photos" are illustrated placeholders. Honest accounting, and the consent reason is sound, but the canon wants the real image. The numbers: dot vs busy image 1.43:1, ring vs busy 3.77:1; dot vs navy 2.96:1 rescued by the ring (15.93:1). Dwayne's own consented portrait closes this.
- #29 FAIL: Playwright 375, 768, 1440 only. No phone, projector or paper evidence.

## 3. Passes
6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 23, 24, 25, 26, 27, 28 (N/A where noted), 30.
- #12 now passes. Help line states the 10-minute grace, matching spec line 27. "Saved. You're hidden from admins." traces to spec line 11. Not shown in pictures: an already-open tab untracking at the moment of opt-out (unit tests only, per the pack).
- #21 close: all 4 widow flags are the pre-existing fixture email hyphen break; zero on new copy.
- #9 close: "+N" at rest is plain bold text with no underline or arrow. Focus ring shows it is a 44 px link, but nothing says so until focus.
- #14 close: filtered-empty page says "Showing 0 people." and "Nobody else is online right now." Redundant.
- N/A: 26 (no mark), 27 (one-off), 28 (no data). 24 passes: avatars are the content, not decoration.

## 4. Round 1 defects, status
1. Help line truthful: FIXED (read in switch-on, saved and error close-ups).
2. Real-photo dot check and real phone: NOT FIXED. Substitutes accounted for truthfully; real photo and phone remain open (Q22, Q29).
3. Names on Home faces: FIXED (12 px first names, 6.67:1). New truncation issue, see N1.
4. Viewer in own row: ACCEPTED. The live hook excludes the viewer per the pack; the 8-online render adds a ninth fixture, and the Keisha-free row confirms it.
5. "+N" order: FIXED in the spec (name order; "+N" opens the full filtered list).
6. Switch below first 375 screen: PARTLY. Deep link `/portal/account#online` from What's new fixes that entry. The Account first screen at 375 is unchanged and the Directory "This is you" line still doesn't link to it. Acceptable for a settings page, not a defect on its own.
7. Switch feedback: FIXED. Saved on, saved off, error, pending all rendered.
8. Preview routes 500: FIXED (cceb78e, curl 200s listed).
9. `rows: 2` count: FIXED. contrast.json now reports rows 1 for both home runs, matching the screenshots.

## 5. New defects
N1 (Q14/Q18, Craft). Home first names truncate to "Oluwa..." at 768 and 1440 where there is plenty of room, because each item is fixed at 44 px wide (`home-online-longname-768`, `-1440`). Widen the label to roughly 64 px or let it wrap on desktop, and keep truncation only at 375.
N2 (Q9, Craft). Give "+N" a visible link cue (underline or "See all 8 online") so the next step reads without hovering or tabbing.
N3 (Q14, Craft). Drop "Showing 0 people." when the empty state is showing.
N4 (Evidence hygiene). The 768 full-page captures show the fixed tab bar floating mid-page over content (account, directory, home). The pack says full pages hide fixed bars; at 768 they don't. Re-capture so the evidence matches the claim.
N5 (Craft, polish). Motion frame 1 shows the track already grey while the thumb is still at the on position, so colour snaps and thumb slides. Animate track colour on the same 200 ms or accept it knowingly.

## 6. Deferral of real-phone and Core Web Vitals
- Core Web Vitals: acceptable. They are not among the 30 questions. Run them on the release checklist.
- Real-phone check (Q29): not acceptable as a post-SHIP item. The canon asks for evidence of a phone check before ship, and the design gate stamps before files move. It is a 10-minute job: open the preview or a branch deploy on one iPhone and one Android, capture Home, Directory and Account at lg dot size, and attach the screenshots. Dwayne can do it himself; it doesn't need a new design round.
- Real-photo dot check (Q22): same. One consented photo (Dwayne's own) on light, dark and busy backgrounds closes it.

## 7. Scores
Idea 4, Ownable 4, Copy 4, Surprise 4, Craft 3.

## 8. Verdict: REVISE
Craft sits at 3 on two missing pieces of evidence (Q22, Q29) and four small craft fixes (N1 to N3, N5; N4 is evidence only). No concept or copy rework. Closing path: fix N1 to N3, re-capture N4, add the phone and real-photo dot evidence, then a short round 3 confined to Q22, Q29 and N1 to N3. Expect SHIP.
