# Online now: visual evidence pack, round 3 (rounds 1 and 2 below)

Re-captured December 14, 2026 for Design Office round 2 on branch `feat/portal-online-now` (local, not pushed). Status: not yet reviewed by the Design Office. The maker doesn't judge or approve. Spec: `docs/superpowers/specs/2026-12-14-portal-online-now-design.md`.

## Piece
A small status feature inside the staff portal, not a campaign. Only admins and super admins see who has the portal open.
1. **Directory dot**: a green dot (token `--color-online: #1F7A3D`, 2 px white ring) at the bottom right of a person's avatar, plus visually-hidden text "Online". The Directory also has an admin-only "Online now" filter (`?online=1`).
2. **Home "Online now" row**: up to 6 faces with first names under them and a "+N" link to the filtered Directory. Hidden when nobody else is online. The faces carry no dot, because everyone in the row is online by definition.
3. **Account switch**: "Show me as online", on by default, help text "Admins can see when you’re in the portal. A tab left open in the background still counts for up to 10 minutes." A polite line confirms each save. Everyone sees it.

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
**Let every staff member choose whether admins can see they’re here.**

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

## Round 2 changes
Reviewers: Murray (Idea and Campaign head), Canon (standards, Q numbers), Screen-motion (defect numbers). Each r1 defect, in order.

**Murray r1**

