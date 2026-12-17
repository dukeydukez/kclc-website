# Screen and Motion review, round 1: sensitive folders (screens and four alert emails)

Reviewer: fresh Design Office standards reviewer, screen-motion.md. Every PNG at 390 and 1440 was opened (screens, focus shots, all ten email renders). All md and json read. Folder: `docs/design-office/sensitive-folders/`.

## Result (house format)

**BLOCK fails:** none. #4 N/A, #17 PASS, #18 N/A, #19 PASS. Not blocked.

**Other fails**
- #14 FAIL: `locked-again-390.png` and `locked-again-1440.png` say "Enter your code to keep going" but show no field or button. Only "All folders" is actionable.
- #20 FAIL: no Core Web Vitals run exists (captures are `next dev` on localhost:3300). Keyboard order is evidenced for the unlock screen only (`focus-and-motion.json`), not for the unlocked folder, admin switch, setup page or access record. The admin switch shows an empty accessible name in `machine-checks.json` (`button, label '', 48x44` in admin-folders-sensitive-switch-on-390.png).

**Extra finding (Craft, canon, not a numbered question):** a stranded last word the machine check missed. `setup-with-wait-line-1440.png` and `setup-without-wait-line-1440.png`: the intro ends "password ever gets / out." machine-checks.json reports 0 stranded for both.

**Pass:** 13, 15, 16, 17, 19.
Close: #17 lowest text ratio 6.67 (files library), lowest non-text 4.05 (off-switch track and input border, sampled from the PNGs); #13 holds for the unlock card, setup page and emails only.

**N/A:** 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 18.

**Scores:** Idea 4, Ownable 4, Copy 3, Surprise 3, Craft 3.

**Verdict: REVISE.** Fixes: (1) show the unlock card or a code field under the locked-again banner, or prove it re-renders; (2) bind "gets out." on the setup intro and recheck the stranded script's scope; (3) run a production Core Web Vitals pass and tab through every screen; (4) give the admin switch an accessible name.

---

## Appendix: every question, with measured value and file

### GATE and BLOCK

| # | Verdict | Measured value, file |
|---|---|---|
| 4 [BLOCK] | N/A | Social and Reels safe zones. No 9:16 piece, no Meta or TikTok surface. Screens at 390 and 1440, emails at 560 px. |
| 17 [BLOCK] | PASS | `machine-checks.json`, 34 captures: 0 contrast fails, lowest text 6.67:1 (rgb 85,85,102 on 245,245,240, 16 px, `files-library-locked-card-390.png`); unlock card 7.3 to 17.65; error text 10.63. Emails `emails/email-checks.json`: 0 fails, min 9.5 across 10 renders. My pixel samples: disabled Unlock button white on rgb 113,114,134 = 4.72 (`unlock-paused-390.png`); input border rgb 124,125,143 on white = 4.05; off-switch track same colour = 4.05 (3:1 needed for controls); header clock 6.82. Caveat: script scope is the main region, so shell header, sidebar and bottom nav are not in the script, only my header sample. |
| 18 [BLOCK] | N/A | Captions are for video. No video in this piece. |
| 19 [BLOCK] | PASS | `focus-and-motion.json`: reduce and no-preference at 390 and 1440, runningAnimations 0, animated [], text unchanged after 2500 ms (textChanged false). Under reduce, transitions collapse to 1e-05s. Only motion is a 0.2 s button colour transition. No flashing element exists. |

### Numbered questions

