# Sensitive Folders Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A super admin can mark a ministry folder as sensitive (Altar Call, Intercession). Only that ministry's approved members and super admins can open it, and only within 15 minutes of entering their own 6-digit two-step code on the unlock screen. Every attempt, unlock, open, view, download, upload, delete and lock is recorded by name, and super admins can read the record.

**Architecture:**
- **Unlock:** a server action checks the code with `supabase.auth.mfa.challengeAndVerify` on the cookie-bound client, then writes a `sensitive_unlocks` row (person, session, folder) through the service role. RLS and storage policies require a current row (15 minutes, fixed). "Lock now" deletes the person's rows.
- **Data:** `folders.sensitive`, recreated `can_see_folder` / `can_upload_to` / `can_manage_folder` / `guard_ministry_plan` / `mfa_satisfied` / `my_access`, restrictive policies on `files` and `storage.objects`, a membership guard on `ministry_members`, and `public.sensitive_access_log`, written only by definer RPCs.
- **The record is the key:** files rows are readable only after a recorded open in the current unlock; storage signs a link only within 2 minutes of a recorded view or download of that exact path.
- **Pages:** an unlock screen, locked cards, a super-admin switch and a record page.

**Tech Stack:** Next.js 16.4.6 (App Router, `src/proxy.ts`, server actions), `@supabase/ssr` 0.12.7, `@supabase/supabase-js` 2.120.0, Supabase Postgres with RLS, TypeScript strict, Zod 4, Vitest with PGlite (`src/test/pg`), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-sensitive-folders-design.md`

**Branch:** `feat/sensitive-folders` (worktree `kclc-website-sensitive-folders`), cut from `origin/main` at `c182fde`. `feat/portal-notifications` is built in parallel and uses `20261224*` migrations; this branch uses `20261225000100` onward only. Both edit `docs/security/SECURITY-PLAN.md` and `src/lib/portal/database.types.ts`; whichever merges second rebases and keeps both.

## Global Constraints
- **Approved staff only, never volunteers.** Pending, declined and suspended people match nothing.
- **Who can open:** for a sensitive folder, `portal.is_member(ministry) or portal.is_super_admin()`, and `portal.current_unlock(folder) is not null`. Leadership and content admins don't match.
- **Only the unlock screen unlocks.** A `sensitive_unlocks` row is written only by `portal.grant_sensitive_unlock`, `service_role` only, called by `unlockSensitiveFolder` after `challengeAndVerify` succeeds. A sign-in code, a cookie or a client value never unlocks anything. The window is fixed at 15 minutes from `unlocked_at` (database time).
- **Membership of a sensitive ministry is super-admin only** (`guard_sensitive_membership`), confirmed by Dwayne on December 16, 2026.
- **No signed link without a record.** `downloadUrl`, `viewUrl`, `finishUpload`, `abandonUpload` and `deleteFile` call `log_sensitive_access` first; if it fails they stop.
- **No names out of context.** A sensitive folder's file names never reach search, What's new, the digest, push alerts, emails, page titles or any logger. Folder names reach only members and super admins.
- **The admin client is used for exactly one call:** `grant_sensitive_unlock`. Every other read and write uses the cookie-bound client so RLS decides.
- **SQL:**
  - Refusals raise 42501, bad arguments 22023, failed checks 23514.
  - Definer functions use `set search_path = ''`. Revoke first, then grant explicitly.
  - Follow the comment-header style of `20261222000400_portal_retention.sql`.
  - Recreate functions with `create or replace`, the exact current signature, and the latest body as the starting point (cited per function in Task 3).
  - Triggers that guard API writes check `current_user in ('anon', 'authenticated')`. No session settings or flags open them.
- **Migrations are local only**, tested in PGlite, until the Task 11 rollout. Never use `--remote` or `db push` before then. `database.types.ts` is hand-edited.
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
1. **Unlock forgery.** No path writes `sensitive_unlocks` except `grant_sensitive_unlock` from the server action after a verify. Other sessions and other folders aren't unlocked. 16 minutes is locked. Owner: Tasks 3 and 6.
2. **The record can't be skipped.** No files row and no storage signature or delete without the right record row. Owner: Tasks 3 and 4.
3. **Membership.** A content admin can't change a sensitive ministry's members. Owner: Task 3.
4. **Narrowed visibility.** Leadership and content admins see nothing of a sensitive folder; turning the flag off restores them. Owner: Task 3.
5. **The record can't be changed.** `authenticated` has no write; only super admins at aal2 read it. Owner: Task 4.
6. **Throttle is atomic.** Concurrent attempts can't pass five. Owner: Task 4.
7. **Leaks.** Search, What's new, digest, push, attachments, plan files, thumbnails, titles, prefetch, logs, cache. Owner: Tasks 6 to 8.
8. **Deploy order and rollback.** Owner: Task 11.

---

### Task 0: Set up the branch

**Files:** none.

- [ ] **Step 1:** In `kclc-website-sensitive-folders`, run `git status` and `git log --oneline -3`. Expected: branch `feat/sensitive-folders` with the spec and plan commits on top of `c182fde`.
- [ ] **Step 2:** Run `git fetch origin` and `git log origin/main --oneline | head -5`. If `main` has moved, `git rebase origin/main`.
- [ ] **Step 3:** Run `ls supabase/migrations | tail -3` and `git ls-tree -r --name-only feat/portal-notifications supabase/migrations | tail -3`. Confirm nothing at or after `20261225000100` exists on either. If something does, stop and tell the controller.
- [ ] **Step 4:** Run `npm ci`, `npx tsc --noEmit` and `npm test`. Expected: PASS before any change.

### Task 1: Gate 1, SECURITY-PLAN (shown to Dwayne before any code)

**Files:**
- Modify: `docs/security/SECURITY-PLAN.md` (sections 1, 2, 3 and 4)

**Interfaces:**
- Produces the spec's "Data rules (Gate 1)" additions verbatim, marked "Proposed, awaiting Dwayne", including the honest trade-off line on the server-written unlock.
- A "Confirmed by Dwayne, December 16, 2026" box with the five settled rules from the spec (super-admin-only membership, leadership and pastors off the team lose sight, two-step required for sensitive-ministry members, 24-month record, Updates, events and forum posts stay visible). These are settled, not up for approval.
- A "Decided by the planner, for approval" box with the spec's ten planner decisions.

- [ ] **Step 1:** Edit the file.
- [ ] **Step 2:** Commit `docs(security): Gate 1 rows for sensitive folders`.
- [ ] **Step 3 (hard gate):** The controller shows Dwayne the Gate 1 diff and the ten planner decisions, and asks him to approve both. Stop here. Start Task 2 only after Dwayne's explicit approval in his own message. If he overrules a planner decision, record it in the spec's Decisions section, adjust the affected tasks, and commit `docs(portal): sensitive folders Gate 1 approval`.

### Task 2: Prove the platform facts the design relies on

**Files:**
- Create: `docs/portal/research/2026-12-sensitive-folders-proof.md`; a throwaway TOTP script in the session scratchpad (not committed).

- [ ] **Step 1: Pick the instance.** Ask the controller: a local stack (`npx supabase start`; check `docker info` first) or the staging project (needs Dwayne's go-ahead). Never production.
- [ ] **Step 2: Versions.** Record the local Auth version (`curl -s <local api>/auth/v1/health`) and the hosted one (`curl -s https://<project-ref>.supabase.co/auth/v1/health` with the publishable key header; the key name, never its value, goes in the doc). If they differ by a minor version or more, note it and run Steps 4 and 5 on staging too.
- [ ] **Step 3: TOTP codes.** Generate codes with `oathtool --totp -b <secret>` if installed (`which oathtool`), else a 20-line Node script using `crypto.createHmac("sha1", ...)` per RFC 6238 (30-second step, 6 digits, base32 secret). The secret comes from the enrol response for a throwaway test user and is never written to the repo.
- [ ] **Step 4: Session side effect (critic I-4).** Sign the test user in on two clients at `aal1` (password only, factor enrolled). Run `challengeAndVerify` on client A. Then call `getUser()` and `refreshSession()` on client B. Record whether B's session survives. Repeat with B already at `aal2` and record the result.
- [ ] **Step 5: Storage sees the claims (critic I-6).** In the local database, create a temporary table and a temporary restrictive select policy on `storage.objects` for a scratch bucket that requires `exists (select 1 from tmp_allow where profile_id = auth.uid() and session_id = (auth.jwt() ->> 'session_id')::uuid)`. Upload one object as the test user. With a matching row, `createSignedUrl` succeeds; with the row deleted, it fails; with a row for a different `session_id`, it fails. Then check the value Task 6 step 8 relies on: right after `challengeAndVerify` on a server-side client with a cookie store, read `session_id` from `getClaims()`; hand the resulting cookies to a second client standing in for the browser's next request and read `session_id` from its `getClaims()` (and again after `refreshSession()`). All three must be equal. Record the results, then drop the policy, table and bucket.
- [ ] **Step 6:** Expected: Step 5 behaves as described. If storage doesn't pass `session_id`, stop and tell the controller; the fallback is to key unlocks on `profile_id` and `folder_id` only (one unlock covers that person's every session) and say so in the spec. Two-step stays required for sensitive-ministry members either way (Dwayne confirmed it); write down what Step 4 showed so the reason is on record.
- [ ] **Step 7:** Delete the test user. Commit `docs(portal): platform proof for sensitive folders`.

