# Sensitive folders: design

December 16, 2026. Status: draft for Dwayne's review. No code until Gate 1 (Task 1 of the plan) is approved.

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

**Decided by the planner (flagged for Dwayne; each is a Gate 1 line he can overrule)**
1. **The unlock lasts exactly 15 minutes from the moment the code is accepted, and doesn't extend with use.** See "The unlock window" below.
2. **Leadership and content admins lose sight of a folder once it's sensitive.** Today a ministry folder is visible to its members and to all leadership. Dwayne's rule ("only that ministry's approved members, plus super admins") narrows that. They don't see the folder card, its name, or its files. Turning the flag off restores the old rule.
3. **File names in sensitive folders never appear in the Files search box, even for people who can open the folder.** Search results are a list of names out of context, on a screen people glance at with others nearby. Members find files by opening the folder.
4. **The code is checked by a server action, not in the browser,** so wrong codes can be counted and recorded. Five wrong codes in 15 minutes pauses unlocking for that person for 15 minutes. Supabase Auth's own limits still apply on top.
5. **The record is also the key.** The database lets someone list a sensitive folder's files only after it has recorded an open by that person since their unlock, and lets storage sign a file link only within 2 minutes of recording a download or view of that exact file. Nobody can skip the record by calling the API directly.
6. **In-browser previews count as downloads** (logged as "viewed"). Image thumbnails are switched off in sensitive folders, because a thumbnail is a view nobody chose.
7. **Only ministry folders can be sensitive,** and they can't hold Updates attachments. Marking a folder that already has an Updates attachment is refused with a clear message.
8. **The record lives in its own table** (`public.sensitive_access_log`), not the general audit log, because it will be far busier. It's kept 24 months, the Corex default, and snapshots the person's name, the folder name and the file name so it still reads correctly after a file is deleted. Turning the flag on or off goes in the general audit log.
9. **Sensitive folder pages are sent with `Cache-Control: private, no-store`,** so the browser's back button after sign-out or lock can't show a cached file list.

## Goals
- A member opens Altar Call, enters their code once, and works in the folder for 15 minutes.
- After 15 minutes, or after signing out, no file name or file in the folder is reachable from that browser or that session's API token without a new code.
- A super admin can answer "who opened Intercession last week, and what did they download?" from one screen.
- Nothing about a sensitive folder reaches anyone outside its ministry and the super admins, through any surface.

## Non-goals
- No shared folder password, ever.
- No encryption of the stored files beyond what Supabase Storage already does at rest. The lock controls access; it doesn't re-encrypt.
- No "Lock now" button in this version (see Open questions).
- No access log for ministry leads in this version (see Open questions).
- No change to sign-in, idle sign-out or the two-step rules for anyone outside sensitive folders.

## Anti-goals (a failure even if it works)
- A file name from a sensitive folder in search, What's new, a push alert, the weekly digest, an email, a page title, a server log line or an error message seen by someone without access.
- A signed link to a sensitive file created without a fresh code and a matching record.
- An open or download that isn't in the record.
- A volunteer, a pending person or a suspended person reaching the folder.
- A super admin able to edit or delete the record through the API.
- A content admin or leadership member learning that a sensitive folder exists (beyond the known limit below).

## Where Altar Call and Intercession stand
Neither exists in the repo. There's no ministry or folder named "Altar Call" or "Intercession" in any migration, in the seed folders (`20261214000200_portal_content.sql`, lines 399 to 405), or in the December 15 ministry list (`docs/portal/data-changes/2026-12-15-ministry-list.sql`). They may have been created in production through `/portal/admin/ministries` since; that can't be checked from the repo. If they don't exist, an admin must create each ministry, add its approved members, create its ministry folder, and then a super admin marks the folder sensitive. The plan's rollout task lists those steps.

## How two-step works today
- `src/proxy.ts` calls `supabase.auth.getClaims()`, `portal.my_access()` and `supabase.auth.mfa.getAuthenticatorAssuranceLevel()` on every portal request. `decidePortalAccess` (`src/lib/portal/access.ts`) sends super admins, admins and leadership whose `mfa_required_from` date has arrived to `/portal/security/verify` or `/portal/security/setup` until the session is `aal2`.
- Staff (`church_role = 'staff'`) are never required to have two-step. Some have it, most probably don't.
- In the database, `portal.mfa_satisfied()` (latest in `20261215001500_portal_super_admin.sql`) reads `auth.jwt() ->> 'aal'`. A restrictive policy using it sits on every portal table.
- Codes are entered in the browser today: `src/components/portal/TotpCodeForm.tsx` calls `mfa.challenge` then `mfa.verify` with the browser client.
- Nothing in the app reads the `amr` claim or checks how recent a verification was.