| # | Defect | Round 2 |
|---|---|---|
| 1 | Idea is two ideas | Fixed. Idea line above is now "Let every staff member choose whether admins can see they’re here." |
| 2 | Help text promises only a dot | Fixed. Help text is now exactly "Admins can see when you’re in the portal. A tab left open in the background still counts for up to 10 minutes." (the owner’s ruling replaced Murray’s longer wording, and it also answers Canon #12). |
| 3 | What’s new link lands at the top | Fixed. href is `/portal/account#online`; the section id `online` already existed (`AccountScreen` Section id="online"). Entries test updated. |
| 4 | Save shows nothing | Fixed. A polite live line (`aria-live="polite"`, always mounted) says "Saved. Admins can see you’re online." or "Saved. You’re hidden from admins." Errors keep `role="alert"`. See `switch-saved-on-closeup-*`, `switch-saved-off-closeup-*`, `switch-error-closeup-*`. |
| 5 | "+2" is a dead end | Fixed. "+N" is a 44 x 44 link to `/portal/directory?online=1`, named "See all 8 people online" (the real total; measured in `home-online-8-*`). |
| 6 | No Directory filter | Fixed, with one difference. An admin-only "Online now" checkbox in the filter bar, driven by `?online=1`, hidden when `useOnline()` is null (non-admins also ignore the param). It filters; it does not reorder, because a filtered list has nothing to put first. Empty state: "Nobody else is online right now." |
| 7 | Viewer in own row | Stands, with proof. The live hook never puts the viewer in the set (`onlineIds(state, me.id)`), and the dev preview now drops `p-keisha` the same way. In the 8-online render I added a ninth fixture person so eight *other* people are online: 6 faces, "+2", name "See all 8 people online". |
| 8 | Preview routes 500 | Fixed in cceb78e (`PreviewOnline` client wrapper). Every capture here came from the branch itself, no scratch copy. |

**Canon r1** (Q fails 12, 22, 29, then defects 1 to 9)

| # | Defect | Round 2 |
|---|---|---|
| Q12 / 1 | Help line narrower than the behaviour | Fixed (Murray 2). The 10-minute background grace is stated. |
| Q22 / 2 | Dot not checked on real photos or a phone | Part fixed. No real photos of people were used (consent). Three generated non-person images (light, dark, busy) carry the dot at lg with the real markup; md and sm synthetic. See measurements. |
| Q29 | Real-phone check | Not done. On Dwayne’s release checklist. |
| 3 | Home faces carry no names | Fixed. First name under each face (12 px, subtext, truncates); the link keeps the full name as its accessible name. |
| 4 | Viewer in own row | Stands, with proof (Murray 7). |
| 5 | "+N" order arbitrary | Stated in the spec: name order, and the "+N" link opens the full filtered list, so nobody is unreachable. |
| 6 | Switch below the first 375 screen | Fixed by the deep link (Murray 3). The section did not move. |
| 7 | No switch feedback | Fixed (Murray 4). |
| 8 | Preview routes 500 | Fixed in cceb78e (Murray 8). |
| 9 | `rows: 2` vs one line | Explained. The old measure counted distinct tops of the `li` items that contained links, and the plain-text "+N" item wasn’t one of them in some runs. The measure now counts all `li` tops: 1 row at 375, 768 and 1440, matching the screenshots. |

**Screen-motion r1**

| # | Defect | Round 2 |
|---|---|---|
| 1 | Easing off-token | Fixed. Thumb uses `ease-standard`. Measured `cubic-bezier(0.25, 0.1, 0.25, 1)` on the CSSTransition, 200 ms, property family transform (translate) only. Still `motion-reduce:transition-none`. |
| 2 | No motion evidence | Fixed. `motion-frame-1-0ms`, `-2-70ms`, `-3-140ms` with reduced motion off (thumb x 686, 673.9, 667.2, settling at 666) and `motion-reduced-after-click.png` with reduced motion on (no animation, thumb already at 666). Frames are produced by pausing the transition and stepping `currentTime`, so they are exact. |
| 3 | No Core Web Vitals; 500 routes | Routes fixed. Core Web Vitals stay on the release checklist. |
| 4 | Faces carry no name; "+N" plain | Fixed (Murray 5, Canon 3). |
| 5 | Viewer in row | See Murray 7. |
| 6 | Light initials outline unmeasured | Measured on Home (md face on the page): edge #7c7d8f vs page #f5f5f0 is 3.70:1 (4.05:1 on white). Passes 3:1. The off-white fill vs the page is 1.00:1, which is why the edge exists. |
| 7 | Dot vs navy face 2.96:1 | Stated here: dot vs navy #1a1d4a is 2.96:1, rescued by the white ring (ring vs navy 15.93:1; dot vs ring 5.37:1). Same result on the dark test image. |
| 8 | Below the fold; pending and error not rendered | Below the fold: deep link. Pending (`opacity-60`, disabled) and error rendered: `switch-pending-closeup-*`, `switch-error-closeup-*`. Preview-only `?onlinestate=saved|error|pending` and `?online=off` freeze those states; nothing on production paths reads them. |
| 9 | md and sm synthetic | Still synthetic. The app mounts a dotted avatar only at lg. md and sm reuse the real lg markup with Avatar.tsx’s size tokens. |
| 10 | globals.css says 5.5:1 | Fixed to 5.37:1. |
| 11 | Focus only at 1440 | Fixed. `focus-home-face-*`, `focus-home-more-*`, `focus-directory-toggle-*`, `focus-account-switch-*` at 375 and 1440. All show a 2 px navy ring (the Directory checkbox shows 3 px at 375 and 2 px at 1440, both measured). |

## Round 2 measurements

| Check | Result |
|---|---|
| Home row at 375, 6 faces and "+2" | One line. Right edge of the last item 348 px in a 343 px content box starting at 16 px, so it ends 27 px inside the viewport. No page overflow at 375, 768 or 1440. |
| Face item size | 44 x 58 px (face 40 px plus the name). "+N" 44 x 44. |
| First-name text | 12 px, #555566-family subtext, 6.67:1 on the page. Truncates with an ellipsis: "Oluwaseun" shows as "Oluwa..." (`home-online-longname-*`); Bo, Chloé, Grace, Jordan, Marcus and Odette show whole. |
| Saved line | 14 px, 7.30:1, one line at 375 and 1440, 20 px tall, always reserved so the card doesn’t jump. |
| Error line | 14 px, 10.63:1, two lines at 375 and 1440. |
| Help text | 3 lines at 375 (it was 2), 7.30:1. |
| Switch tap target | 48 x 44. |
| Dot vs ring, all sizes | 5.37:1. |
| Test avatars, dot vs image under it, ring vs image under it | lg light 4.64 / 1.16; lg dark 2.96 / 15.93; lg busy 1.43 / 3.77; md busy 1.64 / 3.28; sm busy 1.65 / 3.25 (md and sm light and dark match lg). On light the dot separates by itself; on dark and busy the ring does. Averaged over the pixels under the dot, so a single gold stripe is locally lower than the average: look at `dot-test-avatars-4x.png`. |

## Renders
New this round, on top of the round 1 names (all re-captured): `home-online-longname-*`, `directory-online-filter-*` (admin filter on), `directory-online-empty-*`, `account-switch-{saved-on,saved-off,error}-*` (full pages at 375, 768, 1440), `switch-{saved-on,saved-off,error,pending}-closeup-{375,1440}`, `motion-frame-{1-0ms,2-70ms,3-140ms}.png`, `motion-reduced-after-click.png`, `focus-{home-face,home-more,directory-toggle,account-switch}-{375,1440}.png`, `dot-test-avatars-4x.png`, and `test-avatars/{light,dark,busy}.svg` (generated shapes, no people). In the preview, `?online=` fakes who is online, so the Directory filter is `?onlineonly=1` there; the real route reads `?online=1`.

Server: `npx next dev --webpack -p 3127`, port free before start, curl 200 on /portal/preview, /portal/preview?online=..., /portal/preview/directory, /portal/preview/directory?online=p-marcus&onlineonly=1 and /portal/preview/account?onlinestate=saved. Stopped after capture. Reproduce: `BASE=http://localhost:3127 node scripts/design-review-online.cjs` (76 shots plus `widow-check.json`, `contrast.json`). The script retries a route that answers 500 "Manifest file is empty", a dev-server race that shows up on the first load of a page.

## Stranded-word and overflow check, round 2
Same rules as before, now 11 screens x 3 widths = 33 runs including the new copy (help text, both saved lines, error, first names, "+N", the filter label and the empty state). Four flags, all the same pre-existing fixture email ("keisha.campbell-richards@example.test" breaking at a hyphen in the Profile card) on the four Account screens at 375. Zero flags on any new copy. No horizontal overflow anywhere.

## Maker’s notes (every new screenshot looked at)
- Home row at 375 is tight but clean: six faces, names under them, "+2" at the right with 27 px to the screen edge. Names are small (12 px) and quiet.
- The Directory toggle shares a line with the Ministry select at 375. It fits, but the select got narrower. The "Online now" label is bold and a bit heavy next to the plain "Ministry" label above it. Not broken; a reviewer may want it stacked under the select at 375.
- With the filter on and nobody online, the page says "Showing 0 people." above the empty state. Both are true and slightly redundant.
- Help text is now 3 lines at 375, so the switch row is taller. The saved line sits under the help text, not next to the switch, so the eye has to travel down. In the off state the track is grey and the thumb left; reads correctly.
- The error state leaves a 20 px empty reserved gap under the help text (the always-mounted live line). Invisible, slightly loose.
- Light initials face (Chloé "CD") on the Home page has a visible thin grey edge; it holds.
- Frame-step: the thumb is clearly mid-travel at 70 ms and nearly home at 140 ms. With reduced motion on, it is already at rest after the click.
- The md and sm rows of `dot-test-avatars-4x.png` are synthetic (the app mounts lg only). My first grid stretched the md and sm cells and floated the dot off the face; I fixed the grid before measuring.

## Known gaps
- Real-phone check and Core Web Vitals are on the release checklist for Dwayne. They are not done here.
- Live Realtime is not in these renders: the online set is faked with `?online=`. Join, untrack after 10 minutes hidden, the failed re-read and RLS are covered by the unit and Postgres tests, not by pictures.
- md and sm dotted avatars are synthetic (the app only mounts lg). The test avatars are generated shapes, not photos of people; no real photo was checked.
- Superseded in round 3: the Directory filter now writes `?online=1` (see Round 3 changes).

## Round 3 changes
Re-captured December 14, 2026 for Design Office round 3. Still not yet reviewed on device: the real-phone check and the real-photo dot check need Dwayne (a consented photo, one iPhone, one Android). Core Web Vitals stay on the release checklist.

**Controller ruling, recorded:** the switch track colour snaps; only the thumb travels. That is by design. The project rule is to animate only `transform` and `opacity`, and a track colour fade would animate `background-color`. Screen-motion r2 defect 3 and Canon N5 are closed on that basis.

**Murray r2**

| # | Defect | Round 3 |
|---|---|---|
| 1 | "Showing 0 people." repeats the empty state | Fixed. The count line is empty (and hidden) while the online-only empty state shows. `directory-online-empty-*`. |
| 2 | Filter not in the address bar | Fixed. Tick calls `router.replace` with `?online=1`, no scroll jump; untick removes it; other params stay. Signed-out redirect keeps `?online=1` in `next`. Measured below. |
| 3 | "Online now" label heavier than "Ministry" | Checked, not a type difference. Computed style is identical: 600 weight, 14 px, #131537 on both, at all three widths (`widow-check.json` structure, `directory-online-*`). A unit test pins the classes. The checkbox looks louder only because the box is filled navy. Left as is; flagged for the reviewer. |

**Canon r2**

| # | Defect | Round 3 |
|---|---|---|
| N1 | First names truncate at 768 and 1440 | Fixed. Item is 44 px on a phone and `md:w-auto md:max-w-24` from 768 up. "Oluwaseun" is 54 px wide and whole at 768 and 1440; at 375 it still truncates (`labelTruncated` true), one row, no overflow. `home-online-longname-*`. |
| N2 | "+N" has no link cue | Fixed. Underlined at rest, offset 4. Focus ring unchanged (2 px navy, 44 x 44). `home-online-8-*`, `focus-home-more-{375,1440}`. |
| N3 | "Showing 0 people." on the empty state | Fixed (Murray 1). |
| N4 | 768 full-page shots show the tab bar floating | Fixed. Every full-page shot now hides all fixed elements at every width, so there are no fixed bars in the full pages. Separate `*-375-viewport-with-tabbar.png` and `*-768-viewport-with-tabbar.png` keep the bar where it sits. Side effect: at 1440 the fixed sidebar is hidden in full pages too. |
| N5 | Track colour snaps while thumb slides | Ruled by design (see controller ruling above). |
| Q22, Q29 | Real photo, real phone | Not done. Needs Dwayne. |

**Screen-motion r2**

| # | Defect | Round 3 |
|---|---|---|
| 1 | "+N" no cue at rest | Fixed (Canon N2). |
| 2 | Motion frames unlabelled | Fixed. Filenames carry time and thumb x: `motion-frame-1-0ms-x686.png`, `-2-70ms-x674.png`, `-3-140ms-x667.png`, `motion-reduced-after-click-0ms-x666.png`. |
| 3 | Track colour snaps | Ruled by design. |
| 4 | Label heavier than "Ministry" | See Murray 3. |

**Code review r2 (Minor)**

| # | Item | Round 3 |
|---|---|---|
| 1 | "Nobody else is online right now." can be false under a search or ministry | Fixed. It shows only with no search and no ministry. Otherwise the Directory's own "Nobody matches that search." state shows (`directory-online-filter-search-*`: typed "Samuel", who isn't online). |
| 2 | `filterCards` called twice | Fixed. The memo returns both lists; one call per pass (unit test). |
| 3 | Preview-only `previewState` in production component | Unchanged, accepted (inert when undefined). |
| 4 | URL and sign-in `next` | Fixed (Murray 2). |
| 5 | Unreviewed body "Untick Online now to see everyone." | Removed. The empty state has no body, so no new copy needs review. The checkbox is directly above it. |
| 6 | Flaky test | Cause found and fixed. See below. |
| 7 | All-spaces first name | Fixed. The label is omitted, no empty box (unit test). |

