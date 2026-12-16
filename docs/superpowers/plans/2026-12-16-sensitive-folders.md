# Sensitive Folders Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A super admin can mark a ministry folder as sensitive (Altar Call, Intercession). Only that ministry's approved members and super admins can open it, and only within 15 minutes of entering their own 6-digit two-step code. Every unlock, open, view, download, upload and delete is recorded by name, and super admins can read the record.

**Architecture:**
- **Data:** `folders.sensitive`, recreated `can_see_folder` / `can_upload_to` / `can_manage_folder`, a freshness check on the JWT `amr` claim, restrictive policies on `files` and `storage.objects`, and `public.sensitive_access_log`, written only by definer RPCs.
- **The record is the key:** files rows in a sensitive folder are readable only after a logged open since the unlock; storage signs a link only within 2 minutes of a logged download or view of that exact path.
- **Unlock:** a server action verifies the code with `supabase.auth.mfa.challengeAndVerify` on the cookie-bound client, counts failures and logs success.
- **Pages:** the folder page shows an unlock screen until the check passes; the library, ministry page and admin show a locked card; super admins get a switch and a record page.

**Tech Stack:** Next.js 16.4.6 (App Router, `src/proxy.ts`, server actions), `@supabase/ssr` 0.12.7, `@supabase/supabase-js` 2.120.0, Supabase Postgres with RLS, TypeScript strict, Zod 4, Vitest with PGlite (`src/test/pg`), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-sensitive-folders-design.md`

**Branch:** `feat/sensitive-folders` (worktree `kclc-website-sensitive-folders`), cut from `origin/main` at `c182fde`. `feat/portal-notifications` is built in parallel and uses `20261224*` migrations; this branch uses `20261225000100` onward only.

## Global Constraints
- **Approved staff only, never volunteers.** Every new RPC checks approval through `can_see_folder` / `can_manage_people()`. Pending, declined and suspended people match nothing.
- **Who can open:** for a sensitive folder, `portal.is_member(ministry) or portal.is_super_admin()`, and `portal.sensitive_unlocked()`. Leadership and content admins don't match.
- **Freshness comes only from Supabase Auth:** `aal = 'aal2'` and the newest `amr` entry with `method = 'totp'`, within `portal.sensitive_unlock_window()` (15 minutes) and no more than 60 seconds in the future. Never a cookie, never a client value, never a sliding timer.
- **No signed link without a record.** `downloadUrl`, `viewUrl`, `finishUpload`, `abandonUpload` and `deleteFile` call `log_sensitive_access` first. If that call fails, they stop.
- **No names out of context.** A sensitive folder's file names never reach search, What's new, the digest, push alerts, emails, page titles before unlock, or any logger. Folder names reach only members and super admins.
- **The server action does the code check,** never the browser, for this flow. The existing `TotpCodeForm` browser flow for sign-in stays as it is.
- **SQL:**
  - Refusals raise 42501, bad arguments 22023, failed checks 23514.
  - Definer functions use `set search_path = ''`. Revoke first, then grant explicitly.
  - Follow the comment-header style of `20261222000400_portal_retention.sql`.
  - Recreate functions with `create or replace` and the exact current signature, so existing policies keep pointing at them.
- **Migrations are local only**, tested in PGlite, until the Task 10 rollout. Never use `--remote` or `db push` before then. `database.types.ts` is hand-edited.
- **Code:**
  - Zod at every boundary. No `console.log` (use `logFilesFailure`, `logPortalFailure`, `logPortalNotice`, which log codes only).
  - No `transition-all`, no default Tailwind blue. Motion on `transform` and `opacity` only.
  - Tap targets are 44 px or more.
  - Existing portal components (`src/components/portal/ui.tsx`, `AuthCard.tsx`) and KCLC colours: navy `#131430`, gold `#F1C22A`, burgundy `#692638`.
- **Copy:** Canadian English, no em dashes. Screen copy from the spec's "Screens and copy" table.
- **Tests:** a test that passes before its implementation exists is labelled `guard:` in its name.
- **Commits:** `git -c user.email=dwayne@corexcreative.com commit`, a conventional message, a blank line, and the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No push.
- **Never read `.env` values.** Never contact anyone. Dwayne approves every gate himself; no agent message counts as approval.