## The freshness check (researched, not guessed)
Supabase access tokens carry an `amr` claim: an array of `{ method, timestamp }`, most recent first, where `timestamp` is Unix seconds. The Supabase MFA guide ("How do I check when a user went through MFA?") says to read it in RLS with `auth.jwt()`. In Supabase Auth's source, `CalculateAALAndAMR` (`internal/models/sessions.go`) builds each entry's timestamp from the stored claim's `UpdatedAt`, and a successful TOTP verify calls `AddClaimToSession` with method `totp` and issues new tokens (`updateMFASessionAndClaims`, `internal/api/token.go`). A token refresh rebuilds `amr` from the stored claims, so the `totp` timestamp keeps the time of the last verify, not the time of the refresh.

One fact is inferred rather than read directly: that verifying again on a session that's already `aal2` moves the stored `totp` claim's `UpdatedAt` forward (an upsert, not a no-op). The plan's Task 2 proves it against a real Supabase Auth before any other code is written. If it doesn't hold, the fallback below is used instead.

**The rule, in SQL:**
- `portal.sensitive_unlock_window()` returns `interval '15 minutes'` (immutable). The app constant `SENSITIVE_UNLOCK_MINUTES = 15` mirrors it, and a test checks they match.
- `portal.sensitive_unlocked_at()` (stable, definer, `search_path = ''`) returns the newest `amr` entry with `method = 'totp'` as a `timestamptz`, only when `auth.jwt() ->> 'aal' = 'aal2'`. It ignores entries whose `timestamp` isn't a JSON number and returns null when `amr` is missing or not an array.
- `portal.sensitive_unlocked()` is true when that time is within the window (`>= now() - window`) and not more than 60 seconds in the future.

Only `totp` counts. A password, magic link, email OTP or recovery entry never unlocks a folder.

**Fallback, only if Task 2 fails:** the server action verifies the code, then the service role writes `portal.sensitive_unlocks (profile_id, session_id, unlocked_at)`, keyed to the JWT's `session_id`. `portal.sensitive_unlocked()` reads that row for `auth.jwt() ->> 'session_id'` instead of `amr`. Everything else in this design stays the same. It's weaker only in that the database trusts the server action's write rather than Supabase Auth's signature.

## The unlock window
**15 minutes, fixed from the moment the code is accepted.**
- It's what Dwayne asked for ("about 15").
- It matches the strictest re-authentication timeout in NIST SP 800-63B (15 minutes of inactivity at AAL3), and we apply it as an absolute limit, which is stricter.
- Long enough to read a prayer list and download two or three files. Short enough that a laptop left open in the sanctuary office locks itself within a quarter of an hour.
- **Fixed, not sliding,** because the expiry then comes straight from a timestamp Supabase Auth signed. A sliding window would need a "last used" value the app keeps writing, which any open tab could keep alive forever.
- The folder page shows "Unlocked until 3:42 p.m." (Toronto time), and hides the list in the page when that time passes.
- Signing out, or the existing idle sign-out (12 hours shared, 30 days trusted), ends the session and the unlock with it.

## Data design
Migrations `supabase/migrations/20261225000100_portal_sensitive_folders.sql` and `20261225000200_portal_sensitive_log_retention.sql`. The parallel `feat/portal-notifications` branch uses `20261224*`; nothing here uses a `20261224` timestamp.

**`public.folders.sensitive boolean not null default false`**
- Check `folders_sensitive_ministry_only`: `not sensitive or visibility = 'ministry'`.
- A before-update trigger, `portal.guard_folder_sensitive()`, refuses any change to `sensitive` from `authenticated` or `anon` (42501). The only way to change it is the RPC below.
- `portal.folder_is_sensitive(folder uuid)`, stable definer, true for an existing sensitive folder.

