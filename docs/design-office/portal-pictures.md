# Design Office evidence pack: KCLC staff portal, profile pictures (plus `/events` and the admin digest page)

Status: Not yet reviewed by the Design Office. First built at HEAD 27b542a; after a pre-review fix wave and a code-review round on that wave, every capture and measurement below is from HEAD d664cea on branch feat/staff-portal-phase-2 (local, not pushed), on a production build. The maker doesn't judge or approve. "Pre-review fix wave" and "Review round 1 fixes" list what the maker fixed before Design Office review and the commit for each; "Maker's notes" marks every defect as fixed or left for the reviewers.

## Piece
Three things in one round:
1. **Profile pictures** across the portal: the picture editor and crop step on My account, the admin editor on a person's page, and faces (or initials) in the directory, the forum list and threads, and the admin People list, which now stacks into cards below the `xl` breakpoint (1280px).
2. **The public `/events` page**, fed by the staff calendar's public events. Excluded from the Phase 2 SHIP because it didn't exist then.
3. **The admin digest page** (`/portal/admin/digest`): send control, test-mode banner, unfinished-run warning and the email preview. Also excluded from the Phase 2 SHIP.
4. **Follow Kingsway**, added to this round: a row of three icon links (Instagram, Facebook, YouTube) in the portal shell, under the desktop sidebar's sections and in the phone's More sheet. Spec `docs/superpowers/specs/2026-12-14-portal-social-links-design.md`, approved by Dwayne on December 14, 2026. Built in cb0dd40 from another session; the review-round fixes to it are in d664cea.

Daily-use tool screens and one public listing page. Not a campaign.

## One-page brief
About 60 approved KCLC staff use the portal. Plenty of them know each other only by name. Pictures exist **so staff can put faces to names**, and they're optional: nobody is asked twice, and anyone without one gets a neat initials circle so every list still lines up. A person adds their own on My account; an admin at aal2 can add or remove anyone's (the media team can upload headshots for people who never get round to it). The browser crops to a square and re-encodes to 512 × 512, which drops EXIF and GPS. Pictures are private to approved staff, served through one-hour signed links; a link that expires on an open page falls back to initials. Suspended people's pictures are never served. Former members show as "A former member" with a plain grey circle, no initials and no colour.

Rules the screens must carry: the policy line "A profile picture is a clear photo of you. No children, no group shots, no logos. Admins can remove a picture that doesn't fit." on My account; no pictures on the public site or in the digest email (non-goal in the spec).

Source: `docs/superpowers/specs/2026-12-14-profile-pictures-design.md` and `docs/superpowers/plans/2026-12-14-profile-pictures.md`.

## Idea, ingredients and touchpoint map
No new idea. The round carries Phase 1's passed idea sentence, quoted from `portal-launch-final.md` as Phase 2 did:

**Frame every staff task with the month's theme, so planning reads as part of the year Kingsway set together.**

