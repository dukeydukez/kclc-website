# Online now: visual evidence pack, round 1

Captured December 14, 2026 on branch `feat/portal-online-now` (local, not pushed). Status: not yet reviewed by the Design Office. The maker doesn't judge or approve. Spec: `docs/superpowers/specs/2026-12-14-portal-online-now-design.md`.

## Piece
A small status feature inside the staff portal, not a campaign. Only admins and super admins see who has the portal open.
1. **Directory dot**: a green dot (token `--color-online: #1F7A3D`, 2 px white ring) at the bottom right of a person's avatar, plus visually-hidden text "Online".
2. **Home "Online now" row**: up to 6 faces and "+N", each linking to the person in the Directory. Hidden when nobody else is online. The faces carry no dot, because everyone in the row is online by definition.
3. **Account switch**: "Show me as online", on by default, help text "Admins see a green dot when you have the portal open." Everyone sees it.

## One-page brief
About 60 approved KCLC staff use the portal, mostly on phones. A few people (admins) coordinate work and want to know whether a colleague is around before they message or call.

**Insight chain, why admins want it:**
- Admins chase people across email, text and the forum. Why?
- Because nothing tells them whether someone is at their desk and could answer right now. Why does that cost them?
- Because a message sent to someone who isn't there sits, and the admin waits or asks a second person. Why this signal?
- Because "has the portal open" is the one honest, low-effort proxy for "reachable", and it needs no one to do anything.

**Insight chain, why staff need the opt-out:**
- Showing up as online is a form of being watched. Why does that matter here?
- Because staff are part-time, volunteers-turned-staff and ministry leads who work around jobs and family, and an open tab at 9 pm can read as "should be working". Why a switch, not a rule?
- Because trust in a church workplace is built by choice: the setting is theirs, it's on the Account page where they already manage themselves, and the help line tells them exactly who sees what.

**Audience feeling:** admins, "I can see who's here"; everyone else, "I decide whether I show, and I know who sees it".
**Action:** admins open Directory or Home and reach the right person; staff leave the switch on or turn it off in one tap.
**Constraints:** KCLC tokens only; Georgia display, Carlito/Calibri body; tap targets at least 44 px; no `transition-all`; Canadian English, no em dashes. No "last seen", no history, nothing stored (spec non-goals).

## Idea
**Admins see who's here, and every staff member holds the switch.**

| Touchpoint | How it carries the idea | Render |
|---|---|---|
| Directory dot | The signal itself: green, ringed in white so it separates from any photo | `directory-online-*`, `dot-closeup-*` |
| Home row | The signal at a glance, one tap to the person | `home-online-3-*`, `home-online-8-*`, `home-row-closeup-4x` |
| Nobody online | Row is absent, no empty state | `home-online-none-*` |
| Account switch | The opt-out and the plain-language promise | `account-switch-on-*`, `switch-*-closeup-*` |

## Facts source
Dwayne, December 14, 2026: "only admins and super admin can see online. I don't think it's needed for everyone." and "We can have it enabled first and they have the option to turn it off." Those two lines are the whole behaviour: admin-only visibility, on by default, owner can switch off.

## Photo consent
Fixture data only. No real staff photos, names or presence were used. Names come from the dev preview fixtures (`src/app/portal/preview/directory/fixtures.ts`); the "photos" are the existing non-photographic placeholder shapes. The Account page uses a navy, gold and burgundy placeholder, never a face. Real pictures stay governed by the existing profile-picture rules (a clear photo of the person, no children, no group shots).

## Environment proof
Port 3127 was free before start. Server: `npx next dev --webpack -p 3127` (see Known gaps for which source tree it served). Status codes from `curl` before capture:

| Route | Status |
|---|---|
| /portal/preview | 200 |
| /portal/preview?online=p-marcus,p-bo | 200 |
| /portal/preview/directory | 200 |
| /portal/preview/directory?online=p-marcus | 200 |
| /portal/preview/account | 200 |

Server stopped after capture. Chrome via `playwright-core`, reduced motion on, Next dev badge hidden. Reproduce: `BASE=http://localhost:3127 node scripts/design-review-online.cjs` (rewrites every PNG plus `widow-check.json` and `contrast.json`).

