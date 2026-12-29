# Design Office review: screen and motion standards, round 1

Piece: KCLC staff portal profile pictures (account, crop dialog, admin person page, directory, forum, People), public `/events` (filled and empty), the admin digest page and Follow Kingsway in the portal shell. Pack: `docs/design-office/portal-pictures.md` at d664cea. Standard: `screen-motion.md`, website discipline (14 to 17, 19, 20, plus tap targets).

I opened the renders and spot-measured them. I also read `Navigation.tsx`, `ServiceCountdown.tsx`, `AvatarCropDialog.tsx`, `FollowKingsway.tsx`, `PortalShell.tsx`, `globals.css` and `MotionProvider.tsx`.

## Verdict block

1. **BLOCK fails:** none. #4 and #18 are N/A because there's no social or video. #17 and #19 pass (see below).
2. **Other fails:**
   - **#20 FAIL:** no Lighthouse or Core Web Vitals run on anything ("Not run: Lighthouse"). That includes the new public `/events`, whose LCP is a full-bleed photo with a 1.2 s scale-in. Keyboard walks cover the person page, the crop dialog and the shell only. In `meta-channel-focus-390.png` the focused "Youth" link sits under the tab bar, which contradicts the pack's claim that "the ring sits fully inside".
3. **Passes:** 14, 15, 16, 17, 19.
   - #14 was close: the empty state gives one action, but the filled list gives none.
   - #17 was close. My samples: hero subtitle 4.86:1 on its brightest surrounding pixels, nav links 6.2:1 or better, crop shade against the inside of the circle 3.83:1. Disabled Save is 4.68:1.
   - #19 passes on code, not on a render: the global `prefers-reduced-motion` block, `MotionConfig reducedMotion="user"`, no blur on backdrops, and tests pin all three. There's nothing that flashes.
   - **N/A:** 1 to 13, 18.
4. **Scores:** Idea 4, Ownable 4, Copy 4, Surprise 4, Craft 3.
5. **Verdict: REVISE.** Fix defects 1 and 2 below, then do a craft re-check. Defects 3 to 7 should land in the same pass.

## Defects

1. **`meta-channel-focus-390.png`: focus evidence is missing, and may be obscured.**
   - The 390 capture shows the tab bar covering the meta line. The focused "Youth" ring isn't visible.
   - The likely cause is the capture firing before `PortalShell`'s `focusin` scroll finishes, since that scroll is smooth by default.
   - Fix: recapture with `page.emulateMedia({ reducedMotion: 'reduce' })`, or wait for `scrollend`. Assert that the link's bottom sits at least 16px above the tab bar's top. If it fails with an instant scroll, it's a real WCAG 2.4.11 bug in the `focusin` handler.
2. **`events-filled-390.png` / `events-filled-1440.png`: no performance or keyboard evidence for the new public page.**
   - Run mobile Lighthouse on the real build and report LCP, INP and CLS. Targets: 2.5 s, 200 ms, 0.1.
   - Confirm `/community.jpg` uses `next/image` `priority` with `sizes="100vw"`.
   - Add a Tab walk of `/events`, the directory, the forum list and the digest to `pictures-keywalk.json`.
3. **`events-filled-1440-fold.png`: the countdown bar uses `transition-all` (`Navigation.tsx` lines 53 and ~120).**
   - It animates `max-height`, `background-color` and `backdrop-filter`, which breaks the repo's transform-and-opacity rule.
   - Fix: position the bar absolutely under the nav at a fixed height. Reveal it with `transition-[opacity,transform] duration-300 ease-standard` (`-translate-y-full opacity-0` to `translate-y-0 opacity-100`).
   - Fade the nav's navy fill as an opacity layer, not with a `background-color` transition.
   - Add `inert` while collapsed. On Sunday mornings the live state's "Watch Now" button can be focused at opacity 0.
   - This was already there before this round. It can go in its own commit, but it has to be logged.
4. **`social-short-1440x600-top.png`: at 600px tall, Sign out is out of sight and nothing signals that it's there.**
   - Fix in `PortalShell` `<aside>`: keep the brand header and the account row `flex-none`. Wrap the nav and Follow Kingsway in `min-h-0 flex-1 overflow-y-auto`.
   - Result: only the middle scrolls, and My account and Sign out stay on screen at every height.
5. **`state-crop-open-390-fold.png` / `-1440-fold.png`: the zoom track measures 1.15:1 on white.**
   - Fix: give the track a silver `#CCCCCC` fill with a 1px `line` border, or fill the part left of the thumb in navy.
6. **Missing reduced-motion renders.**
   - Add `/events` hero and crop-dialog captures under `reducedMotion: 'reduce'`, so #19 is proven on a render and not only in code.
7. **`social-shell-1440-focus.png`: the social links open a new tab without saying so.**
   - Fix: change the `aria-label` to "Kingsway on Instagram (opens in a new tab)".

## Open questions in my lane

- **Countdown `transition-all`:** see defect 3. Reduced motion already flattens it, so it's not a #19 block, but it does break the repo rule.
- **Scrolling sidebar:** acceptable only if the middle scrolls (defect 4). A whole-sidebar scroll that hides Sign out isn't.
- **Forum meta at 390:** the wrap is right as built. "Help & Questions · Tamsin Okafor" sits on line one and "December 11, 2026 · Edited" on line two, with no stray dots. Don't force the date onto its own line. Add `whitespace-nowrap` to the date part so it can never split.
- **Crop dialog motion:** keep it still. There are no transitions in `AvatarCropDialog`, the photo tracks the pointer directly, arrow keys give the same control, and the blur goes under reduced motion. Don't add eased zoom or entrance animation.
- **Out of scope, already there before this round:** public footer links are 17px tall. Their spacing likely meets WCAG 2.5.8, but nobody measured it.