**Recreated visibility rules** (same names and signatures, so every existing caller and policy picks them up):
- `portal.can_see_folder(folder)`: unchanged for non-sensitive folders. For a sensitive folder: `portal.is_member(f.ministry_id) or portal.is_super_admin()`. Leadership and content admins no longer match.
- `portal.can_upload_to(folder)`: already calls `can_see_folder` first, so it narrows with it. For a sensitive folder it also needs `portal.sensitive_unlocked()`.
- `portal.can_manage_folder(folder)`: for a sensitive folder, a lead of that ministry or a super admin (not a content admin), and `portal.sensitive_unlocked()`.

**New checks** (stable, definer, `search_path = ''`):
- `portal.can_open_sensitive(folder)`: `folder_is_sensitive(folder) and can_see_folder(folder) and sensitive_unlocked()`.
- `portal.opened_since_unlock(folder)`: a `folder_open` row in the record by `auth.uid()` for that folder at or after `sensitive_unlocked_at()`.
- `portal.has_file_ticket(path text)`: a `download`, `view`, `upload` or `delete` row by `auth.uid()` for that exact `storage_path`, no older than 2 minutes and at or after `sensitive_unlocked_at()`.

**Restrictive policies** (added beside the existing permissive ones):

| Table | Command | Rule |
|---|---|---|
| `public.files` | select | `not folder_is_sensitive(folder_id) or (can_open_sensitive(folder_id) and opened_since_unlock(folder_id))` |
| `public.files` | insert | `not folder_is_sensitive(folder_id) or (can_open_sensitive(folder_id) and post_id is null)` |
| `public.files` | delete | `not folder_is_sensitive(folder_id) or can_open_sensitive(folder_id)` |
| `storage.objects` (`portal-files`) | select | `bucket_id <> 'portal-files' or not folder_is_sensitive(path_folder(name)) or (can_open_sensitive(path_folder(name)) and has_file_ticket(name))` |
| `storage.objects` (`portal-files`) | insert | the same shape with `can_open_sensitive` only |
| `storage.objects` (`portal-files`) | delete | the same shape as select |

Storage checks the select policy when it signs a link, reads object info and returns rows from a delete, so the ticket rule covers downloads, previews, the upload check and clean-up. A signed link, once issued, works for its 60 seconds without another check. That's the existing `DOWNLOAD_SECONDS` and stays as it is.

**`public.sensitive_access_log`**

| Column | Notes |
|---|---|
| `id bigint` identity, primary key | |
| `at timestamptz not null default now()` | |
| `actor_id uuid` | FK `profiles`, on delete set null |
| `actor_name text not null` | Snapshot of `full_name` at the time |
| `kind public.sensitive_access_kind not null` | `unlock`, `unlock_failed`, `folder_open`, `view`, `download`, `upload`, `delete` |
| `folder_id uuid` | FK `folders`, on delete set null |
| `folder_name text not null` | Snapshot |
| `file_id uuid` | FK `files`, on delete set null |
| `file_name text` | Snapshot; null for folder-level kinds |
| `storage_path text` | For the ticket match; null for folder-level kinds |

- Indexes on `(actor_id, kind, at desc)`, `(folder_id, at desc)` and `(storage_path, at desc)`.
- RLS on. One permissive select policy: `portal.can_manage_people()` (an approved super admin at aal2). No insert, update or delete grant to `authenticated`. `service_role` gets select and delete (retention).
- The MFA restrictive gate, as on every portal table.

**Writes to the record go through two definer RPCs only:**
- `portal.log_sensitive_access(p_kind, p_folder uuid, p_file uuid default null, p_path text default null) returns void`:
  - 42501 unless `can_open_sensitive(p_folder)`;
  - `unlock` and `folder_open`: no file;
  - `view`, `download`, `delete`: `p_file` must be a `files` row in `p_folder` (22023 otherwise); the path is taken from that row, never from the caller;
  - `upload`: `p_path` must satisfy `path_folder(p_path) = p_folder` and the `<folder_id>/<name>` shape (22023 otherwise), and `p_file` is null;
  - `unlock_failed` is refused here (22023).
- `portal.record_sensitive_unlock_failure(p_folder uuid) returns boolean`:
  - 42501 unless `can_see_folder(p_folder)` and the folder is sensitive;
  - inserts an `unlock_failed` row;
  - returns whether the person may still try (fewer than 5 failures in the last 15 minutes).