| # | Verdict | Evidence |
|---|---|---|
| 1 | N/A | Sound-off first second: social, Reels, film openers only. |
| 2 | N/A | Frame 0 and cover: video only. |
| 3 | N/A | Paid social ads only. |
| 5 | N/A | Social crops (4:5, 3:4, Reel cover) only. |
| 6 | N/A | Platform-native social format only. |
| 7 | N/A | No authored motion; one 0.2 s colour transition on buttons, a single easing, nothing to frame-step. |
| 8 | N/A | No timed text on screen. Note, not a fail: the 15-minute lock shows a clock time only and gives no warning before it locks (`unlocked-banner-*.png`). Security makes the timeout essential, but a heads-up would help. |
| 9 | N/A | Brand film titles only. |
| 10 | N/A | No loop. |
| 11 | N/A | Decks and carousels only. |
| 12 | N/A | Decks and data graphics only. The access record is a table, not a chart. |
| 13 | PASS | One next step each: unlock card "Unlock folder" (`unlock-locked-390.png`), no-factor card "Set up two-step sign-in" (`unlock-no-factor-390.png`), setup page "Turn on two-step sign-in". Emails: one action each ("tell a super admin right away", "Ask Odette Fraser whether they added it"). Not applied to the admin folder and record tables. |
| 14 | FAIL | Unlock card passes the five-second test (ministry and folder named, one field, one button). The locked-again state does not: `locked-again-390.png`, `locked-again-1440.png`. Dead end as captured. Unproven whether the form returns after the timer; the evidence says only that "the expired state shows it after load". |
| 15 | PASS | Colours trace to one set: navy rgb 19,21,55 (#131537), gold rgb 232,184,32 (#E8B820), burgundy rgb 107,38,64, grey rgb 85,85,102; brief cites `templates.ts:14-16`. One navy, one gold, one burgundy across screens and emails. Tap targets min 44 px across all 34 captures; folder-card and field spacing consistent. The pack lists no token names for the new components, so tokens are inferred from sampled values, not read from code. |
| 16 | PASS | Crest, "Kingsway" serif wordmark, "Manifest Growth, Provision, Impact" tagline, navy and gold frame, and the plain "records your name" line fit only this church portal. Emails carry the wordmark and gold rule but no crest. |
| 20 | FAIL | No LCP, INP or CLS run. Dev server only. Tab order shown for unlock screens (5 stops at 390, 18 at 1440, 2 px solid outline on every stop). Not shown for unlocked folder, admin Folders, setup, access record. Admin switch accessible name not evidenced (empty label in the tap list). |

### Other checks

| Check | Value | File |
|---|---|---|
| Overflow | 0 of 34 screens, 0 of 10 emails (scrollWidth = clientWidth) | machine-checks.json, emails/email-checks.json |
| Tap targets | 0 under 44 px; minimum 44 in every capture | machine-checks.json |
| Stranded words (script) | 0 reported | machine-checks.json |
| Stranded words (my read of PNGs) | 1: "out." on setup intro at 1440 | setup-with-wait-line-1440.png, setup-without-wait-line-1440.png |
| Focus visibility | 2 px solid ring, gold on the shell, navy on cards; button ring visible with a white gap | focus-code-input-*.png, focus-unlock-button-*.png |
| Reading order, code entry | back link, field, button; field before submit | focus-and-motion.json |

### Weighed notes (not gates)

- Names split across lines: "Altar / Call" in the unlock body at 1440 (all unlock states), "Odette / Fraser" in emails 3, 4 and the extra at 390 and 1440. A no-break space between first and last names would fix it.
- `access-record-1440.png`: a long email breaks mid-word ("kcl / cministries.org"). It reads, but it is a rough line for an admin scanning names.
- Emails at 390: the paragraph-end binding leaves "If this wasn't you, tell a super admin" on a short line above "right away." (email 1 and 2). Acceptable, slightly gappy.
- The privacy line "we record your name and the time" is 12 px in grey on the unlock card. Contrast passes (7.3:1) but it is the trust sentence for a non-technical audience; consider 14 px.
- The admin switch conveys state by track fill and thumb position only (`admin-folders-sensitive-switch-*.png`). The role is `switch` per strings.md, so assistive tech is covered. A visible On or Off word would help sighted users, and a failure line exists only per strings.md, not captured.
- Emails: single column 560 px, fluid at 390, light colour-scheme forced, plain-text parts present, no images, no links or buttons, subjects under 50 characters. No issues found.
- Evidence honesty: `evidence.md` says "Machine-check failures left: none". That is true of the script, but the script missed the setup-page stranded word.
