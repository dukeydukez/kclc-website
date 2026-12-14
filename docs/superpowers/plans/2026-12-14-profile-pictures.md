# Profile Pictures Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Approved KCLC staff can add an optional profile picture (admins can add or remove anyone's), shown wherever staff look someone up, with an initials fallback.

**Architecture:** One migration adds a private `portal-avatars` bucket, `profiles.avatar_path` and security definer setters. Browser code crops and re-encodes to a 512 × 512 image, which drops all metadata, then uploads through a signed path, the same pattern the forum uses. Loaders sign avatar URLs in one batch per page, and one `Avatar` component renders a photo or initials everywhere.

**Tech Stack:** Next.js 16.4.6 (App Router, server actions), Supabase (Postgres RLS, Storage), TypeScript strict, Vitest + PGlite (`src/test/pg`), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-14-profile-pictures-design.md`

**Branch:** `feat/staff-portal-phase-2`, after Phase 2 Task 10 and the Task 8 fix round.

## Global Constraints
- Only approved staff can read, upload or be shown with a picture. Every RLS policy, storage rule and RPC checks `is_approved()`. Storage writes also require `portal.mfa_satisfied()`.
- Admin actions on someone else's picture require `is_admin()` and `session_aal2()`, and are audited.
- SQL error codes: 42501 for a refusal, 22023 for a bad argument, 23514 for a failed check. Security definer functions use `set search_path = ''`. Revoke first, then grant explicitly.
- Migrations are local only and tested in PGlite. Never use `--remote`. Database types are hand-edited.
- Accepted inputs are JPEG, PNG and WebP, up to 10 MB. Output is 512 × 512 WebP, or JPEG where WebP encoding isn't available.
- Unsupported-format copy: "This photo format isn't supported. Try a JPEG or PNG."
- Policy line, verbatim: "A profile picture is a clear photo of you. No children, no group shots, no logos. Admins can remove a picture that doesn't fit."
- Pictures never appear on `/events` or in the digest email. Suspended people's pictures are never served.
- Uploads count towards the hourly upload cap (`portal.upload_hourly_cap()`).
- Signed read URLs last 1 hour.
- Preview routes are dev-only, and preview forms never call server actions. Preview fixtures use non-photographic placeholder images only, never a real face.
- Code: Zod at boundaries, no console.log (use the structured logger), no transition-all, no default Tailwind blue. Tap targets are 44 px or more. Initials colours pass AA.
- Copy: Canadian English, no em dashes.
- Commits use `git -c user.email=dwayne@corexcreative.com` with the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No push.

## Review Focus
1. **A huge phone photo** (for example 48 MP, 9 MB) must not freeze or crash the crop screen. Decode it scaled down to at most 2048 px on the long side before cropping. Owner: Task 2.
2. **A portrait iPhone photo** must come out upright. Decode with `createImageBitmap(file, { imageOrientation: "from-image" })`. Owner: Task 2.
3. **A file the browser can't decode** (some HEIC files, a renamed PDF) shows the unsupported-format copy and uploads nothing. Owner: Task 2.
4. **Replacing a picture** must delete the old file, not orphan it. If the save fails after the upload, the new file is cleaned up. Owner: Tasks 1 and 2.
5. **A page left open past the 1-hour signed URL** falls back to initials instead of showing a broken image. Owner: Task 3.

---

### Task 1: Avatar storage, column and setters

**Files:**
- Create: `supabase/migrations/20261215000800_portal_avatars.sql`, `src/test/pg/avatars.test.ts`
- Modify: `src/lib/portal/database.types.ts` (`profiles.avatar_path: string | null`, the new RPCs), `docs/portal/LAUNCH-CHECKLIST.md` (schedule `portal.sweep_avatar_orphans()` next to the forum sweep), `docs/portal/ACCESS-POLICY-DRAFT.md` (the policy line)

**Interfaces:**
- Produces:
  - **Bucket:** `portal-avatars`. Private, `file_size_limit` 2 MB, `allowed_mime_types` `{image/webp,image/jpeg}`.
  - **Path rule:** `<profile_id>/<uuid>.(webp|jpg)`. Helper: `portal.avatar_path_owner(name text) returns uuid`, which returns null when the name doesn't match the rule.
  - **Column:** `public.profiles.avatar_path text null`. Direct updates by `authenticated` are refused (42501) by extending the existing before-update guard on profiles, `identity.sql:306`.
  - **`portal.set_own_avatar(p_path text) returns void`.** Definer. The caller must be approved. A null `p_path` clears the picture. A non-null path must belong to the caller's own folder and exist in `storage.objects`, otherwise 22023. Deletes the previous object if there was one.
  - **`portal.admin_set_avatar(p_profile uuid, p_path text) returns void`.** Definer. Requires `is_admin()` and `session_aal2()`, otherwise 42501. The same path and existence rules apply, with the path in the target's folder. Writes an audit row `profile.avatar_set` or `profile.avatar_removed` with `actor = auth.uid()` and the target. Deletes the previous object.
  - **Storage policies on `portal-avatars`:**
    - select when `is_approved()`;
    - insert when `is_approved()`, `mfa_satisfied()` and `under_upload_cap()`, and either the folder is the caller's own or the caller is `is_admin()` with `session_aal2()`;
    - delete on the same terms as insert, minus the cap.
  - **`portal.under_upload_cap()`** is replaced so it counts both `portal-files` and `portal-avatars`.
  - **`portal.sweep_avatar_orphans() returns integer`.** service_role only. Deletes `portal-avatars` objects older than 3 hours that no `profiles.avatar_path` names.

- [ ] **Step 1: Write the failing PGlite tests** in `src/test/pg/avatars.test.ts`:
  - `approved staff can upload into their own folder and set_own_avatar stores the path`;
  - `set_own_avatar refuses another person's folder with 22023`;
  - `set_own_avatar refuses a path with no stored object with 22023`;
  - `a pending person cannot insert into portal-avatars`;
  - `direct update of profiles.avatar_path by authenticated raises 42501`;
  - `replacing a picture deletes the previous object`;
  - `admin_set_avatar without aal2 raises 42501`;
  - `admin_set_avatar with aal2 sets the path and writes a profile.avatar_set audit row with the admin as actor`;
  - `admin_set_avatar(null) writes profile.avatar_removed and deletes the object`;
  - `under_upload_cap counts avatar uploads together with portal-files uploads`;
  - `sweep_avatar_orphans deletes only unreferenced objects older than 3 hours`;
  - `an unapproved caller cannot select from portal-avatars`.
