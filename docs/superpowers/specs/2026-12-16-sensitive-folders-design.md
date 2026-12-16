# Sensitive folders: design

December 16, 2026. Status: revised after two critic reviews; Dwayne's confirmed answers recorded; Gate 1 approved by Dwayne on December 16, 2026 ("approved, start building the locked folders"), all ten planner decisions as written. Build in progress.

## Intent
Some ministry folders hold pastoral detail: names and prayer needs from the altar call, intercession lists. Ministry folders already limit who can see them, but anyone with a signed-in laptop left open can browse them, and nobody can tell afterwards who looked. Dwayne asked for a second lock on those folders. The lock is the person's own two-step code entered again, not a shared password, and every open and every download is recorded by name.

## Decisions
**By Dwayne, December 16, 2026 (binding)**
- A super admin can mark a folder as sensitive (for example Altar Call, Intercession).
- **Who can open it:** only that ministry's approved members, plus super admins. This builds on the existing ministry folders (`public.folders.visibility = 'ministry'`, `portal.can_see_folder`, the `files` RLS and the `portal-files` bucket from `20261214000200_portal_content.sql`).
- **The extra lock:** opening a sensitive folder, or any file in it, needs the person to enter their own 6-digit two-step code again. The unlock lasts about 15 minutes. No shared folder password.
- **The record:** every open of a sensitive folder and every file download is logged by name (who, what, when). Super admins can see it.
- **Enforcement** is on the server and in the database and storage policies (signed links only after a fresh check), never only in the page or the proxy.
- **No leaks:** sensitive folder names and file names never appear in portal search, What's new, push alerts or emails for people without access.
- **Access:** approved staff only, never volunteers. Canadian English, no em dashes.

**Confirmed by Dwayne, December 16, 2026 ("yes to all five, keep updates visible for now")**
1. **Membership of a ministry that owns a sensitive folder can be changed only by a super admin.** Otherwise a content admin could add themselves to Altar Call and read it. Enforced by a trigger on `ministry_members`.
2. **Leadership and pastors who aren't on the ministry team lose sight of a sensitive folder.** Today every ministry folder is visible to all leadership. Dwayne's rule ("only that ministry's approved members, plus super admins") narrows that. Turning the flag off restores the old rule.
3. **Two-step sign-in becomes required for every approved member of a ministry that owns a sensitive folder,** from their next portal visit, whatever their role. Their sessions are then always `aal2`, which avoids a side effect described under "The unlock flow".
4. **The record is kept 24 months,** the Corex default.
5. **Scope:** only Files are locked. Updates, events and forum posts from these ministries stay visible to all approved staff in this version, as they are today. Dwayne confirmed: keep them visible for now; locking them is a possible later follow-up.

**Decided by the planner (flagged for Dwayne; each is a Gate 1 line he can overrule)**
1. **The unlock lasts exactly 15 minutes from the moment the code is accepted,** doesn't extend with use, and covers only the folder it was entered for, on that one signed-in session.
2. **Entering a code at sign-in doesn't unlock anything.** Only a code entered on the unlock screen does.
3. **File names in sensitive folders never appear in the Files search box, even for members.** Search results are names out of context, on a screen people glance at with others nearby.
4. **The code is checked by a server action, not the browser,** so attempts can be counted. Five code attempts per person in 15 minutes, counted before the code is checked. An attempt that ended in an unlock doesn't count (fix wave, December 16).
5. **The record is also the key.** The database lists a sensitive folder's files only after it has recorded an open in the current unlock, and storage signs a link only within 2 minutes of a recorded view or download of that exact file.
6. **In-browser previews count as downloads** (recorded as "viewed"). Image thumbnails are off in sensitive folders.
7. **Only ministry folders can be sensitive.** They can't hold Updates attachments or be the Word file of a ministry plan.
8. **The record lives in its own table,** readable only by super admins. It snapshots the person's name, the folder name and the file name, so it still reads after a delete. Turning the flag on or off goes in the general audit log, with the member list at that moment.
9. **A "Lock now" button** ends the person's unlocks at once.
10. **Sensitive folder pages are sent with `Cache-Control: private, no-store`** (the proxy already does this for every signed-in response; a test pins it).

## Goals
- A member opens Altar Call, enters their code once, and works in the folder for 15 minutes.
- After 15 minutes, after "Lock now", or after signing out, no file name or file in the folder is reachable from that browser or session without a new code.
- A super admin can answer "who opened Intercession last week, and what did they download?" from one screen.
- Nothing about a sensitive folder reaches anyone outside its ministry and the super admins, through any surface.

## Non-goals
- No shared folder password, ever.
- No re-encryption of stored files beyond what Supabase Storage already does at rest.
- No access record for ministry leads in this version.
- No lock on Updates, events or forum posts (see Scope above).

## Anti-goals (a failure even if it works)
- A file name from a sensitive folder in search, What's new, a push alert, the weekly digest, an email, a page title before unlock, a server log line or an error message seen by someone without access.
- A signed link to a sensitive file created without a fresh unlock and a matching record row.
- An open, view or download that isn't in the record.
- A content admin adding themselves (or anyone) to a sensitive ministry.
- A volunteer, a pending person or a suspended person reaching the folder.
- Anyone editing or deleting the record through the API, super admins included.

