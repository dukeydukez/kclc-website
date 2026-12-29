# Design Office review: screen and motion standards, round 4 (spot-check of B and D)

Piece: KCLC staff portal follow-up wave, HEAD f41d853 (pack commit af5c80d). Standard: `screen-motion.md`, website discipline, questions 17 and 20 plus tap targets. Read-only spot-check. I opened the seven renders and sampled their pixels in Python. I read `ScrollToTop.tsx` for the one capture I couldn't use.

## Verdict

**SHIP stands. B closed. D closed, with one capture gap that doesn't change the result.** Nothing regressed. No BLOCK fails; #17 holds for the rings and #19 is untouched.

## B: scroll cue at the top of the 600px sidebar. Closed.

In `social-short-1440x600-top.png` the sidebar ends at the Admin item (about y 475). The fade zone (y 491 to 513) is plain navy (19,21,55), as in round 3. The new fold rule is there at the base of it. Row 514 reads (78,79,105) and row 515 reads (43,44,75), across the full sidebar width. Both sit on navy (19,21,55). Row 514 is 2.2:1 against the navy, and row 515 is 1.3:1. The cue now shows with no content behind it, which was the failure I raised.

The mid-scroll frame, `sidebar-fade-mid-1440x600.png`, still works. Follow Kingsway's label shows above the divider, and the pixels fade out at y 195 to 213 into the rule. No regression.

Two honest notes, neither a gate:
- The rule is subtle. At 2.2:1 it's under the 3:1 I'd want if the cue carried essential information. It doesn't: Follow Kingsway is secondary, and keyboard focus scrolls the box (`scroll-pb-10`, round 3). At rest it reads as a slightly brighter divider above My account. If the real-phone check shows people missing the row, lift it from `white/25` to `white/40`. That's a one-token change.
- The end state, where the rule drops back to the account line at `white/10`, is described in the pack but I didn't see it rendered. I'm taking it from the code path I reviewed in round 3.

## D: public header focus. Closed.

| Control | Render | Measured | Result |
|---|---|---|---|
| Logo link, 390 | `events-focus-logo-390-fold.png` | 2px gold ring (232,184,32), outer 64px. Behind it, the hero photo's navy: 8.4 to 8.8:1 at all four sides | Pass |
| Logo link, 1440 | `events-focus-logo-1440-fold.png` | Same 2px gold ring, outer 72px. Behind it: 8.9 to 9.1:1 at all four sides | Pass |
| Open menu, 390 | `events-focus-menu-390-fold.png` | 2px gold ring, outer 52px square. Left, right and top: 8.5 to 8.9:1. Bottom edge, where the photo is lightest: 3.8:1 | Pass. The worst point is 3.77:1, still over 3:1 |
| Scroll to top, 390 | `events-focus-scrolltop-390-fold.png` | Navy ring inside a 2px gold outer edge. Gold edge on the navy footer: 9.5:1. The navy ring also reads against the gold button and a white page | Pass |
| Scroll to top, 1440 | `events-focus-scrolltop-1440-fold.png` | **Capture is blank navy, no button in frame** (140x140, 439 bytes) | Gap, see below |

I measured these against what's actually behind the rings: the sampled hero photo pixels, not the header's transparent CSS background. That's the point the pack makes about the keywalk's 1.86:1 and 1:1 readings, and it holds. The keywalk reads the transparent header, and it ignores box-shadow, so those two numbers measure the tool and not the rings.

**Open menu is 44x44.** The ring's outer size is 52px. Subtract the 2px outline and the 2px offset on each side and the button is 44px. Round 3 had it at 40.

**The Scroll to top gap.** The 1440 shot missed the button, so I have no pixels at that width. The class string in `ScrollToTop.tsx` has no width variant: `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy focus-visible:shadow-[0_0_0_6px_var(--color-gold)]`, on a fixed `h-12 w-12` button. The 390 render proves the style, and nothing in the code changes it at 1440. I'm not holding the review for it. Please recapture the 1440 shot for the file, and add the `/events` Lighthouse rerun from the launch checklist.

## Scores (unchanged)

Idea 4, Ownable 4, Copy 4, Surprise 4, Craft 4.

## Verdict

**SHIP stands.** B and D are closed. Open items, none a gate:
1. Recapture `events-focus-scrolltop-1440-fold.png` (blank).
2. Optional: lift the fold rule to `white/40` if the iPhone and Android check says the cue is missed.
3. Carried from round 3: the `/events` Lighthouse rerun and the real-phone check (canon #29) before the Dec 31 public launch.