**Flaky test.** `ShowOnlineSwitch > says so after turning it off, then on`. The saved line renders one pass before the transition's pending flag clears, and the switch is disabled while pending. The test's second click landed in that gap and did nothing. Reproduced 2 in 20 with six busy loops running; 0 in 20 after the test waits for the switch to re-enable. The component is right: a person can't click a disabled switch either.

## Round 3 measurements

| Check | Result |
|---|---|
| Home row, 8 online, 375 | One row. Last item right edge 348 px of 375. No page overflow at 375, 768 or 1440. |
| Face widths, 768 and 1440 | 44 px for short names, 54 px for "Oluwaseun" (whole). At 375 all 44 px; "Oluwaseun" truncated. |
| "+N" | 44 x 44, underlined, ring on focus at 375 and 1440. |
| Directory, filter on, nobody online | Count line empty and hidden; title "Nobody else is online right now."; no body. All three widths. |
| Directory, filter on, search "Samuel" | "Showing 0 people." and "Nobody matches that search." with "Try another name or ministry." All three widths. |
| Directory URL (preview param is `onlineonly`) | Start `?online=...`; tick gives `?online=...&onlineonly=1`; untick gives `?online=...`. Other param kept. Scroll held at 500 before and after tick at 375. |
| Filter labels | "Ministry" and "Online now" both 600, 14 px, #131537. |
| Motion | Thumb x 686, 673.9, 667.2 at 0, 70, 140 ms (settles at 666); reduced motion lands at 666 with no animation. |
| Stranded words | 4 flags, all the same pre-existing fixture email at 375 on Account screens. None on new copy. |

