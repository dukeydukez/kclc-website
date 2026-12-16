# Design Office evidence pack: KCLC Staff home-screen icon

Status: Design Office SHIP, December 16, 2026 (Mark head r2, canon r3). Was round 2: Branch `feat/portal-app-icon` (local, not pushed). Round 1: Mark head REVISE (I4 O5 C4 S4 C3), canon REVISE (I4 O4 C4 S2 C3). Code review APPROVE.

## Brief

- **Piece:** the icon and name a staff member sees after "Add to Home Screen" on the KCLC staff portal (kclcministries.org/portal). Label under the icon: **KCLC Staff** (set by Dwayne in the December 16 handoff).
- **Audience:** approved KCLC staff only (never volunteers). Mostly phones, iOS and Android. The portal goes public on December 31, 2026.
- **Truth:** Kingsway's shield (a K made of a sword under a crown) is the only mark the congregation already knows; the staff app should be recognizably the church, not a generic tool.
- **Insight chain:** Staff will open the portal a few times a week. Why would they skip it? Because a browser tab gets lost among 40 others. Why does that matter? Because the portal replaces group chats, and a tool you can't find loses to the chat you already have open. So the job of the icon is to put the church's own shield on the home screen beside Mail and Calendar, where it reads in one glance as "this is ours".
- **One-sentence idea:** the church's own shield, on its own navy, sitting on the home screen like any first-party app.
- **Audience feeling in the first second:** "That's Kingsway."
- **Action:** tap it instead of digging through tabs or chats.

## Constraints (verbatim from the handoff and brand book)

- "Web app manifest + apple-touch-icon from the fixed KCLC logo (never redrawn), standalone display, brand colours (navy #131430, gold #F1C22A)."
- True KCLC colours from the 2026–27 brand book: Navy #131430, Gold #F1C22A, Burgundy #692638, Silver #C7C7C7.

## What was designed, and what was not

No new mark was drawn, and no sketches were made: the logo is fixed. The design decisions are:

1. **Which supplied file:** `kclc_logo2_Shield.png` (white shield, gold crown, burgundy pommel detail). Its pixels measure exactly #F1C22A and #692638. It is scaled once (Lanczos), never redrawn or recoloured.
2. **Field:** full-bleed navy #131430. iOS and Android apply their own corner masks, so no rounded corners are baked in. Opaque, because iOS fills transparency with black.
3. **Scale (round 2):** shield height 70% of the canvas (192, 512, apple 180), up from 62%; 64% on the maskable icon, up from 56%. Measured: the furthest maskable ink is 169 px from centre on 512, inside the 205 px safe radius.
4. **Optical centre:** lifted 1% of the canvas because the crown makes the top read heavier.
5. **Routes considered** (sheet 05): A navy field + white shield + gold crown (chosen); B off-white field + navy shield; C gold field + navy shield; D burgundy field + white shield. A was chosen because the gold crown only shows as gold on a dark field, navy is the primary brand colour, and it is the only route where all three brand colours appear as the logo was drawn. C loses the crown into the field. B reads as a document, not an app. D puts burgundy in the lead role the brand book gives navy.

## Round 2 changes

| Round 1 defect | Fix |
|---|---|
| Mark 1: shield under-scaled, K strokes soft at 29–40 px | 70% height on 180/192/512 |
| Mark 2: maskable too cautious | 64% height; furthest ink 169 px < 205 px safe radius |
| Mark 3 / canon 26: no 16 px, no small one-colour | 04 now shows 16, 29, 32, 40, 48, 56, 87 px in full colour and one colour. The public favicon itself is out of scope: this change keeps `/icon.png` |
| Mark 4: 06 was the coloured icon, not a strip | 06 is now the bare shield, black on white and white on black, no field (one colour from the file's own alpha) |
| Canon 6: blank neighbour tiles | 02 and 03 now place it among drawn stand-ins for Mail, Calendar, Photos, Maps, Notes, Messages and Settings, with real glyphs and colours. These are still mocks, not Apple's icons. |
| Canon 7: no unexpected element | Answered by canon ruling 1 below; no change to the mark |
| Canon 29 / Mark 5: no real-device proof | **iPhone: done.** Dwayne approved the push (/allow-push, December 16); preview built from 9cc33d2; Dwayne added it to his iPhone home screen (iOS 26, dark wallpaper) and sent 07-iphone-home-screen.png. Icon, crown and the full "KCLC Staff" label render intact beside real third-party icons. **Android: not provided.** No Android device to hand. |

## Surprise, answered by canon ruling 1

Canon ruling 1: identity follows modernist order; campaigns get the controlled breaks. Ruling 4: fix the core (mark, colour, type), flex the expression. An app icon is the most fixed point an identity has: it is the mark, reduced, repeated daily, recognized in under a second among a dozen others. Any "surprise" here would have to come from redrawing, cropping or recolouring the shield, which the brief forbids ("never redrawn"). The unexpected thing is context, not form: the church's shield sits on a phone's home screen with the same weight as Mail and Calendar, as a first-party app, where staff have only ever seen it on a projector or a letterhead. We are asking the reviewers to score Surprise under ruling 1, and to say so if they disagree.

## Wiring (scope)

- Portal pages only: `src/app/portal/layout.tsx` adds the manifest link, `apple-touch-icon`, `apple-mobile-web-app-title` "KCLC Staff" and theme colour #131430. The public website keeps its current icons (verified by curl on `/`).
- Manifest `/kclc-staff.webmanifest`: name "KCLC Staff Portal", short_name "KCLC Staff", start_url, scope and id `/portal`, display standalone.
- Manifest and icons are served from outside `/portal`, so the sign-in proxy never blocks them (verified: 200 signed out).

## Renders (this folder)

| File | What it shows |
|---|---|
| 01-masks.png | 512 icon under the iOS mask, an Android squircle, the Android maskable circle, and the 80% safe zone drawn in red |
| 02-home-light.png | apple-touch-icon at 180 px (60 pt @3x) on a light home screen, with the "KCLC Staff" label |
| 03-home-dark.png | the same on a dark wallpaper |
| 04-small-sizes.png | 16, 29, 32, 40, 48, 56, 87 px, full colour and one colour |
| 05-routes-and-one-colour.png | the four field routes, plus a one-colour version (shield in white from its own alpha, on navy), at 62% (round 1 scale, kept for route comparison only) |
| 06-strip-white-black.png | the bare shield, black on white and white on black, no field |
| 07-iphone-home-screen.png | Dwayne's real iPhone home screen after Add to Home Screen from the preview |
| make-proofs.py | rebuilds every sheet from the shipped files |
| ../../../public/staff-app/*.png | the shipped files at real size |

## Facts and consent

- No claims, no copy beyond "KCLC Staff" / "KCLC Staff Portal" (Dwayne's wording).
- No photography, no faces; consent not applicable.
- Real device: iPhone tested December 16 from the Vercel preview (07-iphone-home-screen.png). Android not tested; the install check on one Android phone is a follow-up before the December 31 public launch.