## Review Focus
1. **Stale or forged freshness.** `password`, `otp`, `recovery`, future, string and missing `amr` entries unlock nothing; 16 minutes is locked. Owner: Task 3.
2. **The record can't be skipped.** No files row and no storage signature without a matching record row. Owner: Tasks 3 and 5.
3. **Narrowed visibility.** Leadership and content admins see nothing of a sensitive folder; turning the flag off restores them. Owner: Task 3.
4. **The record can't be changed.** `authenticated` has no insert, update or delete; only super admins at aal2 read it. Owner: Task 3.
5. **Leaks.** Search, What's new, digest, push, attachments, thumbnails, titles, logs, browser cache. Owner: Task 7.
6. **Throttle.** Five wrong codes in 15 minutes pause unlocking. Owner: Tasks 3 and 5.
7. **Deploy order.** Migration before app. Owner: Task 10.

---

### Task 0: Set up the branch

**Files:** none.

- [ ] **Step 1:** In `kclc-website-sensitive-folders`, run `git status` and `git log --oneline -3`. Expected: branch `feat/sensitive-folders`, the spec and plan commit on top of `c182fde`.
- [ ] **Step 2:** Run `git fetch origin` and `git log origin/main --oneline | head -5`. If `main` has moved, `git rebase origin/main`.
- [ ] **Step 3:** Run `ls supabase/migrations | tail -3`. Confirm nothing at or after `20261225000100` exists on `main` or on `feat/portal-notifications` (`git ls-tree -r --name-only feat/portal-notifications supabase/migrations | tail -3`). If something does, stop and tell the controller.
- [ ] **Step 4:** Run `npm ci`, `npx tsc --noEmit` and `npm test`. Expected: PASS before any change.

### Task 1: Gate 1, SECURITY-PLAN (shown to Dwayne before any code)

**Files:**
- Modify: `docs/security/SECURITY-PLAN.md` (sections 1, 2, 3 and 4)

**Interfaces:**
- Produces the four additions in the spec's "Data rules (Gate 1)" section, verbatim, marked "Proposed, awaiting Dwayne" until approved.
- Adds a "Decided by the planner" box listing the spec's nine planner decisions, so Dwayne approves or overrules each in one read.
- Adds the spec's seven open questions under "Open for Dwayne".

- [ ] **Step 1:** Edit the file.
- [ ] **Step 2:** Commit `docs(security): Gate 1 rows for sensitive folders`.
- [ ] **Step 3 (hard gate):** The controller shows Dwayne the Gate 1 diff, the planner decisions and the open questions. Stop here. Start Task 2 only after Dwayne's explicit approval in his own message. Record his answers in the spec's Decisions section and commit `docs(portal): sensitive folders decisions from Gate 1`.

### Task 2: Prove the freshness claim against real Supabase Auth

**Files:**
- Create: `docs/portal/research/2026-12-sensitive-amr-proof.md`

The whole design rests on one inferred fact: verifying TOTP again on a session that's already `aal2` moves the `amr` `totp` timestamp forward. Prove it before writing the migration.