### Task 3: Migration 1: flag, unlocks, visibility, policies, membership guard

**Files:**
- Create:
  - `supabase/migrations/20261225000100_portal_sensitive_folders.sql`;
  - `src/test/pg/sensitive-folders.test.ts`;
  - `docs/portal/rollback/20261225-sensitive-folders-revert.sql` (drafted, not applied, not in `supabase/migrations/`).
- Modify: `src/test/pg/db.ts` (`asUser` gains `opts.sessionId?: string`, put in the claims as `session_id`; default a fixed UUID per user).

**Interfaces:**
- Produces:
  - **Column** `public.folders.sensitive boolean not null default false`, check `folders_sensitive_ministry_only`.
  - **Trigger** `portal.guard_folder_sensitive()`, invoker, before insert, update or delete on `folders`, as in the spec (no session setting; reads only `old` and `new`; delete branch uses definer `can_manage_people()`).
  - **Table** `public.sensitive_unlocks` with the spec's columns, RLS on, no policies, `revoke all` from `public, anon, authenticated`, `grant select, insert, delete` to `service_role`, index on `(profile_id, session_id, folder_id, unlocked_at desc)`.
  - **Functions:** `portal.sensitive_unlock_window()`, `portal.folder_is_sensitive(uuid)`, `portal.ministry_has_sensitive_folder(uuid) returns boolean` (definer, for the membership guard), `portal.current_unlock(uuid) returns uuid`, `portal.can_open_sensitive(uuid)`, `portal.grant_sensitive_unlock(uuid, uuid, uuid) returns uuid` (writes the unlock; the record row is added in Task 4 by recreating it), `portal.lock_my_sensitive_folders() returns void`, `portal.set_folder_sensitive(uuid, boolean) returns void` (audit detail `{ on, members }`).
  - **Recreated, from their latest bodies:**
    - `portal.can_see_folder(folder uuid)` from `20261214000200_portal_content.sql` lines 91 to 106;
    - `portal.can_upload_to(folder uuid)` from `20261215001400_portal_leads_upload_church_wide.sql` lines 25 to 51, keeping its revoke and grant lines;
    - `portal.can_manage_folder(folder uuid)` from `20261214000200_portal_content.sql` lines 125 onward;
    - `portal.guard_ministry_plan()` from `20261215000200_portal_plans.sql` lines 75 to 116, adding the sensitive `file_id` refusal (22023);
    - `portal.mfa_satisfied()` from `20261215001500_portal_super_admin.sql`, adding: false at `aal1` for an approved member of a ministry owning a sensitive folder;
    - `portal.my_access()`: drop and recreate with its current columns (as last recreated on `main`; check `20261223000100_portal_staff_birthdays.sql`) plus `sensitive_member boolean`, re-granted the same way.
  - **Membership trigger** `portal.guard_sensitive_membership()`, invoker (no security definer, so `current_user` tells API roles apart), before insert, update or delete on `public.ministry_members`. It calls the new definer helper **`portal.ministry_has_sensitive_folder(p_ministry uuid) returns boolean`** (stable, `search_path = ''`) for the old and new ministry, because a plain query would go through RLS and miss a folder the content admin can't see. Grant the helper to `authenticated` (the invoker trigger runs as them) and `service_role`; revoke from `anon`.
  - **Policies (restrictive):** `files_sensitive_insert`, `files_sensitive_delete`, `portal_files_sensitive_insert`. Argument-free helpers in any policy are wrapped as `(select portal.<fn>())` so they run once per statement. The select and storage delete policies need the record, so they come in Task 4.
  - **Rollback draft:** restores the six recreated functions' previous bodies, drops the policies and triggers from Tasks 3 and 4, keeps `sensitive_access_log`.
