# Design Canon review, "Online now", round 4

Reviewer: fresh Design Office standards reviewer (did not make the work). Scope: Q22 and Q29 only, the two items r3 left open. Nothing else re-reviewed.

Evidence read: canon.md (Q22, Q29 and the gates table), online-canon-r3.md (sections 6 and 8), EVIDENCE.md sections "Q22: dot over a real photo" and "Q29: real phone", photo-check/measure.json, and every image in photo-check/: avatar-lg-1x, avatar-lg-2x, directory-card-1x, directory-card-2x, iphone-home, iphone-directory, iphone-account-on. I also cropped and enlarged the phone shots: the Home row, Bo Chen's dot and the bottom tab bar.

Tags: Q22 and Q29 are both Craft (group 14 to 30). Neither is GATE or BLOCK. The rule is that all craft questions pass before ship, and any fail goes back as a fix.

## 1. BLOCK (Q1 to 5)
Out of scope this round. r3 passed all five and nothing in the new evidence touches them.

## 2. Q22: colour in context on the real photo
**PASS WITH NOTE.**

What the evidence shows:
- A real, consented portrait (Dwayne, grey paper backdrop, brown jacket, white shirt) is on the real Directory card at `lg`, 64 px avatar, 12 px dot with a 2 px white ring, at 1x and 2x. It also shows on the iPhone in the Home row.
- Dark and light are both covered. The dot sits where the dark jacket meets the light grey backdrop, so one crop puts the ring against both (ring vs photo 10.28:1 on the jacket, 1.54:1 on the backdrop). Half the dot also hangs over the white card. On the phone, Bo Chen's dot sits over a navy initials circle and shows a clean white cutout at device size.
- Real quantity: the phone Directory shows the filtered list ("Showing 8 people."), and r3 already checked eight dots at 375, 768 and 1440.

**Ruling on the 1.54:1 ring.** It meets the standard. Under WCAG 1.4.11 the graphical object is the dot. Its adjacent colour is the white ring, which goes all the way round it, so the dot touches nothing but white at 5.37:1 on any photo. The ring's job is to separate the dot from the photo, and it does: the dot never touches photo pixels. 1.4.11 sets no contrast for a separator against what lies beyond it. The numbers back this up in the worst case. Where the ring melts into the backdrop (1.54:1, photo luminance about 0.63), the green dot is 3.49:1 against that same grey, so it would pass even without the ring. Where the dot is weakest against the photo (1.24:1 on the jacket), the ring is above 4:1 there. In both renders the dot reads plainly at 1x.

r3 set "ring at least 3:1 against the pixels under it" as its pass bar. That was stricter than Q22 and stricter than 1.4.11. I'm overruling that bar for the reasons above. It's not a fail.

Note (optional, not needed to ship): if Dwayne wants the dot edge guaranteed on very pale photos (white shirts, white walls), the smallest fix is a 1 px navy hairline outside the white ring, e.g. `box-shadow: 0 0 0 2px #fff, 0 0 0 3px rgba(19,21,55,.35)`. One line of CSS, no layout change.

## 3. Q29: real size on the real medium
**PASS WITH NOTE.** Not a BLOCK.

What the evidence shows: Dwayne's own iPhone in iOS Safari, on the dev preview over office Wi-Fi. The real status bar (8:45, 65% battery), the Safari address bar and the tab count prove it's a real device, not an emulator. The layout is the phone layout with no pinch zoom.
- Home: six faces with 12 px first names (Bo, Chloé, Grace, Jordan, Marcus, Odette) and an underlined "+2". They fit one line and every name reads at device size. The accent in "Chloé" renders correctly.
- Directory: the "Online now" checkbox is ticked beside the Ministry select, then "Showing 8 people." The green dot with its white cutout shows on Bo Chen's navy circle. A 22 px tick box plus its label makes a comfortable tap target.
- Account: "Online status" card, "Show me as online" switch on, help line in full across three lines. The switch is large and clearly on.

**Ruling on one iPhone only.** It's enough. Q29 asks for "evidence of a phone, projector or paper check", and one real phone meets the letter. r3 also asked for an Android phone and the switch off on the device. Both go past the canon. The feature uses no platform-specific rendering: CSS dot, native checkbox, CSS switch. The switch-off state was already rendered and passed in Playwright in r2 and r3. EVIDENCE.md records both gaps honestly instead of claiming them.

Note: the phone shots sit inside a device frame and were scaled to 876 px wide, so they aren't raw native pixels. That's fine for legibility, since the proportions match the device. Before the public launch (Dec 31), run one Android Chrome check of Home and the switch-off state as routine QA. It doesn't hold this ship.

## 4. New things seen in the phone shots
Neither belongs to the "Online now" feature. Both are shell or avatar-component issues, so they don't hold this SHIP, but they should be logged.

| # | What | Where | Canon question | Smallest fix |
|---|---|---|---|---|
| N6 | When Safari's toolbar collapses, the bottom tab bar drops into the home-indicator zone, and the "Home" and "More" labels run into the rounded screen corners. The framing mask may exaggerate this, so confirm on a raw screenshot. | `iphone-directory`, `iphone-account-on` (portal shell, not this feature) | Q29 for the shell | `viewport-fit=cover` in the viewport meta, plus `padding-bottom: env(safe-area-inset-bottom)` on the tab bar |
| N7 | The round avatar centre-crops a tall portrait and cuts off the top of the head. That breaks the standing "never crop heads" rule, and real staff photos will do the same. EVIDENCE.md already flags it. | `directory-card-*`, `avatar-lg-*`, Home row "Marcus" (avatar component) | Q22/Q24 adjacent, plus Corex rule | `object-position: 50% 20%` (or `top`) on avatar `<img>` |

Nothing new breaks a canon question for the feature itself.

## 5. Status of r3 open items
| # | Status |
|---|---|
| Q22 | CLOSED. PASS WITH NOTE (section 2). |
| Q29 | CLOSED. PASS WITH NOTE (section 3). |

## 6. Scores
Idea 4, Ownable 4, Copy 4, Surprise 4, Craft 4.

Craft moves from 3 to 4. r3 held it at 3 only for the missing Q22 and Q29 evidence, and the real photo and phone show nothing new in the feature.

## 7. Verdict
The feature can drop the "not yet reviewed on device" label. N6 and N7 are shell and avatar fixes to log for the Dec 31 public launch, not conditions of this ship.

Overall: SHIP (optional notes: dot hairline on pale photos; Android Chrome check before Dec 31; log N6 safe-area tab bar and N7 avatar head-crop against the shell)