## Where Altar Call and Intercession stand
Neither exists in the repo. There's no ministry or folder named "Altar Call" or "Intercession" in any migration, in the seed folders (`20261214000200_portal_content.sql`, lines 399 to 405), or in the December 15 ministry list (`docs/portal/data-changes/2026-12-15-ministry-list.sql`). They may have been created in production through `/portal/admin/ministries` since; that can't be checked from the repo. If they don't exist, an admin creates each ministry and its ministry folder, a super admin marks the folder sensitive, and then a super admin adds the members (membership is super-admin only from that point).

## How two-step works today
- `src/proxy.ts` calls `supabase.auth.getClaims()`, `portal.my_access()` and `supabase.auth.mfa.getAuthenticatorAssuranceLevel()` on every portal request. `decidePortalAccess` (`src/lib/portal/access.ts`) sends super admins, admins and leadership whose `mfa_required_from` date has arrived to `/portal/security/verify` or `/portal/security/setup` until the session is `aal2`.
- Staff (`church_role = 'staff'`) aren't required to have two-step today.
- In the database, `portal.mfa_satisfied()` (latest in `20261215001500_portal_super_admin.sql`) reads `auth.jwt() ->> 'aal'`. A restrictive policy using it sits on every portal table.
- Codes are entered in the browser today (`src/components/portal/TotpCodeForm.tsx`).

## The unlock: server-written, fixed 15 minutes
**Chosen after critic review: a row the server writes after a successful code check.**

| | Approach | Trade-off | Picked? |
|---|---|---|---|
| A | Read the `totp` entry of the JWT `amr` claim in RLS | Signed by Supabase Auth, no table. But a code entered at sign-in also counts, it depends on an inferred Auth behaviour (re-verify refreshing the timestamp), and it can't be ended early ("Lock now") | No |
| B | `public.sensitive_unlocks`, written only by the unlock server action through the service role after `challengeAndVerify` succeeds, keyed to person, session and folder | Only the unlock screen unlocks; "Lock now" is a delete; nothing depends on Auth internals. The database trusts the server action's write rather than an Auth signature, so a leaked service key could forge unlocks (it can already read every file, so this adds no new power) | **Yes** |

**`public.sensitive_unlocks`**

| Column | Notes |
|---|---|
| `id uuid` primary key | |
| `profile_id uuid not null` | FK `profiles`, on delete cascade |
| `session_id uuid not null` | The JWT `session_id` claim, read on the server from `getClaims()` after the verify |
| `folder_id uuid not null` | FK `folders`, on delete cascade |
| `unlocked_at timestamptz not null default now()` | Database time, never a client value |