Fixture ids used: three online `p-marcus,p-jordan,p-grace`; eight online `p-keisha,p-marcus,p-odette,p-bo,p-chloe,p-jordan,p-grace,p-sam` (the whole fixture cast, which gives 6 faces and "+2"); Directory `p-marcus,p-jordan,p-grace,p-bo`.

## Renders (31 PNGs in this folder)

| File | What it shows |
|---|---|
| `home-online-3-{375,768,1440}.png` | Home, three online, full page |
| `home-online-8-{375,768,1440}.png` | Home, eight online: 6 faces and "+2" |
| `home-online-none-{375,768,1440}.png` | Home, nobody online: row absent |
| `directory-online-{375,768,1440}.png` | Directory, four dotted cards |
| `account-switch-on-{375,768,1440}.png` | Account page, switch on |
| `*-375-viewport-with-tabbar.png` | First 375 viewport per screen, fixed tab bar kept where it sits (the `-375.png` full pages hide fixed bars so no card is cut) |
| `dot-closeup-lg-4x.png` | Dotted avatar at lg (64 px, dot 12 px), 4x, the real Directory markup |
| `dot-closeup-md-4x.png`, `dot-closeup-sm-4x.png` | md (40 px, dot 12 px) and sm (32 px, dot 10 px) at 4x. Synthetic: see Known gaps |
| `home-row-closeup-4x.png` | The Home row at 4x |
| `switch-{on,off}-closeup-{375,1440}.png` | The Account section with the switch on and off, 2x |
| `focus-home-face-{1,6}-1440.png`, `focus-account-switch-1440.png` | Focused states |
| `widow-check.json`, `contrast.json` | Raw machine output |

## Measured contrast (live cascade, WCAG relative luminance)

| Pair | Foreground | Against | Ratio | Notes |
|---|---|---|---|---|
| Dot vs its white ring | #1f7a3d | #ffffff | 5.37:1 | ring is 2 px, same at lg, md, sm |
| Dot vs card surface (Directory) | #1f7a3d | #ffffff | 5.37:1 | card is white |
| Dot vs page background | #1f7a3d | #f5f5f0 | 4.9:1 (computed from the two hex values) | the dot never touches the page background directly; the white ring and card sit between |
| Ring vs card | #ffffff | #ffffff | 1.00:1 | by design: the ring exists to separate the dot from the face, not from the card |
| Dot vs navy initials face | #1f7a3d | #1a1d4a | 2.96:1 | just under the 3:1 non-text guide; the white ring sits between them, so the dot's visible edge is green on white |
| Switch on: track vs surface | #131537 | #ffffff | 17.65:1 | |
| Switch on: thumb vs track | #ffffff | #131537 | 17.65:1 | |
| Switch off: track vs surface | #7c7d8f | #ffffff | 4.05:1 | passes 3:1 for UI components |
| Switch off: thumb vs track | #ffffff | #7c7d8f | 4.05:1 | |
| Switch label "Show me as online" | #131537 | #ffffff | 17.65:1 | 16 px |
| Switch help text | #555566 | #ffffff | 7.30:1 | 14 px |
| "Online now" heading | #6b2640 | #f5f5f0 | 9.72:1 | 12 px, uppercase eyebrow |
| "+N" | #131537 | #f5f5f0 | 16.13:1 | 14 px |

The dot vs page figure is arithmetic on the two hex values, not a separate in-page measurement. Everything else comes from `contrast.json`. The dot is also never the only cue: it carries the sr-only text "Online".

## Stranded-word and overflow check
Same rules and code as the What's new pack (`design-review-whats-new.cjs`, lifted verbatim). 5 screens x 3 widths = 15 runs. One flag, and it isn't new copy: `account-switch-on` at 375, HYPHEN BREAK on the existing sentence "Signed in as keisha.campbell-richards@example.test." in the Profile card (the fixture email breaks at a hyphen). Zero flags on the "Online now" heading, the "+N", the "Online status" heading, "Show me as online" and the help text. Help text wraps to two lines at 375 and sits on one line at 768 and 1440. No horizontal page overflow at any width (scrollWidth minus clientWidth is 0 on every screen).