Server: `npx next dev --webpack -p 3127`, port free before start, curl 200 on /portal/preview, /portal/preview?online=..., /portal/preview/directory, /portal/preview/directory?online=p-marcus&onlineonly=1, /portal/preview/account, /portal/preview/account?onlinestate=saved. Stopped after capture. 91 PNGs plus `widow-check.json` and `contrast.json`. Reproduce: `BASE=http://localhost:3127 node scripts/design-review-online.cjs`.

## Maker’s notes, round 3 (every new screenshot looked at)
- Home at 375: six faces, names, underlined "+2" on one line with room. The underline reads as a link at rest. No defect.
- Home at 768 with "Oluwaseun": the name is whole, centred under its face, row still one line.
- Directory empty at 375: one dashed box, no count line above it. Clean. The page below is empty space, which is fine for an empty state.
- Directory filter plus search at 1440: "Showing 0 people." sits above the no-results box, as the ordinary Directory does. Correct, not redundant here because the message is different.
- The "Online now" checkbox still looks louder than the select because of the filled box. Type is identical. Reviewer judgment.
- Full-page shots now have no tab bar or sidebar in them by design; use the viewport shots for the bar.
- One capture quirk: a dev page sometimes loads without hydrating, so the script reloads it before typing the search. No effect on the app.
- Still open: real photo, real phone, Core Web Vitals. Label stays "not yet reviewed on device".