- `portal.sensitive_unlock_allowed() returns boolean`: fewer than 5 `unlock_failed` rows by the caller in the last 15 minutes.

**Turning the flag on or off:** `portal.set_folder_sensitive(p_folder uuid, p_on boolean) returns void`, definer:
- 42501 unless `portal.can_manage_people()`;
- 22023 for an unknown folder, or `p_on` with a folder that isn't `visibility = 'ministry'`;
- 23514 when `p_on` and any `files` row in the folder has a `post_id` ("This folder holds attachments from Updates. Move or remove them first.");
- updates the flag with the trigger bypassed through a transaction-local setting checked alongside `current_user` (the pattern from `guard_word_draft` in `20261222000400_portal_retention.sql`);
- writes `audit_log` action `folder.sensitive` with detail `{ "on": true|false }` and the folder as target. No folder name in the detail.

**Retention** (`20261225000200`): `portal.prune_sensitive_access_log()` deletes rows older than 24 months. `service_role` only. Scheduled daily with pg_cron, following `20261222000900_portal_schedule_prune_logs.sql`. It doesn't recreate `portal.prune_stale_records()` or `portal.prune_logs()`, so it can't collide with another branch that does.

**Grants:** revoke all on every new function from `public, anon, authenticated`, then grant execute to `authenticated` only for `log_sensitive_access`, `record_sensitive_unlock_failure`, `sensitive_unlock_allowed`, `set_folder_sensitive`, `folder_is_sensitive` and `sensitive_unlocked`. The policy helpers (`can_open_sensitive`, `opened_since_unlock`, `has_file_ticket`, `sensitive_unlocked_at`) are granted to `authenticated` because policies run as the caller. The trigger function and the prune function get no `authenticated` grant.