- RLS on, no policies, `revoke all` from `public, anon, authenticated`; `service_role` gets select, insert, delete. Only definer functions read it.
- `portal.grant_sensitive_unlock(p_profile uuid, p_session uuid, p_folder uuid, p_factor uuid) returns uuid`, `service_role` only: re-checks that the profile is approved and is a member of the folder's ministry or a super admin, and that the folder is sensitive (42501 otherwise). Then the factor rule (fix wave, security H1): `portal.sensitive_factor_ready(p_profile, p_factor)` must hold, meaning the person has exactly one verified factor, it is `p_factor` (the TOTP factor the action just verified), and its first successful verification, as recorded in `portal.mfa_factor_ledger`, was at least 24 hours ago (`20261226000100`; before that it was `auth.mfa_factors.created_at`, which starts at enrolment), and none of the person's other verified factors was removed in the last 24 hours (security LOW-2: a removal restarts the day). No ledger row means refused. If not, it writes an `unlock_refused` record row and returns null (no raise, so the record row isn't rolled back). Otherwise it inserts the row, writes an `unlock` record row and returns the unlock id. This stops someone who has taken over a session from enrolling their own authenticator and opening a folder straight away.
- `portal.current_unlock(p_folder uuid) returns uuid`: the id of the newest row for `auth.uid()`, `(auth.jwt() ->> 'session_id')::uuid` and that folder with `unlocked_at >= now() - portal.sensitive_unlock_window()`, else null.
- `portal.sensitive_unlock_window()` returns `interval '15 minutes'` (immutable). The app constant `SENSITIVE_UNLOCK_MINUTES = 15` mirrors it, and a test checks they match.
- `portal.lock_my_sensitive_folders() returns void`, `authenticated`: deletes every row for `auth.uid()`. That's "Lock now".
- `portal.lock_my_session_sensitive_folders() returns void`, `authenticated`: deletes the caller's rows for the current `session_id` only, writing a `lock` row for each live one. `signOut` calls it before `auth.signOut({ scope: "local" })`; a failure is logged and sign-out goes ahead (fix wave, code review M1).
- Rows older than a day are deleted by the retention job.

**Why 15 minutes, fixed.** It's what Dwayne asked for. It matches the strictest re-authentication timeout in NIST SP 800-63B (15 minutes of inactivity at AAL3), applied as an absolute limit, which is stricter. It's long enough to read a prayer list and download a few files, and short enough that a laptop left open in the office locks itself within a quarter of an hour. A sliding window would need a "last used" value that any open tab could keep alive.

## The unlock flow
1. A member opens `/portal/files/<id>`. `loadFolder` reads the folder (RLS: members and super admins only; anyone else gets the same 404 as a folder that doesn't exist).
2. Sensitive with no current unlock: the page shows the unlock screen. No files are read.
3. They enter the code. The server action `unlockSensitiveFolder({ folderId, code })`:
   - checks the input with Zod (a UUID and exactly 6 digits);
   - checks `can_see_folder` and `folder_is_sensitive` (otherwise the 404 copy);
   - calls `portal.begin_sensitive_unlock_attempt(folderId)`, which takes `pg_advisory_xact_lock` on the caller and, in one transaction, counts their attempts in the last 15 minutes and inserts an `unlock_attempt` record row only if there were fewer than 5. Attempts followed by an `unlock` row for the same person and folder within 2 minutes don't count; wrong codes, refusals and attempts still pending do. False gives the "too many tries" copy, and the paused button re-enables on its own after 15 minutes. Counting before the check means parallel requests can't slip past the limit;
   - lists the person's factors on the cookie-bound server client and picks their verified TOTP factor (none: the "set up two-step" state);
   - calls `supabase.auth.mfa.challengeAndVerify({ factorId, code })` on the cookie-bound server client;
   - on failure, calls `portal.record_sensitive_unlock_failure(folderId)` (an `unlock_failed` row) and returns the wrong-code copy. Supabase error text never reaches the page;
   - on success, reads `session_id` from `getClaims()` and calls `grant_sensitive_unlock` with the admin client, passing the factor id it just verified. A null answer is the "factor too new" copy; nothing is unlocked and the page isn't refreshed.
4. The page reloads. `loadFolder` sees a current unlock, calls `log_sensitive_access('folder_open', folderId)` (which records one `folder_open` per person, folder and unlock; repeats are skipped), then reads the files. If the record fails, it checks the unlock again: gone means the unlock screen, still there means the error page.
5. View and download (fix wave, security M2): `viewUrl` and `downloadUrl` look up the file and call `log_sensitive_access('view' | 'download', folder, file)`. Then `signSensitiveLink` (`src/lib/portal/files/sensitive-sign.ts`, server-only) checks `portal.has_file_ticket(path)` as the caller (a `view` or `download` row by them for that path in the current unlock, no older than 2 minutes) and only then signs a 60-second link with the admin client. Members have no Storage select on sensitive objects for view or download, so they can't sign links themselves. If the log call or the ticket check fails, no link. A guard test keeps the admin client's use in files to `sensitive-sign.ts` and `unlock.ts`, and `sensitive-sign.ts` to `actions.ts`.
6. Upload: `finishUpload` and `abandonUpload` call `log_sensitive_access('upload', folder, null, path)` before reading object info. Delete: `deleteFile` calls `log_sensitive_access('delete', folder, file)` before removing the row and object.
7. When the 15 minutes pass, the page hides the list and shows "This folder locked again." Any action after that returns the same copy, because the database refuses.

**Side effect of `mfa.verify` (critic I-4).** A successful verify issues new tokens and, per Supabase Auth, ends the person's other sessions that are still `aal1`. For a staff member signed in at `aal1` on a phone and a laptop, unlocking on the laptop could sign the phone out. Because Dwayne confirmed that two-step is required for sensitive-ministry members (confirmed rule 3), their sessions are already `aal2`, so nothing else is signed out. Task 2 proves the behaviour on a real Supabase Auth before building on it.

**Two-step for sensitive-ministry members (confirmed rule 3).** `portal.my_access()` gains `sensitive_member boolean` (an approved member of any ministry that owns a sensitive folder). The proxy's `mfaDue` is true when it is, with no date grace, and `portal.mfa_satisfied()` is recreated to match. People without two-step are sent to `/portal/security/setup` at their next visit, as admins are today.

## Data design
Migrations `supabase/migrations/20261225000100_portal_sensitive_folders.sql` (flag, unlocks, visibility, policies, membership guard), `20261225000200_portal_sensitive_record.sql` (record, tickets, throttle) and `20261225000300_portal_sensitive_retention.sql` (prune and schedule). The parallel `feat/portal-notifications` branch uses `20261224*`; nothing here uses a `20261224` timestamp.

**`public.folders.sensitive boolean not null default false`**
- Check `folders_sensitive_ministry_only`: `not sensitive or visibility = 'ministry'`.
- `portal.guard_folder_sensitive()`, a before insert, update or delete trigger. It **runs as the caller (no security definer)**, the repo's convention for API guards (`20261214000200_portal_content.sql:166`, `20261215000100_portal_forum.sql:233`, `20261214000700_portal_hardening.sql:24`), so `current_user` tells API roles apart. It needs no lookup: it reads only `old` and `new`. When `current_user in ('anon', 'authenticated')` it raises 42501 if:
  - on insert, `new.sensitive` is true;
  - on update, `sensitive` changes;
  - on update of a sensitive folder, `ministry_id` or `visibility` changes;
  - on delete of a sensitive folder, the caller isn't `portal.can_manage_sensitive()` (a definer helper, so RLS doesn't hide anything from it).

**`portal.can_manage_sensitive()`** (fix wave, security M1): `portal.is_super_admin()` and the JWT `aal` claim is `aal2`. Every super-admin path on sensitive data uses it: the record's select policy, `set_folder_sensitive`, the folder delete guard and the membership guard. The server actions and the record page also call `requireAal2` (the switch, the record page, and adding or removing members of a ministry with a sensitive folder), so an `aal1` super admin gets the existing "Turn on two-step sign-in" copy rather than a database refusal.
  No setting or flag opens it: `set_folder_sensitive` is a definer function, so inside it `current_user` is the owner and the trigger lets it through. Trusted roles (service role, migration role) pass, as with the other guards.
- `portal.folder_is_sensitive(folder uuid)`, stable definer.

**Deleting a ministry or folder can't take sensitive files with it (critic question).** Checked in the migrations:
- `authenticated` has no delete on `public.ministries` (`revoke delete on public.ministries from authenticated`, `20261215001100_portal_ministry_delete_and_audit_targets.sql:22`), and `folders.ministry_id` is `on delete restrict` (`20261214000200_portal_content.sql:45`), so a ministry that still has a folder can't be deleted even by the service role without removing the folder first.
- `files.folder_id` is `on delete restrict` (`20261214000200_portal_content.sql:61`), so no folder with files can be deleted by anyone.
- `folders_admin_write` (`20261214000200_portal_content.sql:309`) is `for all` to content admins, but a content admin can't see a sensitive folder through `folders_select`, so their delete finds no row. The new delete branch of `guard_folder_sensitive` makes that explicit rather than leaving it to RLS visibility: only a super admin can delete a sensitive folder, and only an empty one.

**Membership guard (critic C-1).** `portal.guard_sensitive_membership()`, a before insert, update or delete trigger on `public.ministry_members`. It **runs as the caller (no security definer)**, so `current_user` tells API roles apart; a definer trigger would always see the owner and never fire. Its folder lookup can't be a plain query, because RLS hides a sensitive folder from a content admin, so it calls a new definer helper, `portal.ministry_has_sensitive_folder(p_ministry uuid) returns boolean` (stable, `search_path = ''`). When `ministry_has_sensitive_folder` is true for the affected ministry (old or new) and `current_user in ('anon', 'authenticated')` and not `portal.can_manage_sensitive()`, it raises 42501 ("Only a super admin can change who's on this ministry."). Offboarding (`offboard_person`, super admin) and the retention job (owner) are unaffected.

**Recreated visibility rules** (same names and signatures, `create or replace`):
- `portal.can_see_folder(folder)` (from `20261214000200`): unchanged for non-sensitive folders. For a sensitive folder: `portal.is_member(f.ministry_id) or portal.is_super_admin()`.
- `portal.can_upload_to(folder)`: recreated from its latest body (`20261215001400_portal_leads_upload_church_wide.sql`, lines 25 to 51), adding: for a sensitive folder, `portal.current_unlock(folder) is not null`. It already calls `can_see_folder` first, so it narrows with it.
- `portal.can_manage_folder(folder)` (from `20261214000200`): for a sensitive folder, a lead of that ministry or a super admin (not a content admin), and a current unlock.
- `portal.guard_ministry_plan()` (from `20261215000200_portal_plans.sql`): also refuses (22023) a `file_id` whose file sits in a sensitive folder.
- `portal.mfa_satisfied()` and `portal.my_access()`: as in confirmed rule 3, under "Two-step for sensitive-ministry members".

**New checks** (stable, definer, `search_path = ''`):
- `portal.can_open_sensitive(folder)`: `folder_is_sensitive(folder) and can_see_folder(folder) and current_unlock(folder) is not null`.
- `portal.opened_in_unlock(folder)`: a `folder_open` record row by `auth.uid()` for that folder with `unlock_id = current_unlock(folder)`.
- `portal.has_read_ticket(path text)`: a record row by `auth.uid()` for that exact `storage_path` in the current unlock, no older than 2 minutes, that is an `upload` or `delete` while no `files` row has that path. (Before the fix wave it also accepted `view` and `download`; those now go through `portal.has_file_ticket` and the service-role signer.) Storage runs the select policy when it removes an object too, so `deleteFile` (row first, then object) and `abandonUpload` need select to pass once the row is gone.
- `portal.has_delete_ticket(path text)`: a `delete` record row by `auth.uid()` for that path in the current unlock, no older than 2 minutes, or an `upload` row on the same terms while no `files` row has that path (the uploader's `abandonUpload`).

**Restrictive policies**

| Name | Table, command | Rule |
|---|---|---|
| `folders_sensitive_select` | `folders`, select | `not sensitive or can_see_folder(id)`. `folders_admin_write` is `for all`, so without it content admins would still see a sensitive folder |
| `folders_sensitive_write` | `folders`, update | the same rule. A select policy only applies to an update that reads columns, so an update with no `where` would still reach a sensitive folder |
| `folders_sensitive_delete` | `folders`, delete | the same rule, beside `guard_folder_sensitive`'s delete branch |
| `files_sensitive_select` | `files`, select | `not folder_is_sensitive(folder_id) or (can_open_sensitive(folder_id) and opened_in_unlock(folder_id))` |
| `files_sensitive_insert` | `files`, insert | `not folder_is_sensitive(folder_id) or (can_open_sensitive(folder_id) and post_id is null and not upload_too_old(storage_path))` (the last clause added in `20261225000300`, see Known limits) |
| `files_sensitive_delete` | `files`, delete | `not folder_is_sensitive(folder_id) or can_open_sensitive(folder_id)` |
| `portal_files_sensitive_select` | `storage.objects`, select | `bucket_id <> 'portal-files' or not folder_is_sensitive(path_folder(name)) or (can_open_sensitive(path_folder(name)) and has_read_ticket(name))` |
| `portal_files_sensitive_insert` | `storage.objects`, insert | the same shape, `can_open_sensitive` only |
| `portal_files_sensitive_delete` | `storage.objects`, delete | the same shape, `can_open_sensitive` and `has_delete_ticket(name)` (a `delete` ticket, or an `upload` ticket while no `files` row has the path) |
| `sensitive_access_log_mfa_gate` | record, all | restrictive `(select portal.mfa_satisfied())` |
| `sensitive_access_log_select` | record, select | permissive `portal.can_manage_sensitive()` |

Eleven policies match `%sensitive%` (a PGlite test pins the list). Every policy wraps `portal.mfa_satisfied()`, `portal.can_manage_people()` and other argument-free helpers as `(select ...)`, so Postgres evaluates them once per statement (an initPlan) rather than once per row, as the existing gates do (`20261214000100_portal_identity.sql:382`); the per-folder helpers take a column argument and run per row, which is fine at the size of these tables. Storage checks the select policy when it signs a link and reads object info, and both the select and the delete policy when it removes. A signed download link, once issued, works for its 60 seconds (`SENSITIVE_LINK_SECONDS`) without another check.

**`public.sensitive_access_log`**

| Column | Notes |
|---|---|
| `id bigint` identity, primary key | |
| `at timestamptz not null default now()` | |
| `actor_id uuid` | FK `profiles`, on delete set null |
| `actor_name text not null` | Snapshot of `full_name` |
| `kind public.sensitive_access_kind not null` | `unlock_attempt`, `unlock_failed`, `unlock_refused`, `unlock`, `folder_open`, `view`, `download`, `upload`, `delete`, `lock` |
| `unlock_id uuid` | The unlock the action happened under; no FK (unlock rows are pruned) |
| `folder_id uuid` | FK `folders`, on delete set null |
| `folder_name text not null` | Snapshot |
| `file_id uuid` | FK `files`, on delete set null |
| `file_name text` | Snapshot; kept after the file is deleted, so a `delete` row still says what was deleted |
| `storage_path text` | For tickets |

- Indexes on `(actor_id, kind, at desc)`, `(folder_id, at desc)`, `(storage_path, at desc)`, and a partial unique index on `(actor_id, folder_id, unlock_id) where kind = 'folder_open'` so repeat opens in one unlock collapse to one row.
- No insert, update or delete grant to `authenticated`. `grant select` to `authenticated` (the select policy limits it to super admins at aal2); `service_role` gets select and delete (retention).

**Writes to the record (definer RPCs only)**
- `portal.log_sensitive_access(p_kind, p_folder uuid, p_file uuid default null, p_path text default null) returns void`:
  - 42501 unless `can_open_sensitive(p_folder)`;
  - stamps `unlock_id = current_unlock(p_folder)`;
  - `folder_open`: `insert ... on conflict do nothing` on the partial unique index;
  - `view`, `download`: `p_file` must be a `files` row in `p_folder` (22023); the path comes from that row, never the caller;
  - `delete`: as above, and 42501 unless `can_manage_folder(p_folder)`;
  - `upload`: `p_path` must satisfy `path_folder(p_path) = p_folder` and the `<folder_id>/<name>` shape, and no `files` row may already have that path (22023 otherwise); an object already at that path must be the caller's (`owner_id`), else 42501, so nobody can take a ticket for another member's pending upload;
  - any other kind: 22023.
  - cap (fix wave, security M3): for every kind except `folder_open`, it takes `pg_advisory_xact_lock(hashtext('sensitive-record:' || auth.uid()))` and raises 54000 once the current unlock already has 200 `view`, `download`, `upload` and `delete` rows; an upload path over 1100 characters is 22023. The app shows the existing copy for either.
- `portal.begin_sensitive_unlock_attempt(p_folder uuid) returns boolean`: 42501 unless `can_see_folder(p_folder)` and the folder is sensitive; `perform pg_advisory_xact_lock(hashtext('sensitive-unlock:' || auth.uid()))`; then one insert of an `unlock_attempt` row guarded by `where (select count(*) ...) < 5` over the last 15 minutes; returns whether a row went in.
- `portal.record_sensitive_unlock_failure(p_folder uuid) returns void`: same checks; inserts `unlock_failed` only against a pending `unlock_attempt` (same person and folder, within 2 minutes, with no later `unlock`, `unlock_failed` or `unlock_refused`), so it can't be called on its own to flood the record.
- `portal.sensitive_actor_emails(p_actors uuid[]) returns table(id uuid, email text)`: gated on `can_manage_sensitive()`, and only for people who appear in the record. The record page shows each person's current sign-in email under their name snapshot.
- `portal.grant_sensitive_unlock(...)`: writes `unlock` (above). `portal.lock_my_sensitive_folders()` writes one `lock` row per folder it ended.

**Turning the flag on or off:** `portal.set_folder_sensitive(p_folder uuid, p_on boolean) returns void`, definer:
- 42501 unless `portal.can_manage_sensitive()`;
- 22023 for an unknown folder, or `p_on` with a folder that isn't `visibility = 'ministry'`;
- 23514 when `p_on` and a `files` row in the folder has a `post_id`, or a `ministry_plans.file_id` points into it ("This folder holds attachments from Updates or a plan's Word file. Move or remove them first.");
- writes `audit_log` action `folder.sensitive`, target the folder, detail `{ "on": true|false, "members": [<profile ids of the approved members at that moment>] }`. No folder name in the detail.

**Retention** (`20261225000300`): `portal.prune_sensitive_access_log() returns integer` deletes record rows older than 24 months and unlock rows older than a day. `service_role` only. Scheduled with `cron.schedule('portal-prune-sensitive', '35 8 * * *', ...)` inside the same `pg_available_extensions` check `20261222000900_portal_schedule_prune_logs.sql` uses (it warns and skips where pg_cron is missing, as in PGlite; `cron.schedule` upserts by job name, so a re-run replaces the job). It doesn't recreate `prune_stale_records()` or `prune_logs()`, so it can't collide with another branch. The same migration adds `portal.folder_orphan_paths()` for the storage sweep (sensitive folders only) and `portal.upload_too_old()` (see Known limits).

**Grants:** revoke all on every new function from `public, anon, authenticated, service_role`, then grant explicitly. `authenticated`: `log_sensitive_access`, `begin_sensitive_unlock_attempt`, `record_sensitive_unlock_failure`, `lock_my_sensitive_folders`, `lock_my_session_sensitive_folders`, `can_manage_sensitive`, `has_file_ticket`, `sensitive_actor_emails`, `set_folder_sensitive`, `folder_is_sensitive`, `ministry_has_sensitive_folder`, `current_unlock`, and the policy helpers (`can_open_sensitive`, `opened_in_unlock`, `has_read_ticket`, `has_delete_ticket`, `upload_too_old`), because policies run as the caller. `service_role` only: `grant_sensitive_unlock` (four arguments), `prune_sensitive_access_log`, `folder_orphan_paths`. `log_sensitive_access`, `begin_sensitive_unlock_attempt` and `record_sensitive_unlock_failure` are volatile. Trigger functions and `sensitive_factor_ready`: no grant.

## Screens and copy (drafts; Design Office may refine wording, not meaning)
| State | Copy |
|---|---|
| Locked | Title "This folder is locked". "Enter the 6-digit code from your authenticator app to open <folder name> for 15 minutes." Button "Unlock folder" |
| Record notice (always on the unlock screen) | "Each time you open this folder or a file in it, we record your name and the time. Super admins can see that record." |
| Wrong code | "That code didn't work. Check your app and try again." |
| Paused | "Too many tries. Wait 15 minutes, then try again." |
| No two-step | "You need two-step sign-in to open this folder." Link "Set up two-step sign-in" |
| Unlocked banner | "Unlocked until 3:42 p.m. It locks again on its own." Button "Lock now" |
| Locked again | "This folder locked again. Enter your code to keep going." |
| Library and ministry page card | The folder name with a lock mark and "Needs your code". No file count. Link with `prefetch={false}` |
| Admin folders (super admin) | A "Sensitive" switch on ministry folders: "Only this ministry's members and super admins can open it, with their two-step code each time. Only super admins can change its members." |
| Admin ministry members, sensitive ministry, content admin | "Only a super admin can change who's on this ministry." Controls hidden |
| Access record page | `/portal/admin/sensitive-access`, super admin only. Columns: When (Toronto), Who, What happened, Folder, File. A folder filter. Newest first, 100 per page |

The page `<title>` comes from a cached, non-logging read of the folder row (`React.cache`), and is "Locked folder" for any sensitive folder, so metadata never writes to the record. The unlock screen uses the existing `AuthCard`-style frame inside the portal shell and the input attributes of `TotpCodeForm` (6 digits, `inputMode="numeric"`, `autoComplete="one-time-code"`). Colours: navy `#131430`, gold `#F1C22A`, burgundy `#692638`. Tap targets 44 px or more.

## Leak guards, surface by surface
| Surface | Today | With this change |
|---|---|---|
| Files list and ministry page | RLS on `folders` | Non-members can't see the folder. Members see a locked card with `prefetch={false}`, so hovering never loads (or records) the folder. `loadMinistry` stops calling `loadFolder` for sensitive folders |
| Files search (`loadLibrary`) | `ilike` on `files.name` under RLS | Sensitive folders' files excluded in the query and by RLS |
| Portal search (`portal.search_portal`) | Posts, events, forum | Unchanged. A guard test fails if its source mentions `files` or `folders` |
| What's new (`src/lib/portal/seen`) | Updates, calendar, forum, changes | Unchanged; guard test |
| Weekly digest | No files | Guard test |
| Push alerts (`feat/portal-notifications`) | Fixed wording, no file triggers | A PGlite guard (bites once that branch is on main) fails if any trigger on `files` or `folders` queues an alert |
| Updates attachments and plan Word files | Attach to a ministry folder | `attachFolderFor` skips sensitive folders; the insert policy refuses `post_id`; `guard_ministry_plan` refuses a sensitive `file_id` |
| Thumbnails | Signed for images | Never for sensitive folders |
| Server logs and errors | Codes only | Tests check no new path logs a folder or file name |
| Browser cache | The proxy sets `private, no-store` on every response carrying a cookie, which is every signed-in response | A `guard:` test pins it for `/portal/files/*` and the record page |
| Page titles | Folder name | "Locked folder" for sensitive folders |

**Known limits, accepted:**
- A session already taken over can still sign links for upload and delete paths, within the ticket rules, because Storage needs the select policy for those. View and download no longer depend on the Storage `session_id` proof (proof doc step 5); they are signed server-side after `has_file_ticket`. The proof still matters for uploads and deletes.
- Unlocks are tied to the session id but not checked against `auth.sessions`. Sign-out ends the current session's unlocks, unlocks last 15 minutes, and the portal has no "sign out other devices", so a revoked session's unlock can outlive it by at most the window (security L1, left).
- Code guessing is also bounded by Supabase Auth's own MFA verify rate limit on the hosted project (security L2, left as a platform setting).
- Adding a member to a sensitive ministry through `approvePerson` is enforced by the database guard only, without the TS two-step pre-check the add and remove actions have; an `aal1` super admin gets the generic refusal there.
- A content admin creating a same-named folder in that ministry gets "There's already a folder with that name here." They could only guess the name.
- A signed upload URL lasts 2 hours (the project default; `createSignedUploadUrl` in supabase-js 2.120 takes no expiry). A member who starts an upload just before the lock can finish sending the bytes after it, but the files row and the object check need a current unlock, so the upload is never listed and is swept as an orphan: `portal.folder_orphan_paths()` (service role only) lists objects in sensitive folders only with no `files` row older than 3 hours, and the hourly `/api/portal/storage-sweep` removes them. Normal folders' orphans stay on the manual monthly sweep. So the sweep can't remove an object whose row appeared between its list and its remove, `files_sensitive_insert` also refuses a row in a sensitive folder for an object older than 150 minutes (`portal.upload_too_old`).
- Members can keep copies of files they download. The lock controls access in the portal, not what a trusted member does with a file afterwards. This is accepted insider risk, made visible by the record.
- `portal.ministry_has_sensitive_folder` is callable by any approved staff member, so they can learn whether a ministry has a sensitive folder (no folder or file names). Accepted because the membership guard needs the true answer for content admins.
- `portal.folder_is_sensitive(uuid)` is executable by every approved user, so anyone holding a folder UUID can learn whether it is sensitive. UUIDs aren't guessable; same accepted limit as `ministry_has_sensitive_folder`.
- Authenticator changes are reported, not prevented (security re-review N1, `20261226000100`). A trigger on `auth.audit_log_entries` keeps `portal.mfa_factor_ledger` (first verified, removed) and queues an email to the person and every other approved super admin when a factor is first verified or removed; `/api/portal/security-alerts/drain` sends them each minute. Someone holding a stolen two-step session can still add their own authenticator and wait a day, but the person and the super admins are told at once and have that day to act; removing the owner's authenticator then restarts the day for the one left (security LOW-2). Pinning one factor per person by a super admin would close it; held in reserve.
- The ledger depends on Supabase writing audit rows to the database ("Write audit logs to the database", Authentication > Audit Logs) and on the audit payload keeping `traits.factor_id`. The daily `portal.reconcile_mfa_factor_ledger()` (pg_cron, 08:40 UTC) catches a verified factor the ledger never saw: it starts that factor's day from the check, writes `mfa.factor_unledgered` to the audit log and emails the super admins. Detection can lag by up to a day in that case.
- Factors verified before `20261226000100` were backfilled once with `first_verified_at = now()` (security LOW-1), because no verified time was ever recorded for them and `created_at` would pass a factor enrolled long ago but verified just before the push. Everyone with a factor at push time waits one day before opening a sensitive folder; sensitive folders weren't live, so that costs nothing. The staging e2e member needs the day, or its ledger row re-seeded by hand on staging.
- The person and every other super admin get an email, one per recipient; a super admin's own change goes to the other super admins. A failed send is retried across the whole day, at most 30 minutes apart, so a Resend outage or a missing key shorter than a day loses nothing. A failure more than 24 hours after the alert was queued marks it `dead` (kept 30 days) and writes `mfa.alert_undelivered` to the audit log; so does an alert with nobody to email (a `factor_unledgered` finding with no other super admin). Those rows show in Admin > Audit, which someone has to look at: nothing pushes them. Supabase's own notification emails (layer A, launch checklist) are a second, independent channel.
- At most 3 alerts per person per hour are emailed. Past that, each change still gets its `mfa.*` audit row (with `emailed: false`), so a flood of add-and-remove cycles is visible in the audit log but can't bury other people's alerts or burn the Resend quota. Claims take each person's oldest alert first. The first three of a burst always go out.
- An alert email carries the person's name as it was when the alert was queued, so a retry's payload matches the first try under the same Resend key. A rename in the same minute as the change still shows the new name (security LOW-4: a hijacker can rename the person before triggering alerts; the email address follows the name in admin emails, which helps). Left as is.
- A verified factor with no ledger row (database audit logging turned off and back on, or a trigger failure at first verify) gets a ledger row at its next sign-in verify, and that queues a "new authenticator" email though nothing new was added (security LOW-3). It fails closed for access; the email is wrong but harmless. Left as is.
- A stolen refresh token carries the victim's session id, so the victim's own unlock in that session within 2 minutes still forgives the attacker's wrong guesses there (security LOW-6). Tiny gain against a 6-digit code and Supabase's own verify limit. Left as is.
- An unlock forgives only code attempts from the same session made in the 2 minutes before it (security re-review N2). Wrong codes in another session, or with no session id, always count.

## Data rules (Gate 1, corex-secure-build)
`docs/security/SECURITY-PLAN.md` gets:
- **Section 1 (security rules):** "Sensitive folders open only after the person enters their own two-step code on the unlock screen. The server action checks the code with Supabase Auth, then writes a 15-minute unlock for that person, session and folder through the service role. RLS and storage policies require that unlock, and the access record row, for every list and signed link. Trade-off: the database trusts the server's unlock write rather than Supabase Auth's signature; a leaked service key could forge an unlock, but it can already read every file."
- **Section 2 (login rules):** "Members of a ministry that owns a sensitive folder must have two-step sign-in, whatever their role. Five code attempts per person in 15 minutes, counted before the code is checked."
- **Section 3 (data rules), two rows:**
  - `sensitive_access_log` (who, what, when, with the person's, folder's and file's names as they were): so super admins can see who opened pastoral records; approved super admins at aal2 only, no write access for anyone through the API; deleted after 24 months by `portal.prune_sensitive_access_log()`, and kept when a file or person is deleted (the names are snapshots, so a `delete` row keeps the deleted file's name).
  - `sensitive_unlocks` (person, session, folder, time): to enforce the 15-minute lock; read only by definer functions; deleted on "Lock now", with the profile, and after a day.
- **Section 4 (threat map):**
  - a laptop left signed in: the folder relocks 15 minutes after the code, or at once with "Lock now";
  - a forwarded download link: it expires after 60 seconds and is already in the record;
  - a stolen session token: opens nothing unless that session entered a code in the last 15 minutes, and every use is recorded;
  - a content admin adding themselves to the ministry: refused by the membership guard;
  - a content admin deleting the ministry or folder to destroy its files: refused (no delete grant on ministries; `on delete restrict` on folders and files; `guard_folder_sensitive` refuses API deletes of a sensitive folder by anyone but a super admin);
  - a super admin browsing out of curiosity: their opens are in the same record, which no one can edit;
  - an upload token outliving the lock, and members keeping downloaded copies: accepted insider risk (see Known limits).

`src/app/privacy/page.tsx` adds: "If you open a sensitive folder in the staff portal, we record your name, what you opened and when. Super admins can see that record, and we delete it after 24 months."

## Rollout
1. Dwayne approves Gate 1 and, later, the migration push.
2. **Ordering with `feat/portal-notifications`:** if its `20261224*` migrations aren't live yet, push them first, or push with `npx supabase db push --include-all` so the CLI accepts an older timestamp after a newer one. Both branches edit `docs/security/SECURITY-PLAN.md` and `src/lib/portal/database.types.ts`; whichever merges second rebases and keeps both sets of rows and types.
3. Push `20261225000100` to `000300`.
4. Verify in the SQL editor before any app deploy (exact queries in plan Task 11).
5. Merge and deploy the app.
6. Set up the folders and members (plan Task 11).
7. Smoke test.

Migration before app is safe: no folder is sensitive until a super admin flips one, and `sensitive_member` is false for everyone until then. App before migration breaks the Files pages, so the order is a hard gate.

**Rollback:** first, a super admin turns Sensitive off on every folder (restores the old visibility at once, no deploy). If the code itself must go, revert the app merge, then apply a drafted revert migration (`docs/portal/rollback/20261225-sensitive-folders-revert.sql`, written in Task 3 but not in `supabase/migrations/`) that restores the previous bodies of `can_see_folder`, `can_upload_to`, `can_manage_folder`, `guard_ministry_plan`, `mfa_satisfied` and `my_access`, drops the nine restrictive folder, file and storage policies and the two triggers, and keeps `sensitive_access_log` for its retention period.

## Tests that prove the rules
**PGlite** (the test helper `asUser` gains `opts.sessionId`, put in the claims as `session_id`):
- A member with an unlock 14 minutes old lists files after `folder_open`; at 16 minutes, zero rows and `log_sensitive_access` raises 42501.
- An unlock on another session, or for another folder, unlocks nothing.
- `lock_my_sensitive_folders` ends access at once and writes `lock` rows.
- Fresh unlock, no `folder_open` in it: zero rows; a `folder_open` from a previous unlock doesn't count; repeat opens in one unlock leave one row.
- Storage select: no ticket fails; a `download` or `view` within 2 minutes passes, at 3 minutes fails, on another path fails; a `delete` ticket passes select only when no files row exists; an `upload` ticket passes only while no files row has the path. Storage delete needs a `delete` ticket (or the uploader's `upload` ticket); the lead's `deleteFile` removes the row and the object, and the uploader's `abandonUpload` removes the object.
- `log_sensitive_access('delete')` raises 42501 for a team member; `'upload'` refuses a path that already has a files row.
- Leadership, the content admin, a staff non-member, a pending member and a suspended member see no folder row; a super admin non-member can open with an unlock.
- Membership guard: a content admin's insert, update or delete on the ministry's members raises 42501; a super admin at aal2 succeeds; a non-sensitive ministry is unaffected; `offboard_person` still removes memberships.
- Folder guard: insert with `sensitive = true` as authenticated, update of `sensitive` by a super admin, and a `ministry_id` or `visibility` change on a sensitive folder all raise 42501.
- `set_folder_sensitive`: 42501 for a content admin; 22023 for a church-wide folder; 23514 with an Updates attachment or a plan file; the audit detail lists member ids and no folder name.
- `guard_ministry_plan` refuses a sensitive `file_id`.
- Throttle: five attempts then false; two concurrent sessions can't get past five (run the sixth and seventh calls in two transactions).
- `grant_sensitive_unlock`: not executable by `authenticated`; refuses a non-member.
- Record: `authenticated` can't write it; content admins and leadership read zero rows; super admins at aal2 read them.
- `mfa_satisfied` is false for a sensitive-ministry staff member at aal1, true at aal2; `my_access().sensitive_member` matches.
- Retention prunes 24-month-old record rows and day-old unlocks.
- Guards: triggers on `files` and `folders`; `search_portal` source.

**Unit:** window constant matches SQL; lock-time formatting in Toronto time; the unlock action's order (Zod, see-check, attempt, factor, verify, failure or grant); `grant_sensitive_unlock` is called only after a successful verify and only with the admin client; `downloadUrl` never signs when logging fails; search exclusion; `attachFolderFor`; the ministry page; metadata never calls the logging path; locked cards set `prefetch={false}`; the proxy's `no-store`.

**E2E:** skipped without the staging env vars: a member unlocks, opens, downloads, locks; the record page lists the rows; a leadership non-member gets 404.

## Review
- Code review and security review before merge. The security reviewer tries, in PGlite, to list files, sign a link, write the record, change membership and flip the flag as each role, with stale, missing and other-session unlocks.
- A Design Office round on the unlock screen and its states, the locked card, the admin switch and the record page, at 390 and 1440 px.

## Open questions for Dwayne
None. All five were answered on December 16, 2026: yes to 1 to 4, and Updates, events and forum posts stay visible for now. Dwayne approved Gate 1, including the planner decisions above as written, on December 16, 2026.