## Keyboard tab-through (Playwright, real Tab, Space)
Home, 1440, eight online. After the sidebar and header links, focus enters the row and stops on each face in order: Bo Chen, Chloé Dubois, Grace Adeyemi-Williamson, Jordan Clarke, Keisha Campbell-Richards, Marcus Reid. That is the six visible faces; the order is by name, not by arrival. The "+2" is plain text and isn't a stop. Each face is 44 x 44 and shows a 2 px solid navy outline, 2 px offset. Visible ring: yes, all six.

Account, 1440. The switch is Tab stop 27: 15 shell links (skip link, logo, 9 nav, 3 social, My account), Sign out, Replace picture, Remove picture, seven profile inputs, Save profile, then "Show me as online". Role `switch`, accessible name "Show me as online", box 48 x 44, 2 px solid navy outline, offset 2, visible. Space toggles `aria-checked` true to false and back to true.

## Maker's notes (every screenshot looked at)
- No visual defect in the dot: not clipped, sits at the avatar's bottom right, the white ring reads cleanly at lg, md and sm. At sm (32 px avatar, 10 px dot) the dot covers a large share of the corner; it still reads as a dot, not a smudge.
- Home row at 375 sits on one line: six faces and "+2" fit without wrapping, nothing overlaps the greeting or the card below. At 8 online the "+2" is quiet next to the faces.
- Home row faces have no dot (as built). Good for clarity, but a reviewer should confirm that "the row is the signal" is the intended read.
- The Home row lists the viewer (Keisha) in the 8-online render. That is a fixture artefact of using the whole cast; the real loader may exclude the viewer.
- Face order is alphabetical, so "+2" hides Odette and Samuel arbitrarily, not by who arrived first or last.
- On the Account page the switch lives in an "Online status" card well below Profile picture and Profile, so at 375 it is off the first screen and needs a scroll. Not broken, but easy to miss.
- Directory dot on a photo avatar: the white ring keeps the dot legible against the busy plaid and rays placeholders.
- Off-state track (#7c7d8f) is clearly grey, not disabled-looking, and the thumb is on the left. On-state is navy with the thumb right.
- The focus ring on a Home face (`focus-home-face-6-1440.png`) is a full circle, not clipped, and clear of the neighbouring face.

## Known gaps
- **The committed preview routes return 500.** `src/app/portal/preview/page.tsx` and `src/app/portal/preview/directory/page.tsx` are server components that render `<OnlineContext.Provider>`, but `OnlineContext` comes from a `"use client"` module, so on the server `.Provider` is undefined ("Element type is invalid", digest in the dev log). On branch `feat/portal-online-now` as committed (HEAD 2e82ca1), `/portal/preview` and `/portal/preview/directory` give 500; `/portal/preview/account` gives 200. I was told not to edit `src/`, so I captured from a scratch copy of the branch (`git archive HEAD`, in the session scratchpad, not the repo) with one preview-only change: a 6-line client component `PreviewOnline` that wraps the provider, used in those two pages. Every component rendered (Avatar, OnlineNow, DirectoryScreen, ShowOnlineSwitch) is the branch's own, unmodified. The fix belongs in the branch: wrap the provider in a client component in both preview pages.
- **sm and md dotted avatars are synthetic.** The app mounts a dotted avatar only at size lg (Directory). The Home row uses md without a dot. The md and sm crops clone the real lg markup and swap in the Avatar size tokens (`h-10 w-10` and dot `h-3 w-3`; `h-8 w-8` and dot `h-2.5 w-2.5`) on a white card. The contrast numbers for them come from the same cascade.
- **Dot vs page background** is computed from hex values, not measured in the page (see the note under the table).
- **No real-phone check and no signed-in Core Web Vitals.** Parked to the pre-launch check, as in the other packs.
- **Nothing here touches Realtime.** The online set is faked with `?online=`. The live presence behaviour (join, untrack after 10 minutes hidden, RLS) isn't covered by these renders.
- The 375 full-page shots hide fixed bars; the `-viewport-with-tabbar` shots show them.