- [ ] **Step 2:** Run `npx vitest run src/test/pg/avatars.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Write the migration. Follow the comment-header style of `20261215000600_portal_forum_upload_hardening.sql`.
- [ ] **Step 4:** Run `npx vitest run src/test/pg` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(portal): avatar storage, column and setters`.

### Task 2: Upload, crop and save (own and admin)

**Files:**
- Create: `src/lib/portal/avatars/paths.ts`, `src/lib/portal/avatars/crop.ts`, `src/lib/portal/avatars/encode.ts`, `src/lib/portal/avatars/actions.ts`, and a `*.test.ts` for each; `src/components/portal/account/AvatarEditor.tsx` (+ test)
- Modify: `src/components/portal/account/AccountScreen.tsx`, `src/app/portal/admin/people/[id]/page.tsx` (or its screen component), `src/app/portal/preview/account` (preview state with the editor), `src/components/portal/preview-forms.test.tsx`

**Interfaces:**
- Consumes: `countAndSign`-style signing from `src/lib/portal/files/upload.ts` (reuse its pattern, against bucket `portal-avatars`); `set_own_avatar` and `admin_set_avatar` from Task 1; the `requireAdmin` and `requireAal2` guards.
- Produces:
  - `avatarObjectPath(profileId: string, ext: "webp" | "jpg"): string` produces `<profileId>/<crypto.randomUUID()>.<ext>`;
  - `type CropBox = { x: number; y: number; size: number }`;
  - `clampCrop(box: CropBox, imgW: number, imgH: number): CropBox` keeps the square inside the image;
  - `initialCrop(imgW: number, imgH: number): CropBox` gives the largest centred square;
  - `zoomCrop(box: CropBox, factor: number, imgW: number, imgH: number): CropBox` zooms around the box centre, with a minimum size of 64 source pixels;
  - `decodeForCrop(file: File): Promise<ImageBitmap | null>` checks the MIME type and the 10 MB limit, then `createImageBitmap(file, { imageOrientation: "from-image" })` scaled so the long side is at most 2048. Returns null when decoding fails;
  - `encodeAvatar(bitmap: ImageBitmap, box: CropBox): Promise<{ blob: Blob; ext: "webp" | "jpg" }>` produces 512 × 512 WebP at quality 0.85, or JPEG 0.85 if `toBlob` returns a non-WebP type;
  - server actions, each returning `{ ok: true } | { ok: false; error: string }`, with the begin actions returning the signed `{ path, token }`:
    - `beginOwnAvatarUpload(ext)`, `saveOwnAvatar(path)`, `removeOwnAvatar()`;
    - `beginAdminAvatarUpload(profileId, ext)`, `saveAdminAvatar(profileId, path)`, `removeAdminAvatar(profileId)`.
  - If saving fails after a successful upload, the action removes the uploaded object as a best effort.
  - **`AvatarEditor`** (client) has two props: `{ mode: "own" } | { mode: "admin"; profileId: string; name: string }` and `{ current: string | null; preview?: boolean }`.
    - Controls: pick, crop (pointer drag, a zoom slider, and arrow keys that move 8 px, or 32 px with Shift), Save, Replace, Remove with a confirm step.
    - Live region messages: "Picture saved." and "Picture removed."
    - With `preview` set, it never calls an action.

