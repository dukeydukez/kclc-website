# Design Office review: screen and motion standards, round 2

Piece: KCLC staff portal profile pictures, public `/events`, the admin digest page and Follow Kingsway. Pack: `docs/design-office/portal-pictures.md`, "Design Office round 1: fix wave" (HEAD aa19f6c, code at a2ff19d / 844ea47). Standard: `screen-motion.md`, website discipline (14 to 17, 19, 20, plus tap targets).

This is a spot-check. I opened the renders I cite and sampled their pixels. I parsed all six Lighthouse JSONs, `pictures-keywalk.json` and `pictures-social.json`, and read `Navigation.tsx`, `DigestPreview.tsx` and the `.zoom-range` block in `globals.css`.

## Verdict block

1. **BLOCK fails:** none. #4 and #18 are N/A. #17 and #19 pass.
2. **Other fails:** none.
3. **Passes:** 14, 15, 16, 17, 19, 20.
   - #19 now passes on renders as well as in code. `events-filled-reduced-motion-1440-fold.png` shows the hero at rest. `state-crop-open-reduced-motion-1440-fold.png` shows no backdrop blur: the sidebar labels behind the dialog are legible.
   - #20 was close. In the Lighthouse JSONs, `/events` runs at mobile/simulate with LCP 2.2, 1.7 and 1.7 s and CLS 0. TBT is 40/20/20 ms. Every walk leaves the document, and no portal stop sits under the tab bar. It's close because the public footer on `/events` still has weak focus (open item A).
   - #14 was close, as in round 1. The filled list gives no single next step.
   - **N/A:** 1 to 13, 18.
4. **Scores:** Idea 4, Ownable 4, Copy 4, Surprise 4, Craft 4.
5. **Verdict: SHIP** for my lane. Items A to C below are logged follow-ups, not gates.

## Round 1 defects

| # | Status | Evidence |
|---|---|---|
| 1 Focus under the tab bar | **Fixed** | `meta-channel-focus-390.png`: the "Youth" ring is drawn in full at about y 385, well clear of the tab bar at 787. The JSON gives 393px of clearance, `ringInsideClip: true`. The full Updates walk is 62 stops, the tightest is 19px and none is under 16. |
| 2 No perf or keyboard evidence for `/events` | **Fixed** | Six Lighthouse JSONs match the pack's table. The LCP element is the hero `IMG`, preloaded and not lazy. The keywalk covers `/events` (20/26 stops), the directory (25/32), the forum list (20/25) and the digest (27/34). The digest iframe carries `title="Digest email preview"`. |
| 3 Countdown `transition-all` | **Fixed** | `Navigation.tsx` has no `transition-all`. The fill layer is `transition-opacity`. The bar is `transition-[opacity,transform]` with `inert={!isScrolled}` and moves from `-translate-y-full opacity-0` to rest. Give Now uses `transition-colors`. |
| 4 Sign out out of sight at 600px | **Ruled and fixed (controller, G)** | `social-short-1440x600-top.png`: the brand block, My account and Sign out are all on screen, and the JSON gives a 24px gap below them. In `-bottom-focus.png` only the middle has scrolled, and the YouTube ring is whole, 16px clear. |
| 5 Zoom track 1.15:1 | **Fixed** | Sampled `state-crop-open-390-fold.png` at y 617 to 624: a #7C7D8F border (4.05:1 on white) around a #CCCCCC fill. The navy fill left of the thumb is in `.zoom-range` with an inline `--fill`. At 100% zoom there's nothing to the left of the thumb, so no render shows it. |
| 6 No reduced-motion renders | **Fixed** | Six reduced-motion PNGs are present (events filled and empty at 390 and 1440, crop at 390 and 1440). I checked two of them visually (see #19). |
| 7 New-tab links unannounced | **Fixed** | `pictures-social.json`: "Kingsway on Instagram (opens in a new tab)", and the same for Facebook and YouTube. Each is 44x44, and the list is named "Follow Kingsway". |
| #20 | **Fixed, now PASS** | As above. |

## What the fixes broke

Nothing in my lane. Two small side effects:
- At 600px tall the pinned layout hides Follow Kingsway below the scroll, and nothing shows that the middle scrolls (item B).
- The "Skip to content" link is 100x24. That's at the 24px minimum, so it passes.

## Open items (follow-ups, not gates)

- **A. Public footer focus on `/events`** (`events-filled-390.png`, footer). These predate this round. They're shared chrome, but they sit on a page in this round.
  - The newsletter field shows focus only as the caret (1.19:1).
  - Footer links and Subscribe use the browser's default 1px `rgb(0,95,204)` ring at 2.95:1 on navy.
  - Fix: give the footer the portal's `focus-visible:outline-2 outline-offset-2 outline-gold` (9.5:1 on navy). Add a `<label class="sr-only">` to the email field.
  - Log it as its own ticket before the public launch (AODA).
- **B. No scroll cue in the 600px sidebar** (`social-short-1440x600-top.png`).
  - Fix: add a 24px navy-to-transparent fade on the bottom edge of the scrolling middle, shown only while `scrollHeight > clientHeight`. Use opacity only.
- **C. LCP hint** (`events-run1.json`, `lcp-discovery-insight`). The hero preload lacks `fetchpriority="high"`.
  - Fix: Next 16 `priority` → `preload` plus `fetchPriority="high"` on PageHero's `<Image>`. This is optional, since LCP already passes.