- [ ] **Step 1: Write the failing PGlite tests.** Fixture: ministry "Altar Call" with a lead, a team member, a staff non-member, a leadership non-member, a content admin, a super admin non-member, a pending member and a suspended member; a sensitive folder with two files; a non-sensitive ministry "Hospitality" with its own folder. Insert unlock rows as the superuser with chosen `unlocked_at` and `session_id`.
  - **Unlocks:**
    - `an unlock 14 minutes old for this session and folder makes can_open_sensitive true; at 16 minutes false`;
    - `an unlock for another session_id or another folder doesn't count`;
    - `authenticated can't select, insert or delete sensitive_unlocks`;
    - `grant_sensitive_unlock isn't executable by authenticated; as service_role it refuses a non-member and a non-sensitive folder with 42501 and inserts for a member`;
    - `lock_my_sensitive_folders deletes only the caller's rows`.
  - **Who:**
    - `leadership, the content admin, the staff non-member, the pending member and the suspended member see no folder row`;
    - `the super admin non-member sees the folder`;
    - `can_upload_to is true for a team member with an unlock and false without one`;
    - `can_manage_folder is true for the lead with an unlock, false for the team member and the content admin`;
    - `turning sensitive off restores leadership's view`.
  - **Membership guard:**
    - `a content admin's insert, update and delete on Altar Call's members raise 42501`;
    - `a super admin at aal2 succeeds`;
    - `a content admin can still change Hospitality's members`;
    - `ministry_has_sensitive_folder is true for Altar Call when called as a content admin who can't see the folder, and false for Hospitality`;
    - `guard: the membership and folder guard triggers are not security definer` (read `prosecdef` from `pg_proc`);
    - `offboard_person still removes an Altar Call membership`.
  - **Folder guard:**
    - `inserting a folder with sensitive = true as authenticated raises 42501`;
    - `a direct update of sensitive by a super admin raises 42501`;
    - `changing ministry_id or visibility of a sensitive folder raises 42501`;
    - `a content admin deleting the (emptied) sensitive folder deletes nothing or raises 42501; a super admin at aal2 can delete it once empty`;
    - `guard: a content admin can't delete Altar Call (no delete grant on ministries) and a folder with files can't be deleted by anyone (on delete restrict)`.
  - **Flag:**
    - `set_folder_sensitive raises 42501 for a content admin and for a super admin at aal1 past their date`;
    - `raises 22023 for an unknown folder and for a church-wide folder`;
    - `raises 23514 when a file has a post_id, and when a ministry_plans.file_id points into the folder`;
    - `writes one folder.sensitive audit row whose detail lists the approved member ids and has no folder name`.
  - **Writes:**
    - `inserting a files row with a post_id into a sensitive folder is refused`;
    - `guard_ministry_plan refuses a file_id in a sensitive folder with 22023`.
  - **Two-step:**
    - `mfa_satisfied is false for an Altar Call staff member at aal1 and true at aal2`;
    - `my_access().sensitive_member is true for Altar Call members only, and false for everyone once the flag is off`.
  - **Grants:** `has_function_privilege('anon', ...)` is false for every new function; `grant_sensitive_unlock` is false for `authenticated`.