- [ ] **Step 1:** Ask the controller which instance to use: a local stack (`npx supabase start`, needs Docker running; check with `docker info`) or the staging project (needs Dwayne's go-ahead). Never production.
- [ ] **Step 2:** With a throwaway test user: sign in with a password, enrol TOTP, verify once, decode the access token payload (`JSON.parse(atob(token.split(".")[1]))`) and record `aal` and `amr`. Wait at least 70 seconds, verify again with a new code, decode again. Then call `refreshSession()` and decode a third time.
- [ ] **Step 3:** Expected: after the second verify, the `totp` timestamp is at least 70 seconds later than after the first; after the refresh it's unchanged from the second verify. Record the three decoded `amr` arrays (no tokens, no secrets, no emails) in the research file.
- [ ] **Step 4:** If the timestamp didn't move, stop. Switch the spec and Task 3 to the fallback (`portal.sensitive_unlocks` keyed to `session_id`, written by the service role after the server action verifies) and show the controller before continuing.
- [ ] **Step 5:** Delete the test user. Commit `docs(portal): proof that re-verifying TOTP refreshes the amr timestamp`.

### Task 3: Migration: flag, rules, policies, record

**Files:**
- Create:
  - `supabase/migrations/20261225000100_portal_sensitive_folders.sql`;
  - `supabase/migrations/20261225000200_portal_sensitive_log_retention.sql`;
  - `src/test/pg/sensitive-folders.test.ts`.
- Modify: `src/test/pg/db.ts` (`asUser` gains `opts.amr?: { method: string; timestamp: number | string }[]`, put into the claims as given).

**Interfaces:**
- Produces everything in the spec's "Data design" section, with these exact names:
  - **Type** `public.sensitive_access_kind`: `'unlock', 'unlock_failed', 'folder_open', 'view', 'download', 'upload', 'delete'`.
  - **Column** `public.folders.sensitive boolean not null default false`, check `folders_sensitive_ministry_only`.
  - **Trigger** `portal.guard_folder_sensitive()` (before update on `folders`): 42501 when `sensitive` changes and `current_user in ('authenticated','anon')` and the transaction-local setting `portal.set_sensitive` isn't `'on'`.
  - **Functions:** `portal.sensitive_unlock_window()`, `portal.sensitive_unlocked_at()`, `portal.sensitive_unlocked()`, `portal.folder_is_sensitive(uuid)`, `portal.can_open_sensitive(uuid)`, `portal.opened_since_unlock(uuid)`, `portal.has_file_ticket(text)`, `portal.sensitive_unlock_allowed()`, `portal.record_sensitive_unlock_failure(uuid) returns boolean`, `portal.log_sensitive_access(public.sensitive_access_kind, uuid, uuid default null, text default null) returns void`, `portal.set_folder_sensitive(uuid, boolean) returns void`.
  - **Recreated:** `portal.can_see_folder(folder uuid)`, `portal.can_upload_to(folder uuid)`, `portal.can_manage_folder(folder uuid)`, same signatures, sensitive branches as in the spec.
  - **Policies (restrictive):** `files_sensitive_select`, `files_sensitive_insert`, `files_sensitive_delete`, `portal_files_sensitive_select`, `portal_files_sensitive_insert`, `portal_files_sensitive_delete`.
  - **Table** `public.sensitive_access_log` with the spec's columns and indexes, RLS on, `sensitive_access_log_mfa_gate` (restrictive, `portal.mfa_satisfied()`), `sensitive_access_log_select` (`portal.can_manage_people()`), `grant select on ... to authenticated`, `grant select, delete on ... to service_role`, no other grants.
  - **Constants in SQL:** window `interval '15 minutes'`; future tolerance `interval '60 seconds'`; ticket age `interval '2 minutes'`; failure limit `5` in `interval '15 minutes'`; retention `interval '24 months'`.
  - **Retention** (`000200`): `portal.prune_sensitive_access_log() returns integer` (rows deleted), `service_role` only; `cron.schedule('portal-prune-sensitive-log', '17 4 * * *', 'select portal.prune_sensitive_access_log()')`, written the way `20261222000900_portal_schedule_prune_logs.sql` writes its schedule (including its unschedule-if-exists guard).
  - **Audit:** `set_folder_sensitive` inserts `audit_log (actor_id, action, target_type, target_id, detail)` = `(auth.uid(), 'folder.sensitive', 'folder', p_folder, jsonb_build_object('on', p_on))`.

- [ ] **Step 1: Extend `asUser`, then write the failing PGlite tests** in `src/test/pg/sensitive-folders.test.ts`. Use a ministry "Altar Call" with a lead, a team member, a staff non-member, a leadership non-member, a content admin, a super admin non-member, a pending member and a suspended member; a sensitive folder with two files and one non-sensitive ministry folder. `now` is `extract(epoch from now())::bigint`.
  - **Freshness:**
    - `a member at aal2 with totp 14 minutes old, after logging folder_open, lists both files`;
    - `the same member at 16 minutes lists zero files and log_sensitive_access raises 42501`;
    - `a fresh totp with aal1 unlocks nothing`;
    - `password, otp and recovery entries 1 second old unlock nothing`;
    - `a totp timestamp 2 minutes in the future unlocks nothing`;
    - `a string timestamp, a missing amr and a non-array amr unlock nothing`;
    - `amr with an old totp first and a fresh totp second uses the fresh one`.
  - **The record is the key:**
    - `a fresh member without a folder_open row since the unlock lists zero files`;
    - `a folder_open row from before the current unlock doesn't count`;
    - `storage select on a sensitive object fails without a ticket, passes within 2 minutes of a download row, fails at 3 minutes, and fails for a ticket on another path`;
    - `log_sensitive_access('download') takes the path from the files row, refuses a file from another folder with 22023, and refuses a caller path`;
    - `log_sensitive_access('upload') refuses a path outside the folder with 22023`;
    - `log_sensitive_access('unlock_failed') raises 22023`.
  - **Who:**
    - `leadership, the content admin, the staff non-member, the pending member and the suspended member see no folder row`;
    - `the super admin non-member sees the folder and, when fresh and opened, the files`;
    - `the lead can delete when fresh; the team member can't; the content admin can't`;
    - `turning sensitive off restores leadership's view of the folder`.
  - **Record access:**
    - `authenticated insert, update and delete on sensitive_access_log are refused`;
    - `a content admin and leadership select zero record rows; a super admin at aal2 reads them; a super admin at aal1 past their two-step date reads none`.
  - **Throttle:**
    - `record_sensitive_unlock_failure returns true four times and false on the fifth`;
    - `sensitive_unlock_allowed is false after five failures and true once they are older than 15 minutes` (insert aged rows as the superuser).
  - **Flag:**
    - `set_folder_sensitive raises 42501 for a content admin and for a super admin at aal1 past their date`;
    - `raises 22023 for an unknown folder and for a church-wide folder`;
    - `raises 23514 when a file in the folder has a post_id`;
    - `writes one folder.sensitive audit row whose detail has no folder name`;
    - `a direct update of folders.sensitive by a super admin raises 42501`;
    - `inserting a files row with a post_id into a sensitive folder is refused`.
  - **Retention:** `prune_sensitive_access_log deletes rows older than 24 months and keeps newer ones; authenticated can't execute it`.
  - **Grants by catalog:** `every new portal function's has_function_privilege for anon is false`.
  - **Guards:**
    - `guard: the only triggers on files and folders are the existing audit triggers plus guard_folder_sensitive`;
    - `guard: portal.search_portal's source mentions neither files nor folders`.
- [ ] **Step 2:** Run `npx vitest run src/test/pg/sensitive-folders.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Write both migrations.
- [ ] **Step 4:** Run `npx vitest run src/test/pg`. Expected: every suite PASSES, including `content`, `forum-uploads`, `super-admin`, `final-hardening` and `retention` with the recreated functions.
- [ ] **Step 5:** Commit `feat(portal): sensitive folders in the database, with the access record as the key`.

### Task 4: Types and pure rules

**Files:**
- Create: `src/lib/portal/files/sensitive.ts` + `sensitive.test.ts`.
- Modify: `src/lib/portal/database.types.ts` (`folders.sensitive`, `sensitive_access_log`, `sensitive_access_kind`, and every new RPC with Args typed `| null` where SQL accepts null); `scripts/types-header.txt` (a note that `sensitive_access_log` has no write grant).

**Interfaces:**
- Produces in `sensitive.ts` (pure, no I/O):
  - `SENSITIVE_UNLOCK_MINUTES = 15`, `UNLOCK_FAILURE_LIMIT = 5`;
  - `unlockInputSchema`: `z.object({ folderId: z.uuid(), code: z.string().regex(/^\d{6}$/) })`, after stripping spaces from `code`;
  - `unlockedUntil(unlockedAtSeconds: number): Date`;
  - `formatLockTime(at: Date): string`, Toronto time, "3:42 p.m." style, from a static table, never the server's local zone;
  - `isUnlockedAt(unlockedAtSeconds: number | null, now: Date): boolean`, mirroring the SQL (window and 60-second future tolerance);
  - `SENSITIVE_COPY`: every string from the spec's "Screens and copy" table, verbatim;
  - `type SensitiveKind` matching `sensitive_access_kind`.
- [ ] **Step 1: Write the failing tests:**
  - `SENSITIVE_UNLOCK_MINUTES` equals the minutes parsed from `sensitive_unlock_window()` in `20261225000100_portal_sensitive_folders.sql` (read the file, match `interval '15 minutes'`);
  - `isUnlockedAt` at 14:59 true, 15:01 false, 61 seconds in the future false, null false;
  - `formatLockTime` gives "11:58 p.m." for `2027-03-04T04:58:00Z` and handles the March 14, 2027 daylight-saving change, with the same output under `TZ=Pacific/Kiritimati`;
  - `unlockInputSchema` accepts "123 456", refuses "12345", "1234567", "12a456" and a non-UUID folder;
  - `SENSITIVE_COPY` has no em dash and no "–" used as a dash.
- [ ] **Step 2:** Run `npx vitest run src/lib/portal/files/sensitive.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement and update the types.
- [ ] **Step 4:** Run the same test and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(portal): sensitive folder types, window and copy`.

### Task 5: Server: unlock action, loads and file actions

**Files:**
- Create: `src/lib/portal/files/unlock.ts` + `unlock.test.ts`; `src/lib/portal/files/record.ts` + `record.test.ts` (server-only wrapper for `log_sensitive_access`).
- Modify: `src/lib/portal/files/load.ts` + `load.test.ts`; `src/lib/portal/files/actions.ts` + `actions.test.ts`; `src/lib/portal/files/upload.ts` (no thumbnails for sensitive rows); `src/lib/portal/files/view.ts` + `view.test.ts` (`FolderCard.sensitive`, `FolderRow.sensitive`); `src/lib/portal/updates/view.ts` + test (`attachFolderFor` skips sensitive).

**Interfaces:**
- Consumes: Task 3 RPCs, Task 4 schema and copy, `filesCaller`, `createPortalServerClient`, `allowed`.
- Produces:
  - **`unlockSensitiveFolder(input): Promise<UnlockResult>`** (`"use server"`), where `UnlockResult = { ok: true; until: string } | { ok: false; reason: "invalid" | "not_found" | "paused" | "no_factor" | "wrong_code" | "error"; message: string }`. Order, each step a test:
    1. `unlockInputSchema`; failure is `invalid`;
    2. `filesCaller()`; none is the signed-out copy;
    3. `allowed(caller, "can_see_folder", folderId)` and `folder_is_sensitive`; either false is `not_found` with the 404 copy;
    4. `sensitive_unlock_allowed()`; false is `paused`;
    5. `caller.supabase.auth.mfa.listFactors()`; the first factor with `factor_type === "totp"` and `status === "verified"`; none is `no_factor`;
    6. `caller.supabase.auth.mfa.challengeAndVerify({ factorId, code })` on the cookie-bound server client;
    7. on an error: `record_sensitive_unlock_failure(folderId)`; `false` gives `paused`, else `wrong_code`. Never return the Supabase error text;
    8. on success: `log_sensitive_access('unlock', folderId)`, then `{ ok: true, until }`, where `until` comes from `caller.supabase.auth.getClaims()`: the newest `totp` entry in `amr`, plus `SENSITIVE_UNLOCK_MINUTES`.
  - **`loadFolder`** returns a new kind, `{ kind: "locked"; folder: FolderCard; hasFactor: boolean }`, for a sensitive folder that isn't unlocked. Unlocked: it calls `logSensitive("folder_open", folderId)` before reading files, and `FolderData` gains `unlockedUntil: string | null`. If the log call fails it returns `error`, not the files.
  - **`loadLibrary`** search adds `.not("folder_id", "in", "(<sensitive ids>)")` built from the folder rows it already read, and drops sensitive folders from the folder-name match unless the caller can see them (RLS already ensures that).
  - **`downloadUrl` / `viewUrl`:** for a sensitive folder, `logSensitive("download" | "view", folder, file)` first; on failure return the locked-again copy and sign nothing.
  - **`finishUpload` / `abandonUpload`:** for a sensitive folder, `logSensitive("upload", folder, null, path)` before `checkStoredObject` / `removeAbandoned`. `beginUpload` refuses a `postId` for a sensitive folder.
  - **`deleteFile`:** for a sensitive folder, `logSensitive("delete", folder, file)` before the row delete.
  - **`entriesWithThumbs`:** never signs thumbnails for rows in a sensitive folder.
  - **`attachFolderFor`:** skips folders with `sensitive: true`.
  - No new code passes a folder name or file name to any logger.
- [ ] **Step 1: Write the failing tests** (mock the Supabase client as the existing `actions.test.ts` does):
  - unlock: each of the eight steps above, including `"123 456"` accepted; `no_factor` when only an unverified factor exists; a wrong code calls `record_sensitive_unlock_failure` once and never `log_sensitive_access`; success calls `challengeAndVerify` before `log_sensitive_access('unlock')`; the Supabase error message never appears in the result;
  - `loadFolder` returns `locked` without reading `files` when not unlocked; returns `error` and no files when the open log fails; logs exactly one `folder_open` per call when unlocked;
  - `downloadUrl` and `viewUrl` never call `createSignedUrl` when logging fails, and call it after logging succeeds;
  - `loadLibrary` search excludes a sensitive folder's file even when the mock would return it;
  - `entriesWithThumbs` signs no thumbnail for a sensitive row;
  - `attachFolderFor` picks the next non-sensitive ministry folder, or null;
  - `guard:` a spy on `console.error` during every new failure path sees no fixture folder or file name.
- [ ] **Step 2:** Run `npx vitest run src/lib/portal/files src/lib/portal/updates`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(portal): unlock action and logged access for sensitive folders`.

### Task 6: Screens: unlock, locked card, admin switch, access record

**Files:**
- Create:
  - `src/components/portal/files/SensitiveUnlock.tsx` + test;
  - `src/components/portal/files/UnlockedBanner.tsx` + test;
  - `src/app/portal/admin/sensitive-access/page.tsx`;
  - `src/components/portal/admin/SensitiveAccessScreen.tsx` + test;
  - `src/lib/portal/admin/sensitive-access-load.ts` + test;
  - `src/app/portal/preview/files/sensitive/page.tsx` (states via `?state=locked|wrong|paused|no_factor|unlocked|expired`).
- Modify:
  - `src/app/portal/files/[folderId]/page.tsx` (render `SensitiveUnlock` for `locked`; `generateMetadata` returns the title "Locked folder" until unlocked);
  - `src/components/portal/files/FolderScreen.tsx` + test (banner, no thumbnails, hide the list when the lock time passes, then `router.refresh()`);
  - `src/components/portal/files/LibraryScreen.tsx` + test (lock mark and "Needs your code" on sensitive cards, no file count);
  - `src/app/portal/ministries/[slug]/page.tsx`, `src/lib/portal/updates/load.ts` (`loadMinistry` skips `loadFolder` for sensitive folders and passes a locked card);
  - `src/components/portal/admin/FolderEditor.tsx`, `src/lib/portal/admin/content-actions.ts` + test (`setFolderSensitive(folderId, on)` with `requireSuperAdmin()` and Zod, calling `set_folder_sensitive`; the switch shows for super admins on ministry folders only, with the spec's helper line; 23514 maps to the attachments copy);
  - `src/lib/portal/admin/load.ts` (select `sensitive`);
  - `src/components/portal/admin/AdminFrame.tsx` or the admin nav (a "Sensitive folder record" link for super admins only);
  - `src/app/portal/admin/audit/page.tsx` + test (`ACTION_LABELS["folder.sensitive"] = "Sensitive folder switched"`).

**Interfaces:**
- Consumes: `unlockSensitiveFolder`, `loadFolder`'s `locked` kind, `SENSITIVE_COPY`, `formatLockTime`, `requireSuperAdmin` (`src/lib/portal/admin/guard.ts`).
- Produces:
  - **`SensitiveUnlock`**, props `{ folder: FolderCard; hasFactor: boolean; preview?: UnlockResult }`:
    - the title, intro (with the folder name), the record notice, a 6-digit input matching `TotpCodeForm` (`inputMode="numeric"`, `autoComplete="one-time-code"`, `maxLength={6}`), and "Unlock folder";
    - errors in `role="alert"`; the paused state disables the button; `no_factor` shows the setup link built with `safePortalNext`;
    - on success, `router.refresh()`;
    - in preview it never calls the action.
  - **`UnlockedBanner`**, props `{ until: string }`: "Unlocked until <time>. It locks again on its own." and a timer that flips to the locked-again copy at `until`, using `formatLockTime`.
  - **`loadSensitiveAccess({ folderId?, before? })`**: `requireSuperAdmin()`, then the cookie-bound client selects `at, actor_name, kind, folder_name, file_name` from `sensitive_access_log`, newest first, 100 per page, keyset on `id`. A Zod uuid for `folderId`.
  - **`SensitiveAccessScreen`**: columns When (Toronto, "December 16, 2026, 3:27 p.m."), Who, What happened (labels: `unlock` "Entered code", `unlock_failed` "Wrong code", `folder_open` "Opened folder", `view` "Viewed file", `download` "Downloaded file", `upload` "Uploaded file", `delete` "Deleted file"), Folder, File; a folder filter; an "Older" link.
- [ ] **Step 1: Write the failing tests:**
  - `SensitiveUnlock`: every state renders its copy verbatim; the input has the right attributes; the paused button is disabled; the setup link is `/portal/security/setup?next=%2Fportal%2Ffiles%2F<id>`; the preview never calls the action (add it to `src/components/portal/preview-forms.test.tsx`);
  - `UnlockedBanner`: with fake timers, the copy flips at `until`;
  - `FolderScreen`: hides file names once `until` passes;
  - the folder page title is "Locked folder" for `locked`;
  - `LibraryScreen`: a sensitive card shows "Needs your code" and no count;
  - the ministry page never calls `loadFolder` for a sensitive folder;
  - `setFolderSensitive`: refuses without a super admin, refuses a non-uuid, maps 23514 to the attachments copy;
  - `FolderEditor` shows the switch only to super admins and only on ministry folders;
  - `loadSensitiveAccess` refuses a content admin and pages by `id`;
  - `SensitiveAccessScreen` shows every kind label;
  - the audit label exists;
  - the preview page calls `notFound()` in production.
- [ ] **Step 2:** Run the new tests. Expected: FAIL.
- [ ] **Step 3:** Implement with `ui.tsx` primitives and brand colours only.
- [ ] **Step 4:** Run `npm test` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(portal): unlock screen, locked cards, sensitive switch and access record`.

### Task 7: Leak guards and the browser cache

**Files:**
- Modify: `src/proxy.ts` + `src/proxy.test.ts` (`Cache-Control: private, no-store` on every `/portal/files` and `/portal/files/*` response, and on `/portal/admin/sensitive-access`).
- Create:
  - `src/lib/portal/seen/no-files.test.ts`;
  - `src/lib/portal/digest/no-files.test.ts`;
  - `src/lib/portal/search/no-files.test.ts`;
  - `src/test/pg/sensitive-push-guard.test.ts` (skips with a clear message until the `portal.enqueue_push` function exists, so it starts biting when `feat/portal-notifications` reaches `main`).

**Interfaces:**
- Produces:
  - proxy: the `no-store` header on allowed responses for those paths, alongside the existing CSP;
  - `guard:` What's new: `SECTIONS` and `SEEN_SECTIONS` contain no `files` or `folders`;
  - `guard:` digest: no `.ts` under `src/lib/portal/digest/` references `"files"`, `"folders"` or `files/`;
  - `guard:` search: `src/lib/portal/search/load.ts` calls only `search_portal`, and the PGlite guard in Task 3 covers the function body;
  - push guard: once `portal.enqueue_push` exists, no trigger on `public.files` or `public.folders` calls it, and inserting a file into a sensitive folder adds no `push_outbox` row.
- [ ] **Step 1:** Write the tests. The proxy test fails first; the three `guard:` tests pass at once (label them so).
- [ ] **Step 2:** Run `npx vitest run src/proxy.test.ts src/lib/portal/seen src/lib/portal/digest src/lib/portal/search src/test/pg/sensitive-push-guard.test.ts`. Expected: the proxy test FAILS.
- [ ] **Step 3:** Implement the proxy header.
- [ ] **Step 4:** Run the same command. Expected: PASS (the push guard reports skipped on this branch).
- [ ] **Step 5:** Commit `test(portal): guards that sensitive file names stay out of search, alerts and digests`.

### Task 8: Privacy, access policy and e2e

**Files:**
- Modify:
  - `src/app/privacy/page.tsx` + `page.test.tsx`;
  - `docs/portal/ACCESS-POLICY-DRAFT.md`;
  - `docs/security/SECURITY-PLAN.md` (drop "Proposed, awaiting Dwayne" from the rows Dwayne approved at Gate 1; keep any he changed as he worded them);
  - `e2e/portal.spec.ts`; `e2e/overflow.spec.ts` (add the sensitive preview states and the record page preview).

**Interfaces:**
- Produces:
  - **Privacy line:** "If you open a sensitive folder in the staff portal, we record your name, what you opened and when. Super admins can see that record, and we delete it after 24 months." (or the period Dwayne chose at Gate 1);
  - **Access policy line:** "Sensitive folders (for example Altar Call and Intercession) open only for that ministry's members and super admins, each time with their own two-step code. Every open and download is recorded.";
  - **e2e** (skips without the staging env vars, as the suite does today): a member fixture opens a sensitive folder, sees the unlock screen, enters a code from a staging TOTP secret held in the staging env (never committed), sees the files, downloads one; a super admin fixture sees both rows on the record page; a leadership non-member gets 404 on the folder URL.
- [ ] **Step 1:** Add the failing privacy assertion.
- [ ] **Step 2:** Run `npx vitest run src/app/privacy`. Expected: FAIL.
- [ ] **Step 3:** Edit the page, docs and e2e specs.
- [ ] **Step 4:** Run `npm test`, then the e2e overflow and portal suites on a free port (`lsof -i :3100` first). Expected: PASS, 0 overflow.
- [ ] **Step 5:** Commit `docs(portal): sensitive folder privacy notice, access policy and e2e`.

### Task 9: Reviews, Design Office and verification (controller)

- [ ] **Step 1: Full checks.** Run `npx tsc --noEmit`, `npm test`, `npm run lint` (report only; note the existing error count first) and `npm run build`. Run the e2e overflow and portal suites on a free port. Expected: PASS, 0 overflow, every tap target 44 px or more.
- [ ] **Step 2: Code review.** Dispatch `code-reviewer` on `git diff origin/main...HEAD`. Fix every CRITICAL and HIGH finding, and MEDIUM where cheap. Re-run Step 1.
- [ ] **Step 3: Security review.** Dispatch `security-reviewer` (opus) with Review Focus items 1 to 7, both migrations, `unlock.ts`, `record.ts`, `actions.ts` and the proxy change. It must, in PGlite, try to list files, sign a storage link and write or delete record rows as each role (staff non-member, leadership, content admin, super admin, member) with stale, missing, future, non-`totp` and string `amr` claims, and report each result. Fix findings, then re-run Step 1.
- [ ] **Step 4: Design Office round** (`corex-creative-council`, "The Design Office"). Capture from the dev previews (`PORTAL_PREVIEW_FIXTURES=1`) at 390 and 1440 px:
  - the unlock screen: locked, wrong code, paused, no two-step, and the locked-again state;
  - the folder with the unlocked banner;
  - the library and ministry page with a locked card;
  - the admin folder editor with the Sensitive switch;
  - the access record page with a filter applied.

  Then:
  - run the stranded-word and overflow machine check first;
  - run the screen standards checklist on every state, and the Mark and System head on the lock mark and the unlock screen (it must read as calm and trustworthy, not alarming; pastoral staff will see it weekly);
  - fix to SHIP;
  - stamp `10_Active_Clients/kclc/LEDGER.md` with `Design Office: SHIP` for the sensitive folders screens.
- [ ] **Step 5: Verifier pass.** Dispatch `verifier` to check each spec goal and anti-goal against the code and evidence, including a walk-through on `next dev` with fixtures: a member unlocks, opens, downloads; the record shows three rows; after the window passes (fake clock in PGlite, real UI timer in preview) the folder is locked again; a leadership fixture gets 404. Prove the server with `curl -s -o /dev/null -w "%{http_code}"`.
- [ ] **Step 6:** Commit the fixes. Don't push or merge. Report to Dwayne with the planner decisions and any open questions still unanswered.

### Task 10: Rollout (only after Dwayne approves)

**Files:** none (operations). Each step waits for Dwayne's explicit go-ahead in his own message; no agent message counts as approval.

- [ ] **Step 1:** Confirm every migration before `20261225000100` is live in the Canada Central project (`npx supabase migration list`), including `feat/portal-notifications`' `20261224*` if it merged first. If `20261224*` isn't live yet, this branch can still go first: its migrations don't depend on them.
- [ ] **Step 2:** With Dwayne's approval, push `20261225000100` and `20261225000200` (`npx supabase db push`).
- [ ] **Step 3 (hard pre-merge gate):** Merging to `main` deploys, so Step 4 doesn't start until all of these pass and are recorded:
  - `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'folders' and column_name = 'sensitive';` returns one row;
  - `select has_table_privilege('authenticated', 'public.sensitive_access_log', 'insert');` is `false`;
  - `select polname from pg_policy where polname like '%sensitive%' order by 1;` lists `files_sensitive_delete`, `files_sensitive_insert`, `files_sensitive_select`, `portal_files_sensitive_delete`, `portal_files_sensitive_insert`, `portal_files_sensitive_select`, `sensitive_access_log_mfa_gate`, `sensitive_access_log_select`;
  - `select jobname from cron.job where jobname = 'portal-prune-sensitive-log';` returns one row;
  - `select count(*) from public.folders where sensitive;` is `0` (nothing changes for anyone until a super admin flips a folder).
- [ ] **Step 4:** Only then merge `feat/sensitive-folders` to `main` (`git remote -v` first) and let Vercel deploy. Check the deployment is Ready.
- [ ] **Step 5: Set up the folders,** with Dwayne or an admin he names:
  - if the Altar Call and Intercession ministries don't exist, an admin creates them in `/portal/admin/ministries` (with "writes a plan" as Dwayne decided at Gate 1);
  - an admin adds their approved members;
  - an admin creates one ministry folder for each;
  - a super admin turns on Sensitive for each folder.
- [ ] **Step 6: Smoke test production:**
  - a member opens the folder, enters a code, sees the files, downloads one;
  - a leadership account that isn't a member gets the 404 page at the folder URL and doesn't see the card in Files;
  - a super admin sees the unlock, open and download rows on `/portal/admin/sensitive-access`;
  - `curl -s -o /dev/null -w "%{http_code}"` on `/portal/files` while signed out returns a redirect (307), and the response has `Cache-Control: private, no-store`.

  Record the results in `10_Active_Clients/kclc/LEDGER.md`.