## The unlock flow
1. A member opens `/portal/files/<id>`. `loadFolder` reads the folder (RLS: members and super admins only; anyone else gets the same 404 as a folder that doesn't exist).
2. Sensitive and not unlocked: the page shows the unlock screen. No files are read.
3. They enter the code. The server action `unlockSensitiveFolder({ folderId, code })`:
   - checks the input with Zod (a UUID and exactly 6 digits);
   - checks `can_see_folder` and `folder_is_sensitive` (otherwise the 404 copy);
   - checks `sensitive_unlock_allowed()` (otherwise the "too many tries" copy);
   - lists the person's factors on the cookie-bound server client and picks their verified TOTP factor (none: the "set up two-step" state);
   - calls `supabase.auth.mfa.challengeAndVerify({ factorId, code })` on the cookie-bound server client, which writes the new session cookies;
   - on failure, calls `record_sensitive_unlock_failure` and returns the wrong-code copy (or the paused copy);
   - on success, calls `log_sensitive_access('unlock', folderId)` and returns ok.
4. The page reloads. `loadFolder` sees `sensitive_unlocked()`, calls `log_sensitive_access('folder_open', folderId)`, then reads the files. Every page load of the folder is one open in the record.
5. Download and view: `downloadUrl` and `viewUrl` look up the file, call `log_sensitive_access('download' | 'view', folder, file)`, then sign the link with the cookie-bound client. If the log call fails, no link.
6. Upload: `finishUpload` and `abandonUpload` call `log_sensitive_access('upload', folder, null, path)` before reading object info. Delete: `deleteFile` calls `log_sensitive_access('delete', folder, file)` before removing the row and object.
7. When the 15 minutes pass, the page hides the list and shows "This folder locked again." Any action after that returns the same copy, because the database refuses.

People with no two-step yet see: "You need two-step sign-in to open this folder." with a "Set up two-step sign-in" link to `/portal/security/setup?next=/portal/files/<id>`. The proxy already allows `/portal/security/*` for everyone approved.

## Screens and copy (drafts; Design Office may refine wording, not meaning)
| State | Copy |
|---|---|
| Locked | Title "This folder is locked". "Enter the 6-digit code from your authenticator app to open <folder name> for 15 minutes." Button "Unlock folder" |
| Record notice (always on the unlock screen) | "Each time you open this folder or a file in it, we record your name and the time. Super admins can see that record." |
| Wrong code | "That code didn't work. Check your app and try again." |
| Paused | "Too many tries. Wait 15 minutes, then try again." |
| No two-step | "You need two-step sign-in to open this folder." Link "Set up two-step sign-in" |
| Unlocked banner | "Unlocked until 3:42 p.m. It locks again on its own." |
| Locked again | "This folder locked again. Enter your code to keep going." |
| Library and ministry page card | The folder name with a lock mark and "Needs your code". No file count, no file names |
| Admin folders (super admin) | A "Sensitive" switch on ministry folders: "Only this ministry's members and super admins can open it, with their two-step code each time." |
| Access record page | `/portal/admin/sensitive-access`, super admin only. Columns: When (Toronto), Who, What happened, Folder, File. A folder filter. Newest first, 100 per page |

The unlock screen uses the existing `AuthCard`-style frame inside the portal shell and the existing code input from `TotpCodeForm` (6 digits, `inputMode="numeric"`, `autoComplete="one-time-code"`). Colours: navy `#131430`, gold `#F1C22A`, burgundy `#692638`. Tap targets 44 px or more.

## Leak guards, surface by surface
| Surface | Today | With this change |
|---|---|---|
| Files list and ministry page | RLS on `folders` | Non-members can't see the folder. Members see a locked card. `loadMinistry` stops calling `loadFolder` for sensitive folders and shows the locked card instead, so the ministry page never logs an open or lists files |
| Files search (`loadLibrary`) | `ilike` on `files.name` under RLS | Sensitive folders' files are excluded in the query and by RLS. A test proves an unlocked member's search doesn't return them |
| Portal search (`portal.search_portal`) | Posts, events, forum only | Unchanged. A guard test fails if the function's source ever mentions `files` or `folders` |
| What's new (`src/lib/portal/seen`) | Updates, calendar, forum, changes | Unchanged. A guard test fails if `SECTIONS` gains files |
| Weekly digest (`src/lib/portal/digest`) | No files | A guard test fails if the digest reads `files` or `folders` |
| Push alerts (`feat/portal-notifications`, `20261224000200`) | Source triggers on posts, replies, events, plan comments, plans, profiles; fixed wording, no database text | A PGlite guard (run after both branches are on main) fails if any trigger other than the existing audit triggers is on `public.files` or `public.folders` |
| Updates attachments | Attach to the post's first ministry folder | `attachFolderFor` skips sensitive folders; the insert policy refuses `post_id` in a sensitive folder |
| Thumbnails | Signed for images, 5 minutes | Never signed for sensitive folders |
| Server logs and errors | `logFilesFailure` logs codes only | Unchanged; a test checks the new actions never pass a folder or file name to a logger |
| Browser cache | Pages are dynamic | `/portal/files/*` responses get `Cache-Control: private, no-store` from the proxy |
| Page titles | Folder pages | A sensitive folder's `<title>` is "Locked folder" until unlocked |

**Known limit, accepted:** a content admin creating a folder in the same ministry with the same name as a hidden sensitive folder gets "There's already a folder with that name here." That reveals a name they guessed exists. They could only guess it; nothing lists it.

## Data rules (Gate 1, corex-secure-build)
`docs/security/SECURITY-PLAN.md` gets:
- **Section 1 (security rules):** "Sensitive folders: opening one, or any file in it, needs the person's own two-step code within the last 15 minutes. Enforced by RLS and storage policies on the `amr` claim (`portal.sensitive_unlocked()`), with the record as the key for every list and signed link."
- **Section 2 (login rules):** "Anyone opening a sensitive folder must have two-step sign-in set up, whatever their role. Five wrong codes in 15 minutes pause unlocking for 15 minutes."
- **Section 3 (data rules), one row:** `sensitive_access_log` (who, what, when, with the name, folder name and file name as they were): why: so super admins can see who opened pastoral records; who sees it: approved super admins at aal2 only, no write access for anyone through the API; deleted: after 24 months by `portal.prune_sensitive_access_log()`, and kept when a file or person is deleted (the names are snapshots).
- **Section 4 (threat map), four lines:**
  - a laptop left signed in: the folder relocks 15 minutes after the code;
  - a forwarded download link: it expires after 60 seconds and the download is already in the record;
  - a stolen session token: it opens nothing unless a code was entered in the last 15 minutes, and every use is in the record;
  - a super admin browsing out of curiosity: their opens are in the same record, which no one can edit.

`src/app/privacy/page.tsx` adds: "If you open a sensitive folder in the staff portal, we record your name, what you opened and when. Super admins can see that record, and we delete it after 24 months."

## Rollout
1. Dwayne approves Gate 1 and, later, the migration push.
2. Push `20261225000100` and `20261225000200`.
3. Verify in the SQL editor before any app deploy:
   - `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'folders' and column_name = 'sensitive';` returns one row;
   - `select has_table_privilege('authenticated', 'public.sensitive_access_log', 'insert');` is `false`;
   - `select polname from pg_policy where polname like '%sensitive%';` lists the six restrictive policies.
4. Merge and deploy the app.
5. Set up the folders: an admin creates the Altar Call and Intercession ministries if they don't exist, adds members, creates a ministry folder for each, and a super admin turns on Sensitive.
6. Smoke test with a member account and a leadership account that isn't a member.

Deploying the migration before the app is safe: no folder is sensitive until a super admin flips it, so nothing changes for anyone. Deploying the app first breaks the Files pages (the new column and RPCs don't exist), so the order above is a hard gate.

## Tests that prove the rules
**PGlite** (the test helper `asUser` gains an `amr` option):
- A member at aal2 with a `totp` entry 14 minutes old lists the files after logging an open; at 16 minutes they get zero rows.
- A member with a fresh `totp` but no `folder_open` row since it gets zero rows.
- A `password` or `otp` entry, however recent, unlocks nothing. A future timestamp more than 60 seconds ahead unlocks nothing. A string timestamp unlocks nothing.
- Leadership, a content admin, a staff member outside the ministry, a pending person and a suspended member see no folder row at all.
- A super admin who isn't a member can open with a fresh code.
- Storage select (the signing check) fails without a ticket, passes within 2 minutes of a `download` row, fails at 3 minutes, and fails for a ticket on a different path.
- `log_sensitive_access` refuses non-members, stale unlocks, a file from another folder and a caller-supplied path for `download`.
- `record_sensitive_unlock_failure` returns false at the fifth failure; `sensitive_unlock_allowed` is false until 15 minutes pass.
- `authenticated` can't insert, update or delete the record; a content admin selects zero rows; a super admin at aal2 reads them.
- `set_folder_sensitive`: 42501 for a content admin, 22023 for a non-ministry folder, 23514 with an Updates attachment, audited without the folder name.
- A direct `update folders set sensitive = false` as a super admin raises 42501.
- Inserting a `files` row with a `post_id` into a sensitive folder is refused.
- Turning the flag off restores leadership's view.
- Guard: no trigger on `files` or `folders` other than the audit triggers; `search_portal`'s source never mentions `files`.

**Unit:** the window constant matches SQL; lock-time formatting in Toronto time across midnight and daylight-saving change; the unlock action (Zod, throttle, no factor, wrong code, success order: verify, then log); `downloadUrl` never signs when logging fails; search excludes sensitive folders; `attachFolderFor` skips them; the ministry page shows a locked card and never calls `loadFolder` for one; the proxy sets `no-store` on `/portal/files/*`.

**E2E:** skipped without the staging env vars, as the suite does today: a member unlocks, opens, downloads; the record page lists both.

## Review
- Code review and security review before merge. The security reviewer tries, in PGlite, to list files, sign a link and write the record as each role, with stale, missing and forged `amr` claims.
- A Design Office round on the unlock screen and its states, the locked card, the admin switch and the record page, at 390 and 1440 px.

## Open questions for Dwayne
1. Do the Altar Call and Intercession ministries already exist in the live portal? If not, should they be created with "writes a plan" off, so they don't appear on the Plans board?
2. Who are the members of each? (Patrick's roster hasn't arrived yet.)
3. Should being a member of a sensitive ministry make two-step sign-in required for that person (setting their two-step date), or only needed when they open the folder?
4. Should a ministry's lead see the record for their own sensitive folder, or super admins only?
5. Is 24 months the right time to keep the record, and is it all right that it keeps a file's name after the file is deleted?
6. Do you want a "Lock now" button for people who finish early on a shared computer?
7. Confirm the planner's call to hide sensitive file names from Files search even for members.
