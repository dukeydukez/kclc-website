# Screen and Motion review, round 3: sensitive folders (screens and four alert emails)

Reviewer: same standards reviewer. Re-checked against fix round 2 (commits bc1c9a9, 71a296b). Read: evidence.md (fix round 2 section and machine checks), machine-checks.json, emails/email-dark-checks.json. Opened: access-record (390 and 1440), unlock-paused-390, and the dark renders of emails 1 and 4. Nothing edited.

## Result (house format)

**BLOCK fails:** none. #4 N/A, #17 PASS, #18 N/A, #19 PASS.

**Other fails:** none.

**Pass:** 13, 14, 15, 16, 17, 19, 20. **N/A:** 1 to 12 and 18 (same reasons as rounds 1 and 2).

**Scores:** Idea 4, Ownable 4, Copy 4, Surprise 4, Craft 4.

**Verdict: SHIP** for the Screen and Motion standard. Canon and Murray verdicts stand on their own.

---

## Appendix: re-checks with measured values

| Item | Verdict | Measured value, file |
|---|---|---|
| "follow-up" break (my round 2 failure) | PASS | `access-record-390.png`: both Pastor Marcus Reid rows now read "Folder: Intercession prayer requests and / pastoral follow-up". The hyphenated word is whole and the last line holds two words. `access-record-1440.png`: same wrap, "Intercession prayer requests and / pastoral follow-up". The File cell keeps "follow-up" whole in "Altar call follow-up list" (1440). evidence.md reports a new hyphen-break check over 118 hyphenated words across 34 screens with 0 breaks; it caught this one on its first run. |
| Stranded words, whole pack | PASS | `machine-checks.json`: 34 captures, 0 stranded, 0 overflow, min tap 44 px, min text contrast 6.67:1. I confirmed by eye on the access record, unlock and paused renders; no stranded last word found. |
| Dark email contrast (my round 2 number) | PASS, and the setup changed | The emails now declare `color-scheme: light dark` and carry a `prefers-color-scheme: dark` rule; the renders use real colour-scheme emulation with no inversion filter, so my round 2 figure (tagline 6.26:1 on a lilac band, from the inversion approximation) no longer applies. `emails/email-dark-checks.json`: 6 dark renders, 0 contrast fails, 0 overflow, 0 stranded, min 9.5. My samples from the PNGs: body rgb 241,241,234 on card rgb 27,29,64 = 14.28:1 (`email-1-person-added-dark-390.png`); gold rgb 232,184,32 on band rgb 19,21,55 = 9.5:1 (the pack minimum). The navy band and gold "STAFF PORTAL" lockup now survive dark mode (`email-1-person-added-dark-390.png`, `email-4-admin-unledgered-dark-390.png`). Limit stated in evidence.md: apps that force their own dark algorithm can still recolour; not testable here. |
| New failures from fix round 2 | None found | Paused field is now grey-filled with a grey border and matches the disabled button (`unlock-paused-390.png`: "Too many tries. Try again after 8:42 p.m.", field and button both read as inactive; button white on rgb 113,114,134 = 4.72:1 from round 2, unchanged). Record-page emails can break anywhere at 390 only; the 390 render shows each address whole on one line and the 1440 render breaks after "@", so no mid-word break appears in either. No wording changed per evidence.md; `access-record-390.png` and `-1440.png` otherwise match round 2. |
| #14, #20, #17, #19 | PASS, unchanged | #14: locked-again card intact. #20: production vitals and 34-screen tab order from round 2 stand (max LCP 108 ms, CLS 0, INP 48 ms, 0 stops without a ring). Caveat from round 2 still applies: lab numbers on a patched preview copy, fixture data, no network throttle. #17: lowest text ratio 6.67:1. #19: reduced-motion run stands. |

## Notes (not failures)

- Field check after launch: real Supabase fetches are not in the Web Vitals numbers.
- Paused clock time is "now + 15 minutes", the longest a pause can last (documented on `pauseEnds`); it can read later than the true end. Copy question, not a screen question.
- New paused and record-notice wording is marked NEW, not approved in strings.md. Approval sits outside this standard.
