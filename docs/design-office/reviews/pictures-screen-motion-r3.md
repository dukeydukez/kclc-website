# Design Office review: screen and motion standards, round 3 (recheck)

Piece: KCLC staff portal profile pictures, public `/events`, the admin digest page and Follow Kingsway. Pack: `docs/design-office/portal-pictures.md`, "Design Office round 2: fix wave" (HEAD 5a4adcf, code at 58ef7d4). Standard: `screen-motion.md`, website discipline (14 to 17, 19, 20, plus tap targets).

This is a recheck of the fix wave's changes in my lane, not a full re-review. I read the diffs for 731b837, 63ec842, 58ef7d4, 18df383, 54357ef and 2619738. I opened `events-scrolled-{390,1440}-fold.png`, `sidebar-fade-mid-1440x600.png` and `social-short-1440x600-top.png` and sampled their pixels. I read `pictures-keywalk.json` and `pictures-social.json`, and checked the built `.next/server/app/events.html` (built 12:37, after 58ef7d4).

## Verdict block

1. **BLOCK fails:** none. #4 and #18 are N/A. #17 and #19 pass.
2. **Other fails:** none.
3. **Passes:** 14, 15, 16, 17, 19, 20.
   - #20 is still close, but for a different reason now. Every footer stop on `/events` shows a 2px gold ring at 9.5:1. What's left is the header logo, "Open menu" and "Scroll to top", which still use the browser's 1px ring (2.95:1 on "Scroll to top"). That chrome is older than this round (item D).
   - #19: the new motion is the sidebar fade (200ms, opacity only) and the countdown bar's blur. Both run under the global reduced-motion rule. Neither one flashes.
   - **N/A:** 1 to 13, 18.
4. **Scores:** Idea 4, Ownable 4, Copy 4, Surprise 4, Craft 4.
5. **Verdict: SHIP stands** for my lane. A and C are closed. B is half closed and stays a follow-up. D is new and also a follow-up. Neither one gates the ship.

## Round 2 follow-ups

| Item | Status | Evidence |
|---|---|---|
| A. Footer focus and email label | **Closed** | Keywalk, `/events` at 390: the email field, Subscribe and every footer link and icon show `outline 2px rgb(232,184,32) offset 2px`, 9.5:1. The built HTML has `<label class="sr-only">Email address</label>` tied to the field. Headings now run h1 Events, then five h2s. Subscribe moved from `transition-all` to `transition-colors`. The keywalk prints `input ""` only because its name reader ignores `<label>`. |
| B. Scroll cue in the 600px sidebar | **Half closed** | The mid-scroll state works: in `sidebar-fade-mid-1440x600.png` the Follow Kingsway icons fade into navy at 191 to 214, flush with the 215 rule. The top state, the one I raised, shows nothing. In `social-short-1440x600-top.png` the fade (491 to 515) sits over plain navy. Admin ends at 483, and the first hidden content, the Follow Kingsway divider, starts below the fold, so every pixel there is within 2 levels of #131537. A fade only shows when content passes under it. The fix: give the fold a cue that doesn't need content behind it, such as a 1px `white/15` rule or an inset shadow on the fold, shown only while `moreBelow`. Or check the cue at 560, 600 and 640 heights so content always crosses the fold. |
| C. LCP hint | **Closed** | The built `events.html` has the hero `<img fetchPriority="high">` with no `loading="lazy"`, plus `<link rel="preload" as="image" … fetchPriority="high">`. |

## Other changes in my lane

- **Countdown seam (M4):** fixed, and nothing regressed. At both widths, row 79 is the nav (19,20,54) and row 80 starts the bar (25,27,70), with no dark line between them. The shadow now falls below the bar (row 108, 15,17,44). The bar is `navy-light/80` with its own blur. Over the off-white list, white/70 text works out to about 5.3:1, so it passes. It doesn't move layout because the bar is absolutely positioned.
- **Guard scroll offsets (M3):** this is an e2e change only, and the pack reports 162 passing. It still reports text above an unscrolled box, so the guard hasn't gotten weaker for real clipping.
- **Sidebar fade, other risks:** it's `pointer-events-none` and `aria-hidden`. `scroll-pb-10` keeps a focused link clear of it (`short.focusedBottomGap` 16). The `-mt-6` cancels the fade's height, so it adds no layout shift.

## Lighthouse

**I don't need a rerun for SHIP to stand.** Nothing in the wave can make LCP, CLS or INP worse:
- `fetchPriority` can only help LCP.
- The countdown bar's blur paints after scroll and is absolutely positioned, so it adds no CLS.
- The footer outlines draw outside layout.
- The sidebar fade adds no net height, and its passive scroll listener sets a boolean that only re-renders when the value flips.

The round 1 accessibility 98 came from the single `heading-order` audit, which the built DOM now passes.

Still, do one `/events` rerun (3 runs, mobile) before the Dec 31 public launch, so the AODA record has current numbers. That's for the file, not a gate.

## Open items (follow-ups, not gates)

- **B (carried).** As above.
- **D (new, public chrome):** the header logo link, "Open menu" and "Scroll to top" need the footer's `focus-visible:outline-2 outline-offset-2 outline-gold` treatment. "Scroll to top" is at 2.95:1 now. "Open menu" is 40x40, so it passes the 24px minimum but not 44. Same AODA ticket as the footer.
- **Real-phone check (#29):** not my lane, but the sidebar fade and the countdown blur should be on Dwayne's iPhone and Android list.