- [ ] **Step 1: Write the failing tests:**
  - `initialCrop(4000, 3000)` returns `{ x: 500, y: 0, size: 3000 }`;
  - `clampCrop` pulls a box dragged past the right edge back inside;
  - `zoomCrop` never goes below 64 or above the short side;
  - `avatarObjectPath("p1", "webp")` matches `/^p1\/[0-9a-f-]{36}\.webp$/`;
  - `decodeForCrop` returns null for `application/pdf`, for an image over 10 MB, and when `createImageBitmap` rejects;
  - `decodeForCrop` passes `imageOrientation: "from-image"` and scales a 8000 × 6000 source to 2048 × 1536;
  - `encodeAvatar` draws onto a 512 × 512 canvas and falls back to `jpg` when `toBlob` yields `image/png`;
  - `saveOwnAvatar` calls `set_own_avatar` with the path and maps 22023 to the generic error;
  - `saveOwnAvatar` removes the uploaded object when the RPC fails;
  - `beginAdminAvatarUpload` refuses without aal2 and signs nothing;
  - `AvatarEditor` shows "This photo format isn't supported. Try a JPEG or PNG." when decoding returns null;
  - `AvatarEditor` in preview never calls an action (add it to the preview-forms table).
- [ ] **Step 2:** Run the new tests. Expected: FAIL.
- [ ] **Step 3:** Implement. Hand-roll the crop with canvas and pointer events; don't add a dependency.
- [ ] **Step 4:** Run `npm test` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(portal): profile picture upload, crop and admin controls`.

### Task 3: Avatar display everywhere

**Files:**
- Create: `src/components/portal/Avatar.tsx` (+ test), `src/lib/portal/avatars/initials.ts` (+ test), `src/lib/portal/avatars/sign.ts` (+ test), `public/portal-preview/avatars/` (3 or 4 abstract placeholder images: shapes or texture, no faces)
- Modify: the directory loader, view and screen (`src/lib/portal/directory/*`, `DirectoryScreen.tsx`); the forum loader and views (`src/lib/portal/forum/load.ts`, `ForumScreen.tsx`, `ThreadView.tsx`); the admin approvals, People list, person page and offboarding header (`PersonRow.tsx`, `OffboardScreen.tsx` and their loaders); `AccountScreen.tsx`; the preview fixtures (`src/app/portal/preview/fixtures.ts` and the directory and forum fixtures); `e2e/overflow.spec.ts` if it's cheap to add the routes

**Interfaces:**
- Consumes: `profiles.avatar_path` (Task 1).
- Produces:
  - `initialsFor(name: string): string` returns up to 2 letters: the first letters of the first and last words, uppercase. It returns "?" for a blank name and handles hyphenated and accented names;
  - `colourFor(name: string): { bg: string; fg: string }` picks deterministically from a fixed list of KCLC brand pairs, each AA or better;
  - `signAvatarUrls(supabase, paths: (string | null)[]): Promise<Map<string, string>>` makes one `createSignedUrls` call for 3600 seconds, deduplicates, and on error logs and returns an empty Map, which means initials;
  - `Avatar` takes `{ name: string; src: string | null; size: "lg" | "md" | "sm" }`, where lg is 64 px (directory, account, person page), md is 40 px (forum posts) and sm is 32 px (lists).
    - It renders an `img` with `alt={name}` and explicit width and height.
    - When the image fails to load, it swaps to initials.
    - The initials circle has `aria-hidden` when the name is visible next to it.
  - Loaders add `avatarUrl: string | null` to each person they return, and only for approved people. Suspended and pending people always get `null`.

- [ ] **Step 1: Write the failing tests:**
  - `initialsFor("Keisha Campbell-Richards")` returns "KC";
  - `initialsFor("élodie")` returns "É";
  - `initialsFor("  ")` returns "?";
  - `colourFor` returns the same pair for the same name;
  - every pair in the list has contrast of at least 4.5;
  - `signAvatarUrls` makes a single call for 3 paths, 2 of them duplicates, and returns an empty Map on error;
  - `Avatar` with a `src` renders an img with alt equal to the name;
  - `Avatar` swaps to initials after an `error` event;
  - the directory, forum and People loaders return `avatarUrl: null` for a suspended person even when `avatar_path` is set;
  - the directory card, a forum reply and a People row each render an `Avatar`.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement. Pass signed URLs from server loaders into the components. Never sign on the client.
- [ ] **Step 4:** Run `npm test`, `npx tsc --noEmit` and `npm run build`, then the e2e overflow suite on a free port. Expected: PASS, with 0 overflow and every tap target 44 px or more.
- [ ] **Step 5:** Commit `feat(portal): faces in the directory, forum and admin lists`.

### Task 4: Design Office round (controller)
Capture at 390 and 1440 on a production harness build:
- the account page with no picture, with a picture, and with the crop open;
- the admin person page with the editor;
- the directory with a mix of pictures and initials;
- a forum list and thread with a mix;
- the admin People list.

Run the Murray, canon and screen-motion reviewers, fix to SHIP, then stamp `kclc/LEDGER.md`.