## Q22: dot over a real photo (December 14, 2026)

Photo: a consented portrait of Dwayne Holness (grey seamless backdrop, brown jacket, white shirt), placed in one preview avatar for this check only. The image files sit in `docs/design-review/online/photo-check/`, which is excluded from git so his face never ships in the repo or on a served path. Directory card, `lg` avatar (64 px), dot 12 px with a 2 px white ring, at 1x and 2x.

| Measure | 1x | 2x |
|---|---|---|
| Dot vs its ring (white) | 5.37:1 | 5.37:1 |
| Ring vs photo next to it (12 samples, 2-6 px out) | 1.54 to 10.28:1 | 1.54 to 10.74:1 |
| Dot vs photo next to the ring | 1.54 to 3.49:1 | 1.24 to 3.49:1 |

What it shows: the dot always sits inside its white ring, so the colour right next to it is white at 5.37:1 whatever the photo does. Where the photo is the jacket, the ring stands out at about 10:1. Where it is the light grey backdrop, the ring melts into the backdrop (1.54:1) and the dot reads as a green dot on light grey. At 1x the dot is plainly visible in the card screenshot.

Against the letter of the r2 condition ("ring ≥3:1 against the image") this misses on light backdrops. Against WCAG 1.4.11 (the dot against the colour it touches) it passes. Reviewer to rule.

Side note, not part of this feature: the round avatar crops a tall portrait from the centre, so the top of the head is cut. Staff photos will do the same. A later fix would be `object-position: top` on avatar images.

## Q29: real phone (December 14, 2026)

Device: iPhone (iOS, Safari), Dwayne's own phone, over the office Wi-Fi to the dev preview at 192.168.68.50:3127. Screenshots in `docs/design-review/online/photo-check/` (git-excluded, because Home shows his portrait): `iphone-home.png`, `iphone-directory.png`, `iphone-account-on.png`.

- Home: "Online now" row shows six faces with first names (Bo, Chloé, Grace, Jordan, Marcus, Odette) and an underlined "+2". Fits one line at phone width; nothing truncated.
- Directory: "Online now" checkbox ticked beside the Ministry menu, "Showing 8 people.", Bo Chen's card with the green dot at the bottom right of the initials circle.
- Account: "Online status" card, "Show me as online" switch on, help line in full.

Not supplied: an Android device, and the switch in its off state on the phone. Both are recorded here as missing, not assumed.

Follow-up, same evening: on the first phone pass the switch would not turn off. Cause: the Next.js dev server blocks dev connections from a LAN origin unless `allowedDevOrigins` lists it (log: "Blocked cross-origin request … from 192.168.68.50"). This is a dev-server guard only; production builds don't have it. With the address allowed locally (not committed), the switch turned off on the iPhone and showed "Saved. You’re hidden from admins." (`iphone-account-off.png`).

Canon r4 (`docs/design-office/reviews/online-canon-r4.md`): Q22 PASS WITH NOTE, Q29 PASS WITH NOTE, overall SHIP. Shell follow-ups logged, not part of this feature: N6 tab bar into the rounded screen corners (safe-area padding), N7 avatar crops the top of the head (`object-position`).
