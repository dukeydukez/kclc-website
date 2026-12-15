# Design Canon review, "Online now", round 1

Reviewer: fresh Design Office standards reviewer (did not make the work). Evidence: docs/design-review/online (EVIDENCE.md, 31 PNGs read, contrast.json, widow-check.json).

## 1. BLOCK (Q1 to 5)
No BLOCK fails. Not "back to concept".
- #1 PASS: "Admins see who's here, and every staff member holds the switch."
- #2 PASS: Dwayne's two quoted lines (Dec 14, 2026) and the staff-trust insight chain.
- #3 PASS, close: a green dot is a category convention. What a competitor couldn't sign is the staff-held switch plus the plain help line, on KCLC tokens, type and avatars.
- #4 PASS: one message across three touchpoints.
- #5 PASS: matches the brief, admin-only, default on, owner can switch off.

## 2. Other fails
- #12 FAIL: help text says the dot shows "when you have the portal open". The pack says presence persists up to 10 minutes after the tab is hidden. The promise is slightly narrower than the behaviour.
- #22 FAIL: colour checked only on placeholder shapes and fixture initials, never on real photos. The dot against the navy face is 2.96:1, under the 3:1 guide; the white ring is the only rescue and is untested on a real photo.
- #29 FAIL: Playwright 375 px only. No real-phone check (maker lists it as a known gap).

## 3. Passes
6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 19, 20, 21, 23, 25, 26, 27, 30.
- #21 close: the one widow-check flag is pre-existing copy (fixture email hyphen break), not new.
- N/A: 24 (avatars are the content, only fixtures shown), 28 (no data).

## 4. Scores
Idea 4, Ownable 4, Copy 3, Surprise 4, Craft 3.

## 5. Verdict: REVISE

### Defects
1. Reword the help line, or change behaviour, so it is true: "Admins see a green dot while you have the portal open, and for up to 10 minutes after you leave it." (Q12)
2. Re-run the dot and ring check on a real photo avatar (light, dark, busy), at the Directory lg size on a real phone. (Q22, Q29)
3. Home row faces carry no visible names; with abstract fixture shapes an admin can't tell who is who without tapping. Confirm a name label or tooltip exists on touch, or show names at 768 and up.
4. The viewer (Keisha) appears in her own "Online now" row in the 8-online render. Exclude the viewer, or confirm the real loader does.
5. "+N" order is alphabetical, so hidden people are arbitrary. State the rule in the spec, or order by who joined.
6. Privacy switch sits below Save profile, off the first 375 screen. Consider moving it up or linking to it from the Directory "This is you" line.
7. No evidence of switch feedback (saved or failed state) or whether it saves instantly. Show it.
8. Fix the committed preview routes that return 500 (client wrapper around the provider) so the evidence matches the branch.
9. The EVIDENCE note says the Home row sits on one line, but contrast.json reports `rows: 2` for home-online-8-375. The screenshot shows one line, so it is likely a count artefact; confirm.