Pictures add one supporting ingredient under it: a face (or the person's initials in a fixed KCLC colour pair) next to every name a staff member looks up. It serves "the year Kingsway set together" by making "together" mean people you recognize. It doesn't carry the theme line itself, and the maker didn't add one anywhere.

| Touchpoint | How it carries the idea, or why it doesn't | Render |
|---|---|---|
| Directory | The theme line already sits under the h1 (Phase 1); faces sit on every card, 64px, and are the main point of the feature | `preview-directory-390.png` |
| Forum list | Theme line under "Forum" (Phase 2); a 32px face or initials beside each thread, the grey circle for a former member | `preview-forum-390.png` |
| Forum thread | No theme line (Phase 2 made the same call: the thread is a conversation, the list carries the theme). 40px faces on the post and each reply | `preview-forum-thread-as-admin-390.png` |
| My account, picture editor | No theme: a settings page (Phase 2 call). 96px picture or initials with a gold ring, the policy line, Add/Replace/Remove | `preview-account-avatar-none-390-fold.png`, `preview-account-390-fold.png` |
| Crop step | No theme, on purpose: a focused tool in a modal. Gold top rule and the gold crop circle carry the brand | `state-crop-open-390-fold.png` |
| Admin person page | No theme (admin frame, like offboarding). 64px face in the page header plus the 96px editor | `preview-admin-person-*-fold.png` |
| Admin People list | No theme (admin). 32px face per row; stacked cards below 1280px | `preview-admin-people-390-fold.png`, `-1440-fold.png` |
| Admin digest page | No theme on the page; the email it previews carries "March theme: Life Management" under its h1 (Phase 2) | `preview-admin-digest-390.png` |
| Follow Kingsway (shell) | No theme line: it's shell furniture, like Sign out. Small-caps "Follow Kingsway" label, three 20px icons in 44px targets; white at 70% on navy in the sidebar (gold on hover, gold ring on focus), navy in the white More sheet (navy ring) | `social-shell-1440-fold.png`, `social-more-390-open.png`, `social-short-1440x600-*.png` |
| `/events` (public) | Public site, not the portal: no staff theme line and no pictures, by the spec's non-goal. It uses the public site's PageHero and month headings with the gold rule | `events-filled-1440.png`, `events-empty-390.png` |

## Palette and type tokens
Unchanged from Phase 2 (see `portal-phase-2.md`): navy #131537, navy-light #1A1D4A, burgundy #6B2640, gold #E8B820, offwhite #F5F5F0, subtext #555566, silver #CCCCCC; Georgia for display, Carlito/Calibri for body.

New for pictures (`src/lib/portal/avatars/initials.ts`, `src/components/portal/Avatar.tsx`):

| Token | Value | Use |
|---|---|---|
| Initials pair 1 | white on navy | initials circle, picked by a hash of the name |
| Initials pair 2 | white on burgundy | " |
| Initials pair 3 | navy on gold | " |
| Initials pair 4 | burgundy on offwhite | " |
| Initials pair 5 | gold on navy-light | " |
| Avatar sizes | lg 64px (text-xl), md 40px (text-sm), sm 32px (text-xs) | directory card and person header; forum thread; forum list and People |
| Editor circle | 96px, `ring-2 ring-gold/60`, initials text-3xl (30px) | My account and the admin person page |
| Circle edge | 1px `border-line` (#7C7D8F): 4.05:1 on white, 3.7:1 on off-white | every initials circle, the 96px editor circle included (was a `ring-navy/10` hairline) |
| Former member | silver #CCCCCC circle, no text, aria-hidden | forum author with no readable profile |
| Crop stage shade | navy at 55% outside the circle, 2px gold circle | crop dialog canvas |
| Crop dialog | white, `border-t-4 border-gold`, backdrop navy/90 with blur | crop dialog |

## Routes and screenshots
Folder: `docs/screenshots/portal/pictures/` (gitignored, like `phase-2/`). Each route has four files: `<slug>-390.png` (full page), `<slug>-390-fold.png` (390x844), `<slug>-1440.png` (full page), `<slug>-1440-fold.png` (1440x900). People also has `admin-people-1280*` and `admin-people-1300*` (full page and 1280x900 / 1300x900 fold). **84 PNG files**, all from HEAD d664cea: 72 from `capture.mjs` on the harness, 4 (`events-empty-*`) from `capture.mjs` on the real production build, and 8 from a supplementary pass on the harness (see "Follow Kingsway and the meta line, measured"): `social-shell-1440-fold`, `social-shell-1440-focus` (Instagram focused), `social-short-1440x600-top`, `social-short-1440x600-bottom-focus` (Sign out focused, sidebar scrolled), `social-more-390-open`, `social-more-390-focus` (YouTube focused), and `meta-channel-focus-390` / `-1440` (an Updates post's channel link focused inside the meta line).

### How the captures were made: production build, proven harness
Phase 2's method, unchanged:
1. `git archive HEAD` into a scratch folder outside the repo (`$SCRATCH/harness`, and a second untouched copy `$SCRATCH/pristine` for the diff), with `.env.local` and a `cp -cR` clone of node_modules. `.env.local` holds no Supabase variables at all, so nothing in either build can reach the live Supabase project.
2. In the harness, deleted the 22 `if (process.env.NODE_ENV === "production") notFound();` lines from the preview pages and set `nodeEnv: "development"` in `src/proxy.ts`. Plus two **harness-only fixture stubs**, declared here:
   - `src/lib/events/public.ts`: `previewFixturesEnabled()` returns `process.env.PORTAL_PREVIEW_FIXTURES === "1"` instead of also requiring `NODE_ENV === "development"`. That turns on the product's own dev fixture rows (`src/lib/events/fixtures.ts`, five invented events dated from today) in a production build started with `PORTAL_PREVIEW_FIXTURES=1`. Nothing else in `/events` changes.
   - `src/app/portal/preview/forum/fixtures.ts`: dropped the line `[id(955), "Marcus Vance"],` from the preview cast, so that author's thread and removed reply render through the real former-member path ("A former member", grey circle). The forum fixtures have no former-member author otherwise.
3. `PORTAL_PREVIEW_FIXTURES=1 npm run build` (exit 0) and `next start -p 3231` in the harness. The real repo's `npm run build` (exit 0, working tree `src/` identical to HEAD) was served the same way on the same port for the comparison and for the empty `/events`.

`diff -r $SCRATCH/pristine/src $SCRATCH/harness/src`: 27 changed lines across 25 files, and nothing else: the 22 guard lines (one each in `account`, `admin/digest`, `admin/ministries`, `admin/offboard`, `admin/people`, `admin/person`, `calendar/event`, `calendar/new`, `calendar`, `directory`, `files/folder`, `files`, `forum/new`, `forum`, `forum/thread`, `ministries`, the preview root, `pending`, `plans`, `sign-in`, `updates/new`, `updates`), and:

```
src/app/portal/preview/forum/fixtures.ts
<   [id(955), "Marcus Vance"],
src/lib/events/public.ts
<   return process.env.NODE_ENV === "development" && process.env.PORTAL_PREVIEW_FIXTURES === "1";
>   return process.env.PORTAL_PREVIEW_FIXTURES === "1";
src/proxy.ts
<   const base = { path: pathname, search, today: torontoDate(nowMs), nowMs, nodeEnv: process.env.NODE_ENV };
>   const base = { path: pathname, search, today: torontoDate(nowMs), nowMs, nodeEnv: "development" };
```

Outside `src/`, the harness and pristine trees differ only by `.env.local`, `node_modules` and build output. Both trees hold 513 files under `src/`, the same as `git ls-files src` (507 before the fix wave, plus the People preview's new `fixtures.ts` and its test, plus `src/lib/social.tsx`, `FollowKingsway.tsx` and their tests from cb0dd40).

**Proof the harness renders what the real build renders:** `portal-phase-2-tools/realroutes.mjs` on each build (`/portal/sign-in`, `/portal/sign-up`, `/portal/forgot`, `/portal/pending` which redirects to `/portal/sign-in?error=1`, and a 404 page, at 390 and 1440), then `portal-phase-2-tools/diff.py`: **8 of 10 pixel-identical** (rerun at d664cea). The other two are the 404 page at 0.00% (1440) and 0.01% (390), confined to a 14x10px box: the public site's live "Next service in" countdown ticking between runs. The same two diffs, in the same place, as Phase 2 and the first build of this pack. On the real build `/portal/preview/forum` and `/portal/preview/admin/person` answer 307; on the harness 200.

**Which build each capture comes from:** every portal capture and `events-filled-*` from the harness; `events-empty-*` from the real build, where `/events` has no Supabase env and so renders the empty state through the product's own path (`loadPublicEvents` returns `[]` and logs a notice). The real build's `/events` is the unmodified product.

Capture settle: networkidle (30s cap), `document.fonts.ready`, 900ms. Every route settled on networkidle this round. The crop dialog captures wait for `dialog[open]`, then 500ms.

| Brief item | Route | Files (slug) |
|---|---|---|
| Account, no picture | `/portal/preview/account?avatar=none` | `preview-account-avatar-none` |
| Account, with a picture | `/portal/preview/account` | `preview-account` |
| Account, crop open | `/portal/preview/account?state=crop` | `state-crop-open` |
| Person page, picture | `/portal/preview/admin/person` | `preview-admin-person` |
| Person page, none | `/portal/preview/admin/person?state=none` | `preview-admin-person-state-none` |
| Person page, broken (stored, link didn't sign) | `/portal/preview/admin/person?state=broken` | `preview-admin-person-state-broken` |
| Person page, missing person | `/portal/preview/admin/person?state=missing` | `preview-admin-person-state-missing` |
| Directory, pictures and initials | `/portal/preview/directory` | `preview-directory` |
| Forum list, mix plus a former member (stub) | `/portal/preview/forum` | `preview-forum` |
| Thread, mix | `/portal/preview/forum/thread` | `preview-forum-thread` |
| Thread as admin, former member's removed reply (stub) | `/portal/preview/forum/thread?as=admin` | `preview-forum-thread-as-admin` |
| Admin People, stacked below xl | `/portal/preview/admin/people` (390, 1440) | `preview-admin-people` |
| Admin People, the squeeze | same, at 1280 and 1300 | `admin-people-1280`, `admin-people-1300` |
| `/events`, filled (harness stub) | `/events` | `events-filled` |
| `/events`, empty (real build) | `/events` | `events-empty` |
| Admin digest, default (send) | `/portal/preview/admin/digest` | `preview-admin-digest` |
| Admin digest, test-mode banner | `/portal/preview/admin/digest?state=test` | `preview-admin-digest-state-test` |
| Admin digest, unfinished-run warning | `/portal/preview/admin/digest?state=unfinished` | `preview-admin-digest-state-unfinished` |
| Admin digest, staff view of the email (extra) | `/portal/preview/admin/digest?as=staff` | `preview-admin-digest-as-staff` |

The fixtures don't allow the test banner and the unfinished warning together (the preview takes one `state`), so they're captured separately. Other digest states (`off`, `done`, `aal1`, `empty`) exist and weren't captured.

Not captured, and why:

| Item | Reason |
|---|---|
| Faces in the approvals queue and the offboarding header (both in the spec) | Not in this round's brief. Approvals has no preview route; the offboard preview exists (`/portal/preview/admin/offboard`) and can be added |
| The crop step on the admin person page | It's the same `AvatarCropDialog` with the title "Crop Jordan Clarke's picture"; only My account has a `?state=crop` preview |
| A real photo of a person | By design: see Photo consent |

## Measurements
Method: `docs/design-office/portal-pictures-tools/capture.mjs`. Its MEASURE is Phase 2's (overflow, clipped text, widows, strands, tap targets, worst contrast), with two additions to the strands check: a wrapped line that **starts** on "·" (canon r2's "meta dots") and a clock time split from AM/PM. New: an AVATARS pass (every initials circle's text against its fill, and its fill against the surface around it) and the digest page's email iframe measured with the same function. Narrow is 390, wide is 1440; People also at 1280 and 1300. 38 renders measured: 0 failures.

| Route | scrollWidth/innerWidth 390 | 1440 | Clipped (390 / 1440) | Widows, headings and buttons | Widows, paragraphs | Strands (390 / 1440) | Smallest tap target under 44px (non-inline) | Worst text contrast |
|---|---|---|---|---|---|---|---|---|
| Account, no picture | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none (see note 1) | 7.3 / 7.3 |
| Account, with a picture | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none (note 1) | 7.3 / 7.3 |
| Crop dialog open | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none (note 1) | 7.3 / 7.3 |
| Person, picture | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none (note 1) | 7.3 / 7.3 |
| Person, none | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none (note 1) | 7.3 / 7.3 |
| Person, broken | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none (note 1) | 7.3 / 7.3 |
| Person, missing | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| Directory | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| Forum list | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 6.67 / 6.67 |
| Thread | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 (was 2 / 0) | none | 7.3 / 7.3 |
| Thread as admin | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 (was 2 / 0) | none | 6.67 / 6.67 |
| People | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 (was 0 / 6) | 0 / 0 | 0 / 0 | none (was 40.1x44 "Picture") | 4.68 / 4.68 (disabled Save) |
| People 1280 / 1300 | 1280 / 1280 | 1300 / 1300 | 0 / 0 | 0 / 0 (was 6 / 6) | 0 / 0 (was 1 / 1) | 0 / 0 | none | 4.68 / 4.68 |
| Digest, send | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| Digest, test | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| Digest, unfinished | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| Digest, as staff | 390 / 390 | 1440 / 1440 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none | 7.3 / 7.3 |
| Digest email inside the iframe (308px / 1022px wide) | 308 / 308 | 1022 / 1022 | 0 / 0 | 0 / 0 | 3 / 3 (was 4 / 3) | 0 / 0 (was 1 / 0) | none | 7.3 / 7.3 |
| `/events` filled (harness) | 390 / 390 | 1440 / 1440 | 9 / 9 (note 2) | 0 / 0 | 0 / 0 | 0 / 0 | public chrome only (note 3) | 6.67 in the list (note 2) |
| `/events` empty (real build) | 390 / 390 | 1440 / 1440 | 9 / 9 (note 2) | 0 / 0 | 0 / 0 | 0 / 0 | public chrome only (note 3) | 6.67 in the list (note 2) |

In one line each (d664cea, unchanged from 2ce9497):
- **Overflow:** none, on any route at any width, the email iframe included.
- **Clipped text:** none in the portal. `/events` reports 9, all the collapsed "Next Service in" countdown (note 2).
- **Widows, headings and buttons:** none anywhere. "Reset two-step sign-in" stays on one line in every People row.
- **Widows, paragraphs:** none in the portal. The digest email's 3 at each width are the label lines Phase 2 accepted ("Church-wide", "Youth", "Ideas"); the theme line now holds `Life&nbsp;Management` together.
- **Strands:** none. The thread meta lines no longer start or end on "·", and the digest keeps `7:00&nbsp;AM` together. An intermediate fix (7aa433c) moved each dot to the end of the part before it; the recapture flagged the thread lines as ending on "·", so a342581 replaced it (see the fix wave). Review round 1 made each dot a real `aria-hidden` node (ef68572), marked as clip-ok decoration for the measure (032007c).
- **Contrast:** no failure. Worst pair on the worst frame (People) is still the disabled "Save" at 4.68:1. Everything else is subtext on white or off-white, 6.67 to 7.3.

People, from a supplementary pass on the same harness (`$SCRATCH/m/extra.mjs`, not part of the tools):

| Width | Rows (shortest to tallest) | "Picture" link | Two-step date and Save | Avatar centre vs first line of the name | Grace's role title |
|---|---|---|---|---|---|
| 390 (cards) | 389 to 573px | 44.0x44.0 | side by side | 1px | one line |
| 1280 | 109 to 225px (was about 235) | 44.0x44.0 | Save under the date | 1px | "Children's Ministry / Coordinator and / Curriculum Lead" |
| 1300 | 109 to 225px | 44.0x44.0 | Save under the date | 1px | same as 1280 |
| 1440 | 109 to 225px | 44.0x44.0 | Save under the date | 1px | "Children's Ministry Coordinator / and Curriculum Lead" |

The tallest table row is now set by the Account column's four stacked 44px controls (Picture, Suspend, Offboard, Reset), not by the wrapped button.

Admin sub-navigation, same pass: at 390, two rows ("Approvals, People, Ministries, Folders" and "Key dates, Digest, Audit log"); at 1280, 1300 and 1440, one row with an even 20px between every pair of words. Smallest link 51.3x44.

Notes:
1. Every editor screen lists the hidden file input (`sr-only`, 1x1, `tabIndex=-1`, `aria-label="Choose a photo"`). It's opened by the "Add a picture" / "Replace picture" button and can't take focus, so it isn't a tap target. Exempt.
2. `/events` clipped text and the 1:1 "contrast" are the public header's "Next Service in" countdown bar, collapsed to `max-height: 0; opacity: 0` until the page scrolls. The measure only checks an element's own visibility, not a parent at opacity 0. A separate pass over the events section alone (the month headings and list, `$SCRATCH/events-check.mjs`) found worst contrast 6.67:1 ("Main church area" and "Online", subtext 14px on off-white), 4 months and 29 occurrences in the 90-day window, and no links in the list. The hero h1 sits on a photo, so its contrast isn't computable this way; it's white with a navy overlay, the same PageHero every public page uses.
3. `/events` under-44 targets are all shared public-site chrome, the same on every public page: the header's top-bar links (17px tall), the footer's quick links and contact links (17px), "Open menu" 40x40, "Give Now" 104x40, the newsletter field and Subscribe at 42px. The empty state's one link, "Join us on Sunday.", is inline in its sentence (136x22) and counted as running text. None of this is new in the `/events` change.

### Follow Kingsway and the meta line, measured
Supplementary pass on the same harness (`$SCRATCH/m/social.mjs`, not part of the tools):

| Check | 390 | 1440 x 900 | 1440 x 600 |
|---|---|---|---|
| Where the row is | More sheet, under Admin, above the tab bar | Sidebar, under the sections, above My account and Sign out | Same; sidebar scrolls |
| Link size | 44x44 each | 44x44 each, first at 8px from the sidebar's edge (the row is pulled 12px left so the icons line up with the label) | same |
| Focus ring | navy 2px, offset -4px (inside the target, on white) | gold 2px, offset 2px, on navy | same |
| List name (screen readers) | "Follow Kingsway", from the label via `aria-labelledby` | same | same |
| Sidebar height | n/a | 900 of 900: fits exactly, no scroll | 670 in a 600px window: scrolls 70px |
| Sign out, scrolled into view and focused | n/a | n/a | 24px clear of the sidebar's bottom edge, ring whole; no sideways scroll |

Meta line (forum list, thread, Updates posts):
- The dot glyph sits 7px from the part's text at every width (14px type, 1.25em dot box).
- Dots clipped at a line start: 6 on the thread and 10 on the forum list at 390; 5 (390) and 4 (1440) on Updates. No line starts or ends on a visible dot.
- An Updates post's channel link ("Youth") is the only link inside a meta line. Focused, its 2px ring at 2px offset sits fully inside the clip box at both widths (`meta-channel-focus-*.png`).

Broken-picture note (person page): `role="status"`, present but empty and `display: none` until the picture fails, then "Their picture is saved but couldn’t load. Try refreshing, or replace it." The picture column is 192px at 1440 (310 at 390) whether the note shows or not.

### The initials pairs, measured (rendered colours, not the token table)
| Pair | Where seen | Text on fill | Fill against what's behind it | 1px edge against what's behind it |
|---|---|---|---|---|
| white on navy | directory 64, People 32 | 17.65:1 | 17.65:1 on white | 4.05:1 |
| white on burgundy | directory 64, People 32 | 10.63:1 | 10.63:1 on white | 4.05:1 |
| navy on gold | My account editor 96 ("KC") | 9.5:1 | 1.86:1 on the white card | 4.05:1 (the gold/60 ring still sits outside it) |
| burgundy on offwhite | directory 64, thread 40, People 32, forum list 32 ("TO", "CD") | 9.72:1 | 1.09:1 on white cards | 4.05:1 |
| gold on navy-light | person header 64 and editor 96 ("JC"), thread 40, People 32 | 8.58:1 | 14.56 to 15.93:1 | 4.05:1 on white, 3.7:1 on the off-white page |
| former member (silver, no text) | forum list 32, thread 40 | n/a | 1.61:1 on white | none (no edge; it carries no initials) |

Every text pair passes AA at its size, the smallest being 12px (`text-xs`) in the 32px circles. The maker kept all five pairs and edged every initials circle instead of dropping the off-white one: the edge also covers gold (1.86:1), which dropping off-white wouldn't. The edge column comes from the supplementary pass; the capture tool's AVATARS pass still reports fill against surface only.

### Keyboard walks
`docs/design-office/portal-pictures-tools/keywalk.mjs`; the per-stop measure is Phase 2's `keywalk.mjs` STOP, unchanged.

Person page, Tab from load until focus leaves the document:

| Route | Width | Stops | Left the document (no trap) | Without indicator | Lowest ring contrast | Least clearance above the tab bar (390) / viewport bottom (1440) |
|---|---|---|---|---|---|---|
| person (picture) | 390 / 1440 | 18 / 25 | yes / yes | 0 / 0 | 9.5:1 | 46 / 24 px |
| person `?state=none` | 390 / 1440 | 17 / 24 | yes / yes | 0 / 0 | 9.5:1 | 46 / 24 px |
| person `?state=broken` | 390 / 1440 | 18 / 25 | yes / yes | 0 / 0 | 9.5:1 | 16 / 24 px |
| person `?state=missing` | 390 / 1440 | 16 / 23 | yes / yes | 0 / 0 | 9.5:1 | 422 / 24 px |

At 1440 each walk has 3 more stops than at 2ce9497: the Follow Kingsway links in the sidebar. At 390 they sit in the closed More sheet, so the count is unchanged. The 390 clearance on the picture and no-picture states moved from 54 to 46px with round 1's fixed-width picture column; nothing sits under the tab bar.

No stop hidden under the tab bar. The only focused element under 44px is "Skip to content" (100x24, Phase 1 code, visible only on focus).

Remove-confirm loop, both widths, same result: Enter on "Remove picture" opens "Remove Jordan Clarke's picture?" with focus on "Keep it"; Enter on "Keep it" returns focus to "Remove picture"; "Yes, remove" leaves focus on "Add a picture" and the status line reads "Picture removed." (`keywalk.mjs` now reads every `role="status"` region, since the editor keeps a second, usually empty one for the broken-picture note; reading only the first returned "".) The buttons carry " for Jordan Clarke" as screen-reader text.

Crop dialog (`/portal/preview/account?state=crop`), both widths, same result:
- On open, focus lands on the photo stage (`role="group"`, "Photo position"), navy 2px ring, offset 2px, 17.65:1. Stage 310x310 at 390, 320x320 at 1440.
- ArrowLeft moves the photo; Shift+ArrowRight moves it further. At 100% zoom only left and right can move (the crop is the full short side of the 4:3 stand-in); after zooming, ArrowUp moves it too.
- Tab order: stage, Zoom slider (310 or 392 x 44), Cancel (72x44), Save picture (103x44), then the browser's own chrome, then back to the stage. Focus never reaches the page behind (native modal `<dialog>`).
- Zoom slider by keyboard: six ArrowRight presses, 100% to 130%, announced through `aria-valuetext`.
- Escape closes the dialog and returns focus to the button that opened it ("Replace picture").
- The dialog fits: 358x610 at 390 (top 117) and 448x628 at 1440, no internal scroll at either.

Raw: `docs/screenshots/portal/pictures-keywalk.json`. Measurements: `docs/screenshots/portal/pictures-measure-harness.json`, `pictures-measure-real.json`.

Run at d664cea for review round 1: `npm test` (171 files, 1,916 tests; one known-flaky pglite test, `digest.test.ts`, timed out under load and passed 8 of 8 when rerun alone), `npx tsc --noEmit` (exit 0), `npm run build` (exit 0), eslint on every file changed since cb0dd40 (clean; the repo-wide run still reports 17 errors in untouched files) and the e2e overflow suite (`E2E_PORT=3177 npx playwright test --project=overflow`, 160 passed, including the new 1440x600 sidebar case). Not run: Lighthouse.

## Maker's notes (defects seen at 27b542a, and what happened to each)
1. **Fixed (53f9a79).** People "Picture" link was 40.1x44, under 44 wide, on every row at every width. Now 44x44.
2. **Fixed (7aa433c, a342581, then ef68572 and 032007c in review round 1).** Thread meta lines started on "·" at 390 ("· December 11, 2026 · Edited", Keisha's "· December 13, 2026"). Each dot is now a real `aria-hidden` node opening its part, clipped at a line start, so no line starts or ends on one and screen readers don't read it. The forum list and the Updates post meta use the same component.
3. **Fixed (6118653).** Digest email split "7:00 / AM" in the 308px iframe. Times keep their AM or PM with a no-break space in the HTML; the plain text is unchanged.
4. **Fixed (53f9a79).** "Reset two-step sign-in" broke at its hyphen in every People row from 1280 up. Admin action buttons now keep their label on one line; rows went from about 235px to 225px.
5. **Fixed (53f9a79, 2ce9497).** People at 1280 vs 1300: the two-step date and Save now stack the same way at every table width; "Lead" no longer strands (balanced role titles); avatars line up with the name's first line. The fix exposed a date split in the self row at 1280 ("December 28, / 2026"), held together in 2ce9497.
6. **Fixed (a1dc342).** Admin sub-nav at 390 had "Audit log" alone on a third row, and wide gaps were uneven. Two rows of four at 390; an even 20px from sm up; every link still at least 44px.
7. **Fixed (d2beb91).** Broken picture state said nothing. The editor now says "Their picture is saved but couldn't load. Try refreshing, or replace it." (admin) or "Your picture ..." (My account) under the circle.
8. **Fixed (d2beb91).** Off-white initials on white cards (1.09:1). Every initials circle now has a 1px `line` edge at 4.05:1; all five pairs kept.
9. **Fixed (d2beb91).** The account editor's gold circle (1.86:1) has the same 4.05:1 edge inside its gold ring.
10. **Fixed (b130f2c).** Fixture inconsistency: Jordan Clarke is approved in the People preview now, matching every other preview, and Nia Thompson is the suspended row. A test keeps the two previews in agreement.
11. **Fixed (6118653).** Digest greeting used the full name. This wasn't fixture-only: the live digest takes `profiles.full_name`. It now greets by the first word, and "Hi there," for a blank name.
12. **Left for review.** The admin editor shows no policy line. Nothing on the admin side mentions the person's OK.
13. **Left for review.** `/events` countdown bar uses `transition-all` (public-site `Navigation.tsx`, against the repo rule). Pre-existing, not part of this change.

Also left for review, not a numbered note: the `/events` hero photo (see Photo consent). Seen during the recapture and not fixed: at 1280 and 1300, "Grace Adeyemi-Williamson" breaks at its own hyphen in the People name cell.

## Pre-review fix wave
Fixes made after the first build and before any Design Office review, at Dwayne's request. Items 7 to 11 were built test first.

| # | Fix | Commit |
|---|---|---|
| 1 | People "Picture" link 44px wide | 53f9a79 |
| 2 | Meta dots never start or end a line: first glued to the part before (forum list, thread, Updates), then drawn by CSS and clipped at a line start after the recapture caught lines ending on "·" | 7aa433c, a342581 |
| 3 | Digest clock times keep AM or PM (`&nbsp;` in HTML; plain text unchanged) | 6118653 |
| 4 | "Reset two-step sign-in" on one line (admin action buttons nowrap) | 53f9a79 |
| 5 | People squeeze: balanced role titles, avatars on the first line, one two-step layout from 1280 up; date held together | 53f9a79, 2ce9497 |
| 6 | Admin sub-nav: two rows of four at 390, even 20px gaps wide (round 1's fix was a0bdd2e) | a1dc342, 81aba23 (comment wording for the curly-apostrophe check) |
| 7 | Broken-picture line under the circle, own and admin copy | d2beb91 |
| 8 | 1px `line` edge on every initials circle; all five pairs kept | d2beb91 |
| 9 | Directory and People previews agree on Jordan Clarke; Nia Thompson is the suspended row | b130f2c |
| 10 | Digest greets by first name, "Hi there," when blank (the live digest, not just the fixture) | 6118653, 273386b |
| 11 | Digest theme's last two words joined | 6118653 |

426eb8a (the social links spec) and cb0dd40 (the Follow Kingsway build) landed on the branch from another session. They weren't part of the fix wave; Follow Kingsway joined this pack in review round 1.

## Review round 1 fixes
A code review of the fix wave (`.superpowers/sdd/2026-12-14-profile-pictures/fix-wave-review.md`, I1 and M1 to M8) and of the social links (`social-links-review.md`, minors 1 to 3). Built test first; every commit runs on top of cb0dd40.

| Item | Fix | Commit |
|---|---|---|
| I1 | Meta dots are real `<span aria-hidden="true">` nodes, not `::before` content, so screen readers skip them and copy-paste keeps the words apart. No line starts or ends on a dot | ef68572 |
| M4 | More clearance at the clip edge: 1.25em dot box, row pulled back 1.25em, glyph 7px from the text. **Deviation:** the review said no meta part is a link and suggested dropping the left padding; an Updates post's channel is a link, so, per the review's own caveat, the 4px padding stays for its focus ring and the dot box moved further out instead | ef68572 |
| M5 | Logical pull (`-ms-[1.25em]`), so the clip also works right to left | ef68572 |
| (found in the recapture) | The new dot nodes are text the overflow guard can see, and it reported them as clipped. They now carry `data-clip-ok`, the repo's marker for decoration cut off on purpose (as on ThemeCard) | 032007c |
| M1 | Digest greeting skips a leading honorific when another word follows (Pastor, Rev, Reverend, Elder, Deacon, Deaconess, Minister, Bishop, Apostle, Evangelist, Dr, Mr, Mrs, Ms, Miss, Sister, Brother, Sis, Bro, with or without a dot); a first word ending in a comma gives "Hi there,"; format characters (`\p{Cf}`) are stripped from the name | 9137322 |
| M2 | The theme's last-pair join trims first, so a trailing space can't skip it | 9137322 |
| M3 | Tests: escaped greeting (`&lt;b&gt;`, `D&#39;Arcy`), "Rest & Renewal" gives `&amp;&nbsp;` and never `&amp;nbsp;`, trailing space, every honorific | 9137322 |
| M7 | The broken-picture note is a `role="status"` region, rendered from the start and filled when the picture fails, so it's announced | cf10ef3 |
| M8 | The picture column is always `sm:w-48`, so nothing shifts when the note appears. Visible change: with a working picture the column is now 192px wide at sm and up (it used to hug the 96px circle) | cf10ef3 |
| Social 1 | The More-sheet test tells social links apart by accessible name ("Kingsway on ..."), not by `target` | d664cea |
| Social 2 | The icon list is named "Follow Kingsway" through `aria-labelledby` on the label (`useId`, unique per copy) | d664cea |
| Social 3 | The desktop sidebar scrolls (`overflow-y-auto`) on short windows. Its 20px side and 24px top and bottom padding keep the gold ring inside the scroll box. The e2e overflow suite gained a 1440x600 case (home and forum as admin): the sidebar must scroll, never sideways, Sign out must come fully into view, and every link's ring must fit. Without the fix the case fails with Sign out below the fold | d664cea |

The e2e clip guard changed with Social 3: a box that scrolls vertically now only counts as clipping sideways, since text below its fold is a scroll away. Its self-test covers both sides of that rule.

Left, as ruled: M6 (MetaLine tests assert classes; the captures and the e2e suite cover layout) and the test and fixture nits.

## Facts and sources
- Follow Kingsway: `docs/superpowers/specs/2026-12-14-portal-social-links-design.md` (approved by Dwayne, December 14, 2026); links and icons in `src/lib/social.tsx` (shared with the public footer), the row in `src/components/portal/FollowKingsway.tsx`.
- Intent, goals, non-goals and policy line: `docs/superpowers/specs/2026-12-14-profile-pictures-design.md` (Dwayne picked approach A plus the admin upload, December 14, 2026).
- Build tasks: `docs/superpowers/plans/2026-12-14-profile-pictures.md`.
- Copy: `src/lib/portal/avatars/copy.ts`, `src/components/portal/account/AvatarEditor.tsx` (policy and formats lines), `AvatarCropDialog.tsx` (crop hint).
- Initials pairs and hash: `src/lib/portal/avatars/initials.ts`. Former member: `src/lib/portal/forum/view.ts` ("A former member").
- `/events`: `src/app/events/page.tsx`, `src/lib/events/public.ts` (90-day window, empty on missing env, dev fixtures), `src/lib/events/fixtures.ts`.
- Digest page: `src/components/portal/admin/DigestPreview.tsx`, fixtures `src/app/portal/preview/admin/digest/fixtures.ts` (week of March 15, 2027; test address dwayne@example.org).
- All names, emails, phone numbers, events and threads in the portal captures are invented fixtures (example.test and example.org addresses). The `/events` filled rows are invented; one summary names "Keisha and the outreach team" from the fixture.

## Photo consent
- **Fixture pictures are not people.** The preview pictures are abstract SVG shapes in KCLC colours (`public/portal-preview/avatars/arches.svg`, `rays.svg`, `weave.svg`, `dots.svg`), and the My account placeholder and crop stand-in are drawn from brand shapes in code (`preview-photo.ts`). No face, no photo, no real person appears in any portal capture.
- **Real staff photos** are uploaded by staff themselves on My account, or by an admin (at aal2, audited) with the person's OK. The policy line on My account bans children, group shots and logos, and admins can remove a picture that doesn't fit. The re-encode drops EXIF and GPS.
- **`/events` hero:** the public site's existing `/community.jpg` (a speaker addressing a Kingsway gathering), the same image PageHero uses on other public pages. It isn't new in this change; the maker has no consent record for it and flags it as the only photograph of a person in the captures.

## Open questions for the reviewers
1. **People between 1280 and 1300.** The table switches on at `xl` (1280). The fix wave made 1280 and 1300 match by always putting Save under the date in the table. Rows are now 225px at the tallest, set by four stacked controls in the Account column. Is that the right density, or should the table start later? Compare `admin-people-1280-fold.png` and `admin-people-1300-fold.png`.
2. **Table semantics while stacked.** Below `xl` the `<table>`, `<tbody>`, `<tr>` and `<td>` are `display: block`, the `<thead>` is hidden, and each cell carries a visible burgundy label (`xl:hidden`). Browsers can drop table roles from a block-displayed table, and the visible labels aren't tied to cells for assistive tech. Is a table that becomes cards the right element, or should the cards be a list?
3. **Forum meta lines wrapping at 390.** Fixed for dots (Maker's note 2): the thread's author line now wraps to "December 11, 2026 · Edited" with no leading or trailing dot. Should the date still get its own line by design?
4. **The 96px initials in the editor.** "KC" at 30px in a 96px circle is the largest type on My account after the h1, and on the person page the same initials appear twice (64px in the header, 96px in the editor). Is 96 right for a placeholder, and should the person page show the face once?
5. **The off-white initials pair** (1.09:1 against white cards, Maker's note 8): the maker kept it and edged every circle in `line` (4.05:1). Does the grey edge sit right on the navy and burgundy circles too, or should the edge apply to the light pairs only?
6. **`/events` and the theme.** It's public, so it carries no staff theme line and no pictures, per the spec. Does the reviewers' read of the idea want anything from the year's theme on the public page, or is that a separate brief?
7. **Admin digest page:** test banner and unfinished warning are separate states in the preview; the live page could show both at once (test mode with an unfinished run). Should that combination get a capture before SHIP?
8. **Follow Kingsway in the sidebar.** At 1440x900 the sidebar is exactly full (900 of 900px); anything shorter scrolls, and at 600px the account row (My account, Sign out) starts just below the fold, 70px of scroll away. Is a scrolling sidebar acceptable, or should the row move (into the account area, or the footer of the page)? Compare `social-short-1440x600-top.png` and `-bottom-focus.png`.

## How to reproduce
From the repo root, with port 3231 free (`lsof -iTCP:3231 -sTCP:LISTEN` empty):
1. `npm run build`, then `npx next start -p 3231`. Run `node docs/design-office/portal-phase-2-tools/realroutes.mjs http://localhost:3231 $SCRATCH/real` and `node docs/design-office/portal-pictures-tools/capture.mjs http://localhost:3231 docs/screenshots/portal/pictures real`, then stop the server.
2. Build the harness as in "How the captures were made" (`git archive HEAD | tar -x -C $SCRATCH/harness`, same for `$SCRATCH/pristine`, copy `.env.local`, `cp -cR node_modules`, delete the 22 guards, set the proxy nodeEnv, apply the two stubs, check with `diff -r $SCRATCH/pristine/src $SCRATCH/harness/src`). Then `PORTAL_PREVIEW_FIXTURES=1 npm run build` and `PORTAL_PREVIEW_FIXTURES=1 npx next start -p 3231` in the harness.
3. `curl -s -o /dev/null -w "%{http_code}" http://localhost:3231/portal/preview/admin/person` (expect 200). Run `realroutes.mjs` into `$SCRATCH/harness-shots`, then `python3 docs/design-office/portal-phase-2-tools/diff.py $SCRATCH/real $SCRATCH/harness-shots`.
4. `node docs/design-office/portal-pictures-tools/capture.mjs http://localhost:3231 docs/screenshots/portal/pictures harness`
5. `node docs/design-office/portal-pictures-tools/keywalk.mjs http://localhost:3231 docs/screenshots/portal/pictures-keywalk.json`
6. Stop the harness. The supplementary passes (`$SCRATCH/m/extra.mjs` for People, `$SCRATCH/m/social.mjs` for Follow Kingsway, the meta line and the broken note) live in the scratch folder, not the repo.