- [ ] **Step 2:** Run `npx vitest run src/test/pg/sensitive-folders.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Write the migration and the rollback draft.
- [ ] **Step 4:** Run `npx vitest run src/test/pg`. Expected: every suite PASSES, including `content`, `forum-uploads`, `plans`, `offboarding`, `super-admin`, `identity`, `birthdays` and `final-hardening` with the recreated functions.
- [ ] **Step 5:** Commit `feat(portal): sensitive folder flag, server-written unlocks and membership guard`.

### Task 4: Migration 2 and 3: record, tickets, throttle, retention

**Files:**
- Create:
  - `supabase/migrations/20261225000200_portal_sensitive_record.sql`;
  - `supabase/migrations/20261225000300_portal_sensitive_retention.sql`;
  - `src/test/pg/sensitive-record.test.ts`.

**Interfaces:**
- Produces:
  - **Type** `public.sensitive_access_kind`: `'unlock_attempt', 'unlock_failed', 'unlock', 'folder_open', 'view', 'download', 'upload', 'delete', 'lock'`.
  - **Table** `public.sensitive_access_log` with the spec's columns, indexes and the partial unique index `sensitive_access_log_one_open` on `(actor_id, folder_id, unlock_id) where kind = 'folder_open'`; RLS on; `sensitive_access_log_mfa_gate` (restrictive) and `sensitive_access_log_select` (`can_manage_people()`); `grant select` to `authenticated`, `grant select, delete` to `service_role`.
  - **Functions:** `portal.opened_in_unlock(uuid)`, `portal.has_read_ticket(text)`, `portal.has_delete_ticket(text)`, `portal.log_sensitive_access(public.sensitive_access_kind, uuid, uuid default null, text default null)`, `portal.begin_sensitive_unlock_attempt(uuid) returns boolean` (advisory lock, single guarded insert), `portal.record_sensitive_unlock_failure(uuid) returns void`.
  - **Recreated:** `portal.grant_sensitive_unlock` (adds the `unlock` record row) and `portal.lock_my_sensitive_folders` (adds `lock` rows).
  - **Policies (restrictive):** `files_sensitive_select`, `portal_files_sensitive_select`, `portal_files_sensitive_delete`.
  - **Constants in SQL:** ticket age `interval '2 minutes'`; attempt limit `5` in `interval '15 minutes'`; record retention `interval '24 months'`; unlock row retention `interval '1 day'`.
  - **Retention** (`000300`): `portal.prune_sensitive_access_log() returns integer`, `service_role` only; scheduled as `portal-prune-sensitive` at `'35 8 * * *'` inside the same `pg_available_extensions` check `20261222000900_portal_schedule_prune_logs.sql` uses (warn and skip without pg_cron; `cron.schedule` upserts by name).
- [ ] **Step 1: Write the failing PGlite tests:**
  - **The record is the key:**
    - `a member with an unlock but no folder_open in it lists zero files`;
    - `after log_sensitive_access('folder_open') they list both files`;
    - `a folder_open from a previous unlock doesn't count`;
    - `three folder_open calls in one unlock leave one row`;
  - **Tickets:**
    - `storage select on a sensitive object fails with no ticket`;
    - `passes within 2 minutes of a download, and of a view; fails at 3 minutes; fails for a ticket on another path; fails for a ticket from a previous unlock`;
    - `a delete ticket doesn't pass storage select`;
    - `an upload ticket passes storage select while no files row has the path, and stops passing once one does`;
    - `storage delete fails without a delete ticket and passes with one`;
  - **`log_sensitive_access`:**
    - `refuses a non-member and an expired unlock with 42501`;
    - `download takes the path from the files row and refuses a file from another folder with 22023`;
    - `delete raises 42501 for a team member and works for the lead`;
    - `upload refuses a path outside the folder and a path that already has a files row with 22023`;
    - `refuses unlock_attempt, unlock_failed, unlock and lock kinds with 22023`;
    - `stamps unlock_id and snapshots actor, folder and file names`;
  - **Throttle:**
    - `begin_sensitive_unlock_attempt returns true five times, then false`;
    - `attempts older than 15 minutes stop counting` (aged rows inserted as the superuser);
    - `two transactions racing at four attempts can't both insert` (open two PGlite connections or run the two calls inside explicit transactions in sequence holding the first open; if PGlite can't hold two sessions, assert the `pg_advisory_xact_lock` call is present in the function body and say so in the test name with `guard:`);
    - `record_sensitive_unlock_failure writes unlock_failed for a member and raises 42501 for a non-member`;
  - **Record access:**
    - `authenticated insert, update and delete on sensitive_access_log are refused`;
    - `a content admin and leadership read zero rows; a super admin at aal2 reads them; a super admin at aal1 past their date reads none`;
  - **Grant and lock rows:** `grant_sensitive_unlock writes an unlock row; lock_my_sensitive_folders writes a lock row per ended unlock`;
  - **Retention:** `prune_sensitive_access_log deletes record rows older than 24 months and unlock rows older than a day; authenticated can't execute it`;
  - **Guards:**
    - `guard: the only triggers on files and folders are the existing audit triggers plus guard_folder_sensitive`;
    - `guard: portal.search_portal's source mentions neither files nor folders`;
    - `select polname from pg_policy where polname like '%sensitive%'` returns exactly the eight names in the spec.
- [ ] **Step 2:** Run `npx vitest run src/test/pg/sensitive-record.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Write both migrations, and extend the rollback draft.
- [ ] **Step 4:** Run `npx vitest run src/test/pg`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(portal): sensitive access record as the key, atomic attempt limit and retention`.

### Task 5: Types and pure rules

**Files:**
- Create: `src/lib/portal/files/sensitive.ts` + `sensitive.test.ts`.
- Modify: `src/lib/portal/database.types.ts` (`folders.sensitive`, `sensitive_unlocks`, `sensitive_access_log`, `sensitive_access_kind`, `my_access.sensitive_member`, every new RPC with Args typed `| null` where SQL accepts null); `scripts/types-header.txt` (notes: `sensitive_unlocks` and `sensitive_access_log` have no `authenticated` write grant; `sensitive_unlocks` has no `authenticated` read).

**Interfaces:**
- Produces in `sensitive.ts` (pure, no I/O):
  - `SENSITIVE_UNLOCK_MINUTES = 15`, `UNLOCK_ATTEMPT_LIMIT = 5`;
  - `unlockInputSchema`: `z.object({ folderId: z.uuid(), code: z.string().regex(/^\d{6}$/) })`, after stripping spaces from `code`;
  - `lockAt(unlockedAt: Date): Date`;
  - `formatLockTime(at: Date): string`, Toronto time, "3:42 p.m." style, from a static table;
  - `SENSITIVE_COPY`: every string from the spec's "Screens and copy" table, verbatim;
  - `SENSITIVE_KIND_LABELS`: the record page labels (`unlock_attempt` "Code attempt", `unlock_failed` "Wrong code", `unlock` "Entered code", `folder_open` "Opened folder", `view` "Viewed file", `download` "Downloaded file", `upload` "Uploaded file", `delete` "Deleted file", `lock` "Locked").
- [ ] **Step 1: Write the failing tests:**
  - `SENSITIVE_UNLOCK_MINUTES` equals the minutes in `sensitive_unlock_window()` in `20261225000100_portal_sensitive_folders.sql` (read the file, match `interval '15 minutes'`);
  - `UNLOCK_ATTEMPT_LIMIT` matches the `< 5` in `20261225000200_portal_sensitive_record.sql`;
  - `formatLockTime` gives "11:58 p.m." for `2027-03-04T04:58:00Z`, handles March 14, 2027, and gives the same output under `TZ=Pacific/Kiritimati`;
  - `unlockInputSchema` accepts "123 456" and refuses "12345", "1234567", "12a456" and a non-UUID;
  - `SENSITIVE_KIND_LABELS` covers every enum value;
  - `SENSITIVE_COPY` has no em dash.
- [ ] **Step 2:** Run `npx vitest run src/lib/portal/files/sensitive.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement and update the types.
- [ ] **Step 4:** Run the same test and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(portal): sensitive folder types, window, labels and copy`.

### Task 6: Server: unlock and lock actions, loads, file actions, two-step gate

**Files:**
- Create: `src/lib/portal/files/unlock.ts` + `unlock.test.ts`; `src/lib/portal/files/record.ts` + `record.test.ts` (server-only wrapper for `log_sensitive_access`).
- Modify:
  - `src/lib/portal/files/load.ts` + `load.test.ts`; `src/lib/portal/files/actions.ts` + `actions.test.ts`; `src/lib/portal/files/upload.ts`; `src/lib/portal/files/view.ts` + `view.test.ts`;
  - `src/lib/portal/updates/view.ts` + test (`attachFolderFor` skips sensitive);
  - `src/lib/portal/access.ts` + `access.test.ts`, `src/proxy.ts` + `src/proxy.test.ts` (`sensitiveMember` feeds `mfaDue`).

**Interfaces:**
- Consumes: Task 3 and 4 RPCs, Task 5 schema and copy, `filesCaller`, `createPortalAdminClient` (`src/lib/portal/supabase/admin.ts`), `allowed`.
- Produces:
  - **`unlockSensitiveFolder(input): Promise<UnlockResult>`** (`"use server"`), `UnlockResult = { ok: true; until: string } | { ok: false; reason: "invalid" | "not_found" | "paused" | "no_factor" | "wrong_code" | "error"; message: string }`. Order, each a test:
    1. `unlockInputSchema`; failure is `invalid`;
    2. `filesCaller()`; none is the signed-out copy;
    3. `allowed(caller, "can_see_folder", folderId)` and `folder_is_sensitive`; either false is `not_found`;
    4. `begin_sensitive_unlock_attempt(folderId)`; false is `paused`;
    5. `caller.supabase.auth.mfa.listFactors()`; the first factor with `factor_type === "totp"` and `status === "verified"`; none is `no_factor`;
    6. `caller.supabase.auth.mfa.challengeAndVerify({ factorId, code })` on the cookie-bound client;
    7. on an error: `record_sensitive_unlock_failure(folderId)`, then `wrong_code`. Supabase error text never reaches the result;
    8. on success: `caller.supabase.auth.getClaims()`; take `sub` (must equal `caller.uid`) and `session_id`; then `createPortalAdminClient().schema("portal").rpc("grant_sensitive_unlock", { p_profile, p_session, p_folder })`; `until` is now plus `SENSITIVE_UNLOCK_MINUTES`. Any failure here is `error`, and no unlock exists.
  - **`lockSensitiveFolders(): Promise<ActionResult>`**: calls `lock_my_sensitive_folders()` and `revalidatePath("/portal/files", "layout")`.
  - **`loadFolder`** gains `{ kind: "locked"; folder: FolderCard; hasFactor: boolean }` for a sensitive folder with no current unlock. With one, it calls `logSensitive("folder_open", folderId)` before reading files; `FolderData` gains `lockAt: string | null`. A failed log call returns `error`, not files.
  - **`readFolderForMetadata(folderId)`**: wrapped in React `cache()`, reads only `id, name, sensitive` with the cookie-bound client and never logs. `generateMetadata` uses it and returns "Locked folder" for any sensitive folder.
  - **`loadLibrary`** search adds `.not("folder_id", "in", "(<sensitive ids>)")` from the folder rows it already read.
  - **`downloadUrl` / `viewUrl`:** for a sensitive folder, `logSensitive("download" | "view", folder, file)` first; on failure the locked-again copy and no link.
  - **`finishUpload` / `abandonUpload`:** for a sensitive folder, `logSensitive("upload", folder, null, path)` before `checkStoredObject` / `removeAbandoned`. `beginUpload` refuses a `postId` for a sensitive folder.
  - **`deleteFile`:** for a sensitive folder, `logSensitive("delete", folder, file)` before the row delete.
  - **`entriesWithThumbs`:** no thumbnails for rows in a sensitive folder.
  - **Proxy:** `AccessInput.sensitiveMember?: boolean` from `my_access().sensitive_member` (a missing key counts as false and logs once, like `detailsAnsweredFrom`); `mfaDue` is true when it's true, regardless of role or date.
  - No new code passes a folder or file name to any logger.
- [ ] **Step 1: Write the failing tests** (mock the clients as `actions.test.ts` does):
  - unlock: each of the eight steps; `"123 456"` accepted; an unverified factor alone is `no_factor`; a wrong code calls `record_sensitive_unlock_failure` once and never the admin client; success calls `challengeAndVerify` before the admin client, and the admin client is called with the `session_id` from `getClaims()`; a `getClaims()` `sub` that differs from `caller.uid` is `error`; the Supabase error message never appears in the result;
  - `guard:` the admin client is imported only by `unlock.ts` within `src/lib/portal/files/`;
  - `lockSensitiveFolders` calls the RPC;
  - `loadFolder` returns `locked` without reading `files`; returns `error` when the open log fails; logs `folder_open` when unlocked;
  - `readFolderForMetadata` never calls `log_sensitive_access`;
  - `downloadUrl` / `viewUrl` never call `createSignedUrl` when logging fails;
  - `loadLibrary` search excludes a sensitive folder's file;
  - `entriesWithThumbs` signs nothing for a sensitive row;
  - `attachFolderFor` skips sensitive folders;
  - access: `sensitiveMember` at `aal1` goes to verify (with a factor) or setup (without); `sensitiveMember` false keeps today's staff behaviour; proxy: a row without the key counts as false and logs a notice;
  - `guard:` a spy on `console.error` during every new failure path sees no fixture folder or file name.
- [ ] **Step 2:** Run `npx vitest run src/lib/portal/files src/lib/portal/updates src/lib/portal/access.test.ts src/proxy.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(portal): unlock and lock actions, logged access and two-step for sensitive ministries`.

### Task 7: Screens: unlock, locked card, admin switch, membership notice, record page

**Files:**
- Create:
  - `src/components/portal/files/SensitiveUnlock.tsx` + test;
  - `src/components/portal/files/UnlockedBanner.tsx` + test;
  - `src/app/portal/admin/sensitive-access/page.tsx`;
  - `src/components/portal/admin/SensitiveAccessScreen.tsx` + test;
  - `src/lib/portal/admin/sensitive-access-load.ts` + test;
  - `src/app/portal/preview/files/sensitive/page.tsx` (`?state=locked|wrong|paused|no_factor|unlocked|expired`).
- Modify:
  - `src/app/portal/files/[folderId]/page.tsx` (`SensitiveUnlock` for `locked`; `generateMetadata` via `readFolderForMetadata`);
  - `src/components/portal/files/FolderScreen.tsx` + test (banner with "Lock now", no thumbnails, hide the list at `lockAt`, then `router.refresh()`);
  - `src/components/portal/files/LibraryScreen.tsx` + test (lock mark, "Needs your code", no count, `prefetch={false}`);
  - `src/app/portal/ministries/[slug]/page.tsx`, `src/lib/portal/updates/load.ts` (`loadMinistry` skips `loadFolder` for sensitive folders and passes a locked card with `prefetch={false}`);
  - `src/components/portal/admin/FolderEditor.tsx`, `src/lib/portal/admin/content-actions.ts` + test (`setFolderSensitive(folderId, on)`: `requireSuperAdmin()`, Zod, `set_folder_sensitive`; switch for super admins on ministry folders only; 23514 maps to the attachments copy);
  - `src/components/portal/admin/MinistryMembers.tsx` + test, `src/lib/portal/admin/load.ts` (a sensitive ministry hides member controls from content admins and shows the notice; 42501 from the trigger maps to the same copy);
  - the admin nav (a "Sensitive folder record" link for super admins only);
  - `src/app/portal/admin/audit/page.tsx` + test (`ACTION_LABELS["folder.sensitive"] = "Sensitive folder switched"`).

**Interfaces:**
- Consumes: `unlockSensitiveFolder`, `lockSensitiveFolders`, `loadFolder`'s `locked` kind, `SENSITIVE_COPY`, `SENSITIVE_KIND_LABELS`, `formatLockTime`, `requireSuperAdmin` (`src/lib/portal/admin/guard.ts`).
- Produces:
  - **`SensitiveUnlock`** `{ folder; hasFactor; preview?: UnlockResult }`: title, intro with the folder name, the record notice, a 6-digit input (`inputMode="numeric"`, `autoComplete="one-time-code"`, `maxLength={6}`), "Unlock folder"; errors in `role="alert"`; paused disables the button; `no_factor` shows the setup link built with `safePortalNext`; success calls `router.refresh()`; the preview never calls the action.
  - **`UnlockedBanner`** `{ lockAt: string }`: the unlocked copy, a "Lock now" button calling `lockSensitiveFolders`, and a timer that flips to the locked-again copy at `lockAt`.
  - **`loadSensitiveAccess({ folderId?, before? })`**: `requireSuperAdmin()`, then the cookie-bound client selects `id, at, actor_name, kind, folder_name, file_name`, newest first, 100 per page, keyset on `id`; Zod uuid for `folderId`.
  - **`SensitiveAccessScreen`**: When (Toronto, "December 16, 2026, 3:27 p.m."), Who, What happened (`SENSITIVE_KIND_LABELS`), Folder, File; a folder filter; "Older".
- [ ] **Step 1: Write the failing tests:**
  - `SensitiveUnlock`: every state's copy verbatim; input attributes; paused disables; setup link `/portal/security/setup?next=%2Fportal%2Ffiles%2F<id>`; preview never calls the action (add it to `src/components/portal/preview-forms.test.tsx`);
  - `UnlockedBanner`: fake timers flip the copy at `lockAt`; "Lock now" calls the action;
  - `FolderScreen` hides file names after `lockAt`;
  - the folder page title is "Locked folder" for a sensitive folder;
  - `LibraryScreen` and the ministry page render sensitive cards with "Needs your code", no count and `prefetch={false}`;
  - the ministry page never calls `loadFolder` for a sensitive folder;
  - `setFolderSensitive` refuses without a super admin and maps 23514;
  - `FolderEditor` shows the switch only to super admins, only on ministry folders;
  - `MinistryMembers` hides controls from a content admin on a sensitive ministry and shows the notice;
  - `loadSensitiveAccess` refuses a content admin and pages by `id`;
  - the audit label exists; the preview page calls `notFound()` in production.
- [ ] **Step 2:** Run the new tests. Expected: FAIL.
- [ ] **Step 3:** Implement with `ui.tsx` primitives and brand colours only.
- [ ] **Step 4:** Run `npm test` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(portal): unlock screen, lock now, locked cards, sensitive switch and access record`.

### Task 8: Leak guards and the browser cache

**Files:**
- Modify: `src/proxy.test.ts`.
- Create: `src/lib/portal/seen/no-files.test.ts`, `src/lib/portal/digest/no-files.test.ts`, `src/lib/portal/search/no-files.test.ts`, `src/test/pg/sensitive-push-guard.test.ts`.

**Interfaces:**
- Produces (all `guard:`, since they pass on today's code):
  - `guard:` proxy: a signed-in allowed response for `/portal/files/<id>` and `/portal/admin/sensitive-access` carries `Cache-Control: private, no-store` (today's `finish()` sets it whenever a cookie goes out, and `PORTAL_SEEN_COOKIE` goes out on every signed-in request);
  - `guard:` What's new: `SECTIONS` and `SEEN_SECTIONS` contain no `files` or `folders`;
  - `guard:` digest: no `.ts` under `src/lib/portal/digest/` references `"files"`, `"folders"` or `files/`;
  - `guard:` search: `src/lib/portal/search/load.ts` calls only `search_portal`;
  - push guard: skips with a clear message until `portal.enqueue_push` exists; then no trigger on `files` or `folders` calls it, and inserting a file into a sensitive folder adds no `push_outbox` row.
- [ ] **Step 1:** Write the tests.
- [ ] **Step 2:** Run `npx vitest run src/proxy.test.ts src/lib/portal/seen src/lib/portal/digest src/lib/portal/search src/test/pg/sensitive-push-guard.test.ts`. Expected: PASS (they're guards), the push guard reports skipped on this branch.
- [ ] **Step 3:** Commit `test(portal): guards that sensitive file names stay out of search, alerts, digests and cache`.

### Task 9: Privacy, access policy and e2e

**Files:**
- Modify:
  - `src/app/privacy/page.tsx` + `page.test.tsx`;
  - `docs/portal/ACCESS-POLICY-DRAFT.md`;
  - `docs/security/SECURITY-PLAN.md` (drop "Proposed, awaiting Dwayne" from rows Dwayne approved; keep any he reworded as he worded them);
  - `e2e/portal.spec.ts`; `e2e/overflow.spec.ts` (the sensitive preview states and the record page preview).

**Interfaces:**
- Produces:
  - **Privacy line:** "If you open a sensitive folder in the staff portal, we record your name, what you opened and when. Super admins can see that record, and we delete it after 24 months.";
  - **Access policy line:** "Sensitive folders (for example Altar Call and Intercession) open only for that ministry's members and super admins, each time with their own two-step code. Only super admins can change who's on those ministries. Every open and download is recorded.";
  - **e2e** (skips without the staging env vars): a member fixture unlocks with a code from a staging TOTP secret held in the staging env (never committed), lists files, downloads one, presses "Lock now" and sees the lock screen; a super admin fixture sees the rows on the record page; a leadership non-member gets 404 at the folder URL.
- [ ] **Step 1:** Add the failing privacy assertion.
- [ ] **Step 2:** Run `npx vitest run src/app/privacy`. Expected: FAIL.
- [ ] **Step 3:** Edit the page, docs and e2e specs.
- [ ] **Step 4:** Run `npm test`, then the e2e overflow and portal suites on a free port (`lsof -i :3100` first). Expected: PASS, 0 overflow.
- [ ] **Step 5:** Commit `docs(portal): sensitive folder privacy notice, access policy and e2e`.

### Task 10: Reviews, Design Office and verification (controller)

- [ ] **Step 1: Full checks.** Run `npx tsc --noEmit`, `npm test`, `npm run lint` (report only; note the existing error count first) and `npm run build`. Run the e2e overflow and portal suites on a free port. Expected: PASS, 0 overflow, every tap target 44 px or more.
- [ ] **Step 2: Code review.** Dispatch `code-reviewer` on `git diff origin/main...HEAD`. Fix every CRITICAL and HIGH finding, and MEDIUM where cheap. Re-run Step 1.
- [ ] **Step 3: Security review.** Dispatch `security-reviewer` (opus) with Review Focus items 1 to 8, all three migrations, the rollback draft, `unlock.ts`, `record.ts`, `actions.ts` and the proxy change. In PGlite it must try, as each role (staff non-member, leadership, content admin, super admin, team member, lead), to list files, sign and delete storage objects, write or delete record rows, write `sensitive_unlocks`, change Altar Call's members and flip the flag, with no unlock, an expired unlock, another session's unlock and another folder's unlock, and report each result. Fix findings, then re-run Step 1.
- [ ] **Step 4: Design Office round** (`corex-creative-council`, "The Design Office"). Capture from the dev previews (`PORTAL_PREVIEW_FIXTURES=1`) at 390 and 1440 px:
  - the unlock screen: locked, wrong code, paused, no two-step, locked again;
  - the folder with the unlocked banner and "Lock now";
  - the library and ministry page with a locked card;
  - the admin folder editor with the Sensitive switch, and the members panel notice;
  - the access record page with a filter applied.

  Then:
  - run the stranded-word and overflow machine check first;
  - run the screen standards checklist on every state, and the Mark and System head on the lock mark and the unlock screen (calm and trustworthy, not alarming; pastoral staff will see it weekly);
  - fix to SHIP;
  - stamp `10_Active_Clients/kclc/LEDGER.md` with `Design Office: SHIP` for the sensitive folders screens.
- [ ] **Step 5: Verifier pass.** Dispatch `verifier` to check each spec goal and anti-goal against the code and evidence, including a walk-through on `next dev` with fixtures: a member unlocks, opens, downloads, locks; the record shows the rows; after the window passes (fake clock in PGlite, the UI timer in preview) the folder is locked; a leadership fixture gets 404. Prove the server with `curl -s -o /dev/null -w "%{http_code}"`.
- [ ] **Step 6:** Commit the fixes. Don't push or merge. Report to Dwayne with the results, and any planner decision he overruled at Gate 1 and how it was built.

### Task 11: Rollout (only after Dwayne approves)

**Files:** none (operations). Each step waits for Dwayne's explicit go-ahead in his own message; no agent message counts as approval.

- [ ] **Step 1: Migration order.** Run `npx supabase migration list` against the Canada Central project. If `feat/portal-notifications`' `20261224*` migrations aren't live, either push them first (if that branch is approved), or push this branch with `npx supabase db push --include-all`, which accepts an older pending timestamp later. This branch's migrations don't depend on `20261224*`.
- [ ] **Step 2:** With Dwayne's approval, push `20261225000100` to `20261225000300`.
- [ ] **Step 3 (hard pre-merge gate):** Merging to `main` deploys, so Step 4 doesn't start until all of these pass and are recorded:
  - `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'folders' and column_name = 'sensitive';` returns one row;
  - `select has_table_privilege('authenticated', 'public.sensitive_access_log', 'insert'), has_table_privilege('authenticated', 'public.sensitive_unlocks', 'select');` is `false, false`;
  - `select has_function_privilege('authenticated', 'portal.grant_sensitive_unlock(uuid, uuid, uuid)', 'execute');` is `false`;
  - `select polname from pg_policy where polname like '%sensitive%' order by 1;` returns these eight: `files_sensitive_delete`, `files_sensitive_insert`, `files_sensitive_select`, `portal_files_sensitive_delete`, `portal_files_sensitive_insert`, `portal_files_sensitive_select`, `sensitive_access_log_mfa_gate`, `sensitive_access_log_select`;
  - `select tgname from pg_trigger where tgname in ('guard_folder_sensitive', 'guard_sensitive_membership');` returns both;
  - `select * from portal.my_access() limit 0;` lists `sensitive_member`;
  - `select jobname from cron.job where jobname = 'portal-prune-sensitive';` returns one row;
  - `select count(*) from public.folders where sensitive;` is `0`.
- [ ] **Step 4:** Only then merge `feat/sensitive-folders` to `main` (`git remote -v` first; rebase on `main` and keep both branches' rows in `SECURITY-PLAN.md` and `database.types.ts` if notifications merged first). Let Vercel deploy and check the deployment is Ready.
- [ ] **Step 5: Set up the folders,** with Dwayne or an admin he names:
  - if Altar Call and Intercession don't exist, an admin creates the ministries (with "writes a plan" as Dwayne decided) and one ministry folder for each;
  - a super admin turns on Sensitive for each folder;
  - a super admin adds the approved members (membership is super-admin only from here);
  - members without two-step are sent to setup at their next visit (confirmed by Dwayne); tell Dwayne who that is from the people list before he flips the switch, so nobody is surprised.
- [ ] **Step 6: Smoke test production:**
  - a member unlocks the folder, sees the files, downloads one, presses "Lock now" and sees the lock screen;
  - a leadership account that isn't a member gets the 404 page at the folder URL and doesn't see the card in Files;
  - a content admin can't add themselves to Altar Call;
  - a super admin sees the attempt, unlock, open, download and lock rows on `/portal/admin/sensitive-access`;
  - `curl -s -o /dev/null -w "%{http_code}"` on `/portal/files` while signed out returns 307.

  Record the results in `10_Active_Clients/kclc/LEDGER.md`.
- [ ] **Rollback, if needed:** a super admin turns Sensitive off on every folder (immediate, no deploy). If the code must go: revert the app merge, then, with Dwayne's approval, copy `docs/portal/rollback/20261225-sensitive-folders-revert.sql` into a new timestamped migration and push it.
