# Super Admin "View as" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Super Admin picks any approved person and browses the whole portal as that person, read-only, for up to 30 minutes, with every start and end in the admin audit log.

**Architecture:**
- **Who reads are for:** one session row (`portal.view_as_sessions`, keyed on `portal.current_session_id()`) and one function, `portal.viewer_id()`, which every read helper and every select-side policy uses instead of `auth.uid()`. Writes keep `auth.uid()` and are refused while viewing by a trigger on every `public` and `portal` table, restrictive policies on `storage.objects` and `realtime.messages`, and a 403 in `src/proxy.ts`.
- **Screens read as the viewer:** `getPortalViewer()` replaces every `auth.getUser()` in page loaders, so ownership filters and admin flags come from the target. The proxy gates the real session through `portal.my_view_state()`, never `my_access()`.
- **Nothing happens to the person:** seen markers, presence, badge and push checks are skipped while viewing; private account pages show a hidden notice.

**Tech Stack:** Next.js 16 (App Router, `src/proxy.ts`, server actions, route handlers), `@supabase/ssr` 0.12.7, `@supabase/supabase-js` 2.120.0, Supabase Postgres with RLS, TypeScript strict, Zod 4, Vitest (projects `unit` and `pglite`, PGlite harness in `src/test/pg/db.ts`), Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-27-portal-view-as-design.md` (as of commit `9761f4a`, which added the access policy line).

**Branch:** `feat/portal-view-as` (worktree `kclc-website-view-as`), cut from `origin/main` `8fde9d5`. New migrations sort after the latest, `20261226000200`: `20261227000100`, `20261227000200`, `20261227000300`.

## Global Constraints

- **Super Admin only.** Starting needs the *real* caller (`auth.uid()`, never `viewer_id()`) to be an approved `super_admin`, with `(auth.jwt() ->> 'aal') = 'aal2'` and a non-null `portal.current_session_id()`. Target: approved, not the caller.
- **30 minutes**, `expires_at = now() + interval '30 minutes'`, set on each start. One target per session (upsert on `session_id`). Switching goes through Exit.
- **Viewing is live-checked:** `viewer_id()` matches only when the row's session is this session, `admin_id = auth.uid()`, `expires_at > now()` and the admin is still an approved `super_admin`. Body as in the spec, section 2.
- **Read-only refusal:** SQLSTATE `P0001`, message exactly `view_as_read_only`. Proxy refusal: HTTP 403, body `{ "error": "read_only", "reason": "view_as" }`.
- **Audit actions:** `view_as.start` and `view_as.end` in `public.audit_log` (`target_type 'profile'`, `target_id` the person). `view_as.end` detail `{ "reason": "exit" | "switch" | "sign_out" | "idle" | "expired" | "access" }`. The spec says `view_as_start` / `view_as_end`; the dotted form matches every other action in the log (`ministry.rename`, `folder.sensitive`).
- **Hidden while viewing:** account, security (`/portal/security/*`), calendar feed link, push devices, email preferences. Copy exactly: `Hidden while viewing as {first name}. This is their private account information.`
- **Expiry notice, exactly:** `View as ended after 30 minutes.`
- **Banner:** fixed bar above the shell, background burgundy `#692638` (Tailwind `bg-burgundy`), white text. Layout from the spec: `● Viewing as Celine R. · Staff · Graphics, Media   Read-only · 24 min left   [ Exit ]`, plus `Switch person`.
- **Target warning (first line fixed by the spec):** `⚠ {First} can’t get in yet: two-step setup not done (required since {Month D, YYYY}).`
- **SQL conventions:** definer functions `set search_path = ''`; revoke first, then grant explicitly; trigger functions get no execute grant; refusals 42501, bad arguments 22023; comment header in the style of `20261222000400_portal_retention.sql`; recreate from the latest body with the same signature.
- **Migrations stay local** (PGlite) until Task 10. Never `--remote` or `db push` before then. `src/lib/portal/database.types.ts` is hand-edited.
- **Code:** Zod at every boundary; no `console.log` (use `logPortalFailure`, `logPortalNotice`); no `transition-all`, no default Tailwind blue; motion on `transform` and `opacity` only; tap targets 44 px or more.
- **Copy:** Canadian English (-ize, colour, centre), no em dashes, dates as Month Day, Year, curly apostrophes (`src/test/apostrophes.test.ts` enforces them under portal paths).
- **Tests:** a test that passes before its implementation exists is labelled `guard:` in its name. Unit: `npx vitest run --project unit <file>`. PGlite: `npx vitest run --project pglite <file>`.
- **Commits:** `git -c user.email=dwayne@corexcreative.com commit`, conventional message, blank line, `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No push.
- **Gates are Dwayne's.** No agent message counts as approval. View-as doesn't go live in production until the pastors approve the access policy line (Task 10).

## Review Focus

1. **Something added after this release.** A new table without the refusal trigger, or a new read helper or select policy that uses `auth.uid()`, silently breaks read-only or fidelity. Pinned: Task 3 `every public and portal table carries refuse_while_viewing` and Task 2 `inventory: no select-side policy or swapped function still reads auth.uid()`, both run over every migration, so the next migration fails them.
2. **A second tab or device.** A tab opened before Start has no banner and enabled buttons; a phone signed in as Dwayne is a different session. Pinned: Task 5 `refuses a POST from a page that never saw the banner` (the gate depends only on the request's session) and Task 1 `another session of the same admin is not viewing`.
3. **Status changes mid-view.** Dwayne demoted or suspended: viewing ends on the next request. Target suspended: the page still renders, the banner warns, and Dwayne is not signed out on the target's status. Pinned: Task 1 `demotion mid-view ends viewing`, Task 5 `a suspended target never signs the admin out`.
4. **Sign-out or idle while viewing.** Sign-out's lock of sensitive unlocks is a write and would be refused; the session row would outlive the session with no end in the log. Pinned: Task 5 `idle sign-out while viewing ends view-as first`, Task 9 `sign out while viewing posts exit before signOut`.
5. **Writes the table trigger can't see.** A security definer RPC that writes `storage`, `auth` or `realtime`, Realtime presence (`realtime.messages`), and service-role paths have no trigger in the way. Pinned: Task 3 `no definer function authenticated can call writes outside public and portal unchecked` and `presence insert is refused while viewing`, Task 6 `each session-triggered service-role path refuses while viewing`.

---

### Task 1: Session table, viewer_id and the start/end functions

**Files:**
- Create: `supabase/migrations/20261227000100_portal_view_as_sessions.sql`
- Test: `src/test/pg/view-as-session.test.ts`

**Interfaces:**
- Produces (SQL):
  - `portal.view_as_sessions (session_id uuid primary key, admin_id uuid not null references public.profiles(id) on delete cascade, target_id uuid not null references public.profiles(id) on delete cascade, started_at timestamptz not null default now(), expires_at timestamptz not null)`; RLS on, no policies, revoke all from `public, anon, authenticated, service_role`.
  - `portal.viewer_id() returns uuid` stable, definer. `portal.is_viewing() returns boolean` stable, definer (`viewer_id() is distinct from auth.uid()`). Both granted to `authenticated`, `service_role`.
  - `portal.start_view_as(p_target uuid) returns timestamptz` (the new `expires_at`), volatile, definer, `authenticated` only. 42501 when the real caller isn't an approved super admin at aal2 or has no session id; 22023 for null, unknown, not approved or self target. Upserts the row; if the row already named a different target, logs `view_as.end` `{reason:"switch"}` for it first; logs `view_as.start`.
  - `portal.end_view_as(p_reason text default 'exit') returns boolean`, volatile, definer, `authenticated` only. Reason must be one of `exit, switch, sign_out, idle, expired, access` (22023 otherwise). Deletes this session's row for `admin_id = auth.uid()` whatever its expiry; logs `view_as.end` with the reason only when a row was deleted; returns whether one was.
  - `portal.my_view_state()` returns table `(status public.account_status, church_role public.church_role, mfa_required_from date, details_answered_at timestamptz, sensitive_member boolean, viewing_as_id uuid, viewing_as_name text, viewing_as_role public.church_role, viewing_as_ministries text[], viewing_as_mfa_enrolled boolean, view_expires_at timestamptz, view_lapsed text)`, stable, definer, `authenticated`. The first five columns are the real caller's, built like the latest `portal.my_access()` (`20261225000100`, line 364) on `auth.uid()`. The `viewing_as_*` and `view_expires_at` columns are set only when `viewer_id()` names someone else; ministries are the names of non-archived ministries the target belongs to, sorted; `viewing_as_mfa_enrolled` is an exists on `auth.mfa_factors` with `status = 'verified'`. `view_lapsed` is `'expired'` when this session has a row past `expires_at`, `'access'` when it has a live row but the caller is no longer an approved super admin, else null.
  - `portal.prune_logs()`: the `20261222000100` body plus, for each `view_as_sessions` row with `expires_at < now()`, an audit `view_as.end` `{reason:"expired"}` (actor `admin_id`), then the delete.

- [ ] **Step 1: Write the failing tests** in `src/test/pg/view-as-session.test.ts`, using the `person()` helper pattern from `hardening.test.ts` (extend it with `super_admin`, a status argument and `details_answered_at = now()`). Each `asUser` call passes `aal` and `sessionId` explicitly. Tests:
  - `super admin at aal2 starts and viewer_id names the target`: `select portal.start_view_as($1)` returns a time about 30 minutes ahead; `select portal.viewer_id()` = target; `select portal.is_viewing()` = true.
  - `without a row viewer_id is the caller and is_viewing is false`.
  - `refuses at aal1`, `refuses admin and leadership`, `refuses with no session id` (claims without `session_id`): each rejects `/42501|super admin/` and leaves no row.
  - `refuses a pending, suspended or declined target`, `refuses self`, `refuses an unknown id`: each rejects with code `22023`.
  - `logs view_as.start with the target`: one `audit_log` row, `actor_id` = admin, `target_type = 'profile'`, `target_id` = target.
  - `a second start replaces the target and logs the switch`: one row in `view_as_sessions`; audit has `view_as.end` `{reason:"switch"}` for the first target.
  - `end_view_as ends viewing and logs the reason`: returns true; `viewer_id()` = admin; audit `view_as.end` detail `{"reason":"exit"}`; a second call returns false and adds no row.
  - `end_view_as refuses an unknown reason` (22023).
  - `expiry ends viewing`: set `expires_at = now() - interval '1 second'` as the test owner; `viewer_id()` = admin; `my_view_state().view_lapsed = 'expired'`.
  - `demotion mid-view ends viewing` (Review Focus 3): set the admin's role to `admin`; `viewer_id()` = admin, `view_lapsed = 'access'`. Same for status `suspended`.
  - `another session of the same admin is not viewing` (Review Focus 2): same user, different `sessionId`: `is_viewing()` false.
  - `another admin cannot ride the session id`: a second super admin with the first's `sessionId`: `viewer_id()` is themselves.
  - `my_view_state describes the real caller while viewing`: `church_role = 'super_admin'`, `viewing_as_id` = target, `viewing_as_name` = target's `full_name`, `viewing_as_ministries` sorted names, `viewing_as_mfa_enrolled` true after inserting a verified `auth.mfa_factors` row.
  - `authenticated cannot read or write view_as_sessions directly`: select, insert and delete each reject with `/permission denied/`.
  - `prune_logs sweeps expired rows and logs them`: as `asService`, `select portal.prune_logs()`; row gone; audit `view_as.end` `{reason:"expired"}`; a live row stays.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run --project pglite src/test/pg/view-as-session.test.ts`
Expected: FAIL, `function portal.start_view_as(uuid) does not exist`.

- [ ] **Step 3: Write the migration.** Header comment lists the five parts and the decisions above (dotted action names, `view_lapsed`, switch logging). `viewer_id()` body is the spec's section 2 SQL verbatim.

- [ ] **Step 4: Run and see them pass**, then run the whole pglite project to prove nothing else moved.

Run: `npx vitest run --project pglite`
Expected: PASS.

- [ ] **Step 5: Commit** `feat(portal): view-as session table, viewer_id and start/end`.

---

### Task 2: Read paths switch to viewer_id, from the live catalogue

**Files:**
- Create: `scripts/view-as-inventory.mjs` (generator), `supabase/view-as-inventory.json` (committed inventory), `supabase/migrations/20261227000200_portal_view_as_reads.sql` (generated, then reviewed), `src/test/pg/view-as-fixture.ts`, `src/test/pg/view-as-fidelity.test.ts`
- Modify: `package.json` (script `"gen:view-as": "node scripts/view-as-inventory.mjs"`)

**Interfaces:**
- Consumes: `portal.viewer_id()`, `portal.start_view_as(uuid)` from Task 1.
- Produces: `supabase/view-as-inventory.json` shaped `{ "swap": string[], "keep": { "fn": string, "reason": string }[], "policies": { "schema": string, "table": string, "policy": string, "cmd": string }[] }`, where function entries are `schema.name(argtypes)`. `seedViewAsFixture(db: PGlite): Promise<ViewAsFixture>` with `ViewAsFixture = { superAdmin: string; admin: string; leadership: string; lead: string; staff: string; sensitiveMember: string; ministries: Record<string, string> }`.

Generator rules (the reviewer checks the generated SQL against these):
- Boot PGlite exactly as `buildSnapshot` in `src/test/pg/db.ts` does (stubs, then migrations sorting before `20261227000200`).
- **Functions:** every function in `portal` and `public` whose `prosrc` contains `auth.uid()`. Default: `provolatile in ('s','i')` goes to `swap`, volatile to `keep` with reason `write`. Always keep `portal.viewer_id`, `portal.is_viewing`, `portal.my_view_state`, `portal.start_view_as`, `portal.end_view_as`. Volatile read RPCs granted to `authenticated` are moved to `swap` by hand with a note; `portal.my_badge_count()` is one (plpgsql, volatile, read-only). Output `create or replace` from `pg_get_functiondef(oid)` with every `auth.uid()` replaced by `portal.viewer_id()`. Grants survive `create or replace`.
- **Policies:** every row of `pg_policies` in `public`, `portal`, `storage`, `realtime` whose `qual` contains `auth.uid()` and whose `cmd` is `SELECT` or `ALL`. Emit `alter policy … on … using (<qual with auth.uid() → portal.viewer_id()>)`. For an `ALL` policy whose `with_check` is null, also emit `with check (<the original qual>)`: without it the swapped `using` would start governing inserts. Deparsed quals read `( SELECT auth.uid() AS uid)`; the token replace keeps them valid.
- Update, delete and insert policies, and every `with check`, are untouched.

- [ ] **Step 1: Write the failing tests** in `src/test/pg/view-as-fidelity.test.ts`:
  - `inventory: no select-side policy or swapped function still reads auth.uid()` (Review Focus 1): after all migrations, `pg_policies` rows with `cmd in ('SELECT','ALL')` and `qual like '%auth.uid()%'` in the four schemas = `[]`; every function in `portal`/`public` with `auth.uid()` in `prosrc` is listed in the inventory's `keep`; no `swap` entry's `prosrc` contains `auth.uid()`.
  - `inventory: every keep entry has a reason` and `every inventory entry still exists` (no stale names).
  - `fidelity: tables and views match for <role>`, one per fixture person (`staff`, `lead`, `leadership`, `admin`, `sensitiveMember`, another `superAdmin`): for every relation in `public`, `portal` and `storage.objects` that `authenticated` can select (`has_table_privilege('authenticated', oid, 'select')`), `select * from <rel> order by 1` run with `asUser(person, { aal: "aal2" })` equals the same select run by the viewing super admin (`asUser(superAdmin, { aal: "aal2", sessionId: S })` after `start_view_as(person)` in that session). The person runs at aal2 because the `auth.jwt()` helpers see the admin's aal2 (spec section 5).
  - `fidelity: read RPCs match for <role>`: `portal.my_access()`, `portal.my_badge_count()`, `portal.my_show_online()`, `portal.directory_contacts()`, `portal.search_portal('a', 50)`, `portal.search_forum('a')`.
  - `fidelity: sensitive files stay closed while viewing`: the sensitive member, with a live unlock on their own session, sees the folder's `files` rows; the super admin viewing them sees the folder but no rows, and `portal.current_unlock_until(folder)` is null.
  - `guard: fixture is not empty`: as the super admin not viewing, each of `profiles, ministries, ministry_members, folders, files, posts, events, forum_threads, ministry_plans, section_visits` returns at least one row.
  - `not viewing, nothing changes`: for the staff fixture, a sample of selects as themselves before and after this migration (`createTestDb({ before: "20261227000200" })` vs full) return the same rows.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run --project pglite src/test/pg/view-as-fidelity.test.ts`
Expected: FAIL on the inventory test (policies still read `auth.uid()`) and the fidelity tests (super admin sees more than staff).

- [ ] **Step 3: Write `seedViewAsFixture`** (one ministry with a sensitive folder, one ordinary ministry; each fixture person owns at least one row in every table with an owner column; one draft, notification and section visit per person) and **the generator**; run `npm run gen:view-as`, review the SQL by hand against the rules above, add the migration's header comment (generated from the catalogue on the date, how to regenerate, the `ALL`-policy rule).

- [ ] **Step 4: Run and see them pass**, then the whole pglite project.

Run: `npx vitest run --project pglite`
Expected: PASS.

- [ ] **Step 5: Commit** `feat(portal): read helpers and select policies follow viewer_id`.

---

### Task 3: Writes are refused while viewing (tables, storage, presence)

**Files:**
- Create: `supabase/migrations/20261227000300_portal_view_as_read_only.sql`, `src/test/pg/view-as-read-only.test.ts`

**Interfaces:**
- Consumes: `portal.is_viewing()`, `seedViewAsFixture()`.
- Produces: `portal.refuse_while_viewing() returns trigger` (plpgsql, `set search_path = ''`, raises `view_as_read_only` with errcode `P0001` when `portal.is_viewing()`); trigger `refuse_while_viewing` `before insert or update or delete … for each row` on every base table in `public` and `portal` except `portal.view_as_sessions` and `public.audit_log`, attached by a `do` loop over `information_schema.tables`; restrictive policies `portal_view_as_no_insert` / `_no_update` / `_no_delete` on `storage.objects` (`not (select portal.is_viewing())`), and restrictive `portal_online_presence_no_view_as` for insert on `realtime.messages`.

Storage uses restrictive policies rather than editing each write policy (spec section 4, layer 2): same effect, and a bucket policy added later is covered too.

- [ ] **Step 1: Write the failing tests:**
  - `every public and portal table carries refuse_while_viewing` (Review Focus 1): from `information_schema.tables` (base tables, both schemas) minus the two exceptions, each has a `pg_trigger` row named `refuse_while_viewing` that is enabled, `BEFORE`, row-level, for insert, update and delete.
  - `every table refuses insert, update and delete while viewing`: for each table from the same query, run as the viewing super admin on a seeded row (rows fire row triggers; `where false` fires nothing): `update <t> set <first column> = <first column> where ctid = (select ctid from <t> limit 1)`, `delete from <t> where ctid = …`, and `insert into <t> select * from <t> limit 1`. Each must reject with `view_as_read_only`, or with a privilege error that the same statement also gets from the admin when not viewing. Tables with no row visible to the test owner are listed in the test as known-empty and asserted to stay empty in the fixture.
  - `the same writes still work for the admin when not viewing` (sample: `posts`, `events`, `folders`).
  - `write RPCs are refused while viewing`: `portal.mark_seen('{updates}')`, `portal.record_contact(<staff>)`, `portal.set_push_pref('updates', true)`, `portal.save_push_subscription(...)`, `portal.resolve_plan_comment(...)`, `portal.offboard_person(...)`, `portal.lock_my_sensitive_folders()`, and the plan, upload and forum write RPCs found by `grep "create function portal\.\(submit\|save\|record\|post\|reply\)" supabase/migrations`, each rejects `/view_as_read_only/`.
  - `storage insert, update and delete are refused while viewing` for `portal-files` and `portal-avatars`; the same insert passes when not viewing.
  - `presence insert is refused while viewing` (Review Focus 5): insert into `realtime.messages` with `realtime.topic()` set to `portal:online` and extension `presence` fails while viewing and succeeds otherwise (follow `online-presence.test.ts` for the topic setup).
  - `no definer function authenticated can call writes outside public and portal unchecked` (Review Focus 5): every `prosecdef` function in `portal`/`public` executable by `authenticated` whose `prosrc` matches `(insert\s+into|update|delete\s+from)\s+(storage|auth|realtime)\.` is in an explicit list in the test that each calls `portal.is_viewing()`; expected today: empty (`sweep_forum_orphans` is `service_role` only, which the test asserts).
  - `service role and anon are never viewing`: `asService` and `asAnon` see `portal.is_viewing() = false` and can write as before.
  - `start_view_as and end_view_as still work while viewing` (their tables are the two exceptions).

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run --project pglite src/test/pg/view-as-read-only.test.ts`
Expected: FAIL, writes succeed while viewing.

- [ ] **Step 3: Write the migration.** The header states the two exceptions, the `P0001`/`view_as_read_only` contract the app matches on, and that any table created later needs `create trigger refuse_while_viewing …` (the test enforces it).

- [ ] **Step 4: Run** `npx vitest run --project pglite`. Expected: PASS.

- [ ] **Step 5: Commit** `feat(portal): refuse every write while viewing as`.

---

### Task 4: getPortalViewer, and every loader reads as the viewer

**Files:**
- Create: `src/lib/portal/view-as/state.ts`, `src/lib/portal/view-as/viewer.ts`, `src/lib/portal/view-as/state.test.ts`, `src/lib/portal/view-as/no-get-user.test.ts`, `src/lib/portal/view-as/loader-fidelity.test.ts`, `src/test/recordingClient.ts`
- Modify: `src/lib/portal/database.types.ts` (portal functions `viewer_id`, `is_viewing`, `start_view_as`, `end_view_as`, `my_view_state`), `src/lib/portal/calendar/session.ts`, `src/lib/portal/admin/guard.ts` (`requireAdmin`, `requireSuperAdmin`), `src/lib/portal/home/load.ts` (both lookups), `src/lib/portal/search/load.ts`, `src/lib/portal/birthdays/load.ts`, `src/lib/portal/seen/load.ts`, `src/lib/portal/account/load.ts`, `src/lib/portal/push/load.ts`, `src/lib/portal/account/actions.ts`, `src/lib/portal/birthdays/actions.ts`, `src/lib/portal/push/actions.ts`

These are every non-test file under `src/lib/portal` and `src/app/portal` that calls `auth.getUser()` today, plus `auth/actions.ts` (allow-listed). `shell/load.ts`, `forum/view.ts`, `plans/detail.ts`, `files/*`, `updates/*` and `forum/*` take their uid from `calendarCaller()` (directly or as `filesCaller`, `forumCaller`, `updatesCaller`), so they switch with it.

**Interfaces:**
- Produces:
  - `type ViewingAs = { id: string; name: string; firstName: string; role: ChurchRole; ministries: string[]; expiresAt: string; mfaEnrolled: boolean }`
  - `type ViewState = { real: { status: AccountStatus | undefined; churchRole: ChurchRole | undefined; mfaRequiredFrom: string | null; detailsAnswered: boolean; sensitiveMember: boolean }; viewingAs: ViewingAs | null; lapsed: "expired" | "access" | null }`
  - `viewStateFrom(row: Record<string, unknown> | null | undefined): ViewState` (pure, `state.ts`; `firstName` via `firstName()` from `src/lib/portal/names.ts`, falling back to the full name)
  - `type PortalViewer = { uid: string; realUid: string; viewingAs: ViewingAs | null }`
  - `getPortalViewer(): Promise<PortalViewer | null>` (`viewer.ts`, `server-only`, wrapped in React `cache()` so one request reads `my_view_state` once). Null when signed out or when `my_view_state` fails: fail closed, never fall back to the real uid.
  - `readOnlyRefusal(viewer: PortalViewer | null): ActionResult | null` (`ActionResult` from `src/lib/portal/auth/schema.ts`): the read-only result for write actions while viewing (message `Read-only while viewing as {first name}.`), else null.

- [ ] **Step 1: Write the failing tests:**
  - `state.test.ts`: `not viewing when viewing_as_id is null`; `viewing builds ViewingAs` (name "Celine Robinson" → `firstName` "Celine", ministries kept in order); `lapsed passes through`; `a missing row gives undefined status` (so the proxy treats it as pending).
  - `no-get-user.test.ts`, `only the allow-list calls auth.getUser or auth.getClaims`: walk `src/lib/portal`, `src/app/portal`, `src/app/api/portal` (non-test `.ts/.tsx`); files containing `auth.getUser(` or `auth.getClaims(` equal exactly `["src/lib/portal/auth/actions.ts", "src/lib/portal/view-as/viewer.ts", "src/lib/portal/files/unlock.ts"]` (`src/proxy.ts` is outside the roots and allowed).
  - `loader-fidelity.test.ts` (the spec's screen fidelity test, at unit level: the PGlite harness has no PostgREST, so each loader runs against `recordingClient`, which records every builder call and RPC like `seen/load.test.ts` does): for `loadShellViewer`, home's two loaders, search, birthdays, `loadUnread`, `calendarCaller`, `requireAdmin` and the forum and plan detail viewers, run once with `getPortalViewer` mocked to `{ uid: T, realUid: T }` and once to `{ uid: T, realUid: A, viewingAs }`; assert `the real admin's id never reaches a query` (no recorded argument contains `A`) and `both runs return equal data`.
  - `actions refuse while viewing`: `account/actions`, `birthdays/actions`, `push/actions` exported actions return the read-only result and make no client call when viewing.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run --project unit src/lib/portal/view-as`
Expected: FAIL, module `./viewer` not found.

- [ ] **Step 3: Implement** `state.ts`, `viewer.ts`, `readOnlyRefusal`, the type edits, and switch each listed file to `getPortalViewer().uid`. `calendarCaller` keeps its role flags from `my_access()` (it describes the target while viewing). `account/load.ts` and `push/load.ts` return their existing "not signed in" shape when viewing; Task 7 adds the hidden notice.

- [ ] **Step 4: Run** `npx vitest run --project unit`. Expected: PASS (existing loader tests updated to mock `getPortalViewer` where they mocked `auth.getUser`).

- [ ] **Step 5: Commit** `feat(portal): loaders read as the viewer`.

---

### Task 5: Proxy gating on my_view_state, the read-only gate, target warnings

**Files:**
- Modify: `src/proxy.ts`, `src/proxy.test.ts`, `src/lib/portal/access.ts`, `src/lib/portal/access.test.ts`
- Create: `src/lib/portal/view-as/warning.ts`, `src/lib/portal/view-as/warning.test.ts`

**Interfaces:**
- Consumes: `viewStateFrom` (Task 4), `decidePortalAccess`, `AccessInput`, `torontoDate`.
- Produces:
  - `export const VIEW_AS_EXIT_ROUTE = "/api/portal/view-as/exit"` (in `access.ts`).
  - `type ViewAsGate = { kind: "allow" } | { kind: "refuse" } | { kind: "redirect"; to: string }`
  - `viewAsGate(i: { viewing: boolean; method: string; path: string }): ViewAsGate`: not viewing → allow; `GET`/`HEAD` under `/portal/about-you` → redirect `/portal`; other `GET`/`HEAD` → allow; any other method → allow only for exactly `VIEW_AS_EXIT_ROUTE`, else refuse.
  - `type TargetFacts = { status?: AccountStatus; churchRole?: ChurchRole; mfaRequiredFrom: string | null; detailsAnswered: boolean; sensitiveMember: boolean; mfaEnrolled: boolean }`
  - `targetBlockWarning(t: TargetFacts, firstName: string, today: string): string | null` (`warning.ts`): runs `decidePortalAccess({ path: "/portal", signedIn: true, today, nowMs: 0, aal: enrolled ? { current: "aal2", next: "aal2" } : { current: "aal1", next: "aal1" }, … })` and maps the reason.

Warning copy (the first is the spec's; the rest follow it):

| Reason | Text |
|---|---|
| `mfa_setup`, date set and due | `{First} can’t get in yet: two-step setup not done (required since {Month D, YYYY}).` |
| `mfa_setup`, sensitive member, no due date | `{First} can’t get in yet: two-step setup not done (required for a sensitive folder).` |
| `mfa_setup`, no date (super admin, admin, leadership) | `{First} can’t get in yet: two-step setup not done (required now).` |
| `details_required` | `{First} can’t get in yet: About you not answered.` |
| `pending` | `{First} can’t get in yet: account waiting for approval.` |
| `blocked`, suspended | `{First} can’t get in: account suspended.` |
| `blocked`, declined | `{First} can’t get in: account declined.` |

The banner shows a leading `⚠` icon (Task 9); the string carries no icon.

Proxy changes: read `portal.my_view_state` instead of `my_access`, and build `decidePortalAccess` from `ViewState.real` only. If `lapsed` is set, call `portal.end_view_as(lapsed)` and, for `expired`, set request header `x-portal-view-ended: expired` and rebuild `session.response` with `NextResponse.next({ request })` the way `setAll` does. Then apply `viewAsGate` when viewing: `refuse` → 403 with the read-only body (pages and API alike, cookies and `Cache-Control: private, no-store` carried); `redirect` → redirect. On a `signout` decision while viewing, call `end_view_as('idle')` before `auth.signOut`.

- [ ] **Step 1: Write the failing tests:**
  - `access.test.ts`, describe `viewAsGate`: `allows everything when not viewing`; `allows GET and HEAD while viewing`; `refuses POST, PUT, PATCH and DELETE under /portal and /api/portal while viewing`; `allows POST to the exit route only` (a lookalike `/api/portal/view-as/exit2` is refused); `sends About you to /portal while viewing`.
  - `warning.test.ts`: one test per table row with Celine and today `2027-01-06`, e.g. `staff with a due date and no factor` → `Celine can’t get in yet: two-step setup not done (required since January 5, 2027).`; `enrolled but not verified is not a block` → null; `approved, answered, no two-step due` → null; `date in the future is not a block` → null.
  - `src/proxy.test.ts` (extend it; mock `@supabase/ssr` `createServerClient` to return a stub whose `rpc("my_view_state")`, `auth.getClaims`, `auth.mfa.getAuthenticatorAssuranceLevel`, `auth.signOut` and `rpc("end_view_as")` are spies): `gates on the real caller, not the target` (target pending, real super admin approved: allow); `never sends the admin to the target’s two-step setup` (target staff with due date, admin aal2: allow); `a suspended target never signs the admin out` (Review Focus 3); `refuses a POST from a page that never saw the banner` (Review Focus 2: viewing, `POST /portal/files` with a `Next-Action` header → 403 read-only body); `allows POST to the exit route while viewing`; `an expired view ends with reason expired and flags the request`; `demotion lapse ends with reason access and no notice header`; `idle sign-out while viewing ends view-as first` (Review Focus 4: `end_view_as("idle")` called before `signOut`); `does not call my_access`.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run --project unit src/lib/portal/access.test.ts src/lib/portal/view-as/warning.test.ts src/proxy.test.ts`
Expected: FAIL, `viewAsGate` not exported.

- [ ] **Step 3: Implement** `viewAsGate`, `VIEW_AS_EXIT_ROUTE`, `targetBlockWarning` (dates through `formatDay` from `src/components/portal/admin/format.ts`; move it to `src/lib/portal/` if the import direction from `lib` to `components` is wrong for this repo), and the proxy changes. `detailsAnsweredFrom` and `sensitiveMemberFrom` keep working on the `my_view_state` row (same column names).

- [ ] **Step 4: Run** `npx vitest run --project unit`. Expected: PASS.

- [ ] **Step 5: Commit** `feat(portal): proxy gates the real session and refuses writes while viewing`.

---

### Task 6: Service-role paths

**Files:**
- Create: `src/lib/portal/view-as/service-role.test.ts`
- Modify: `src/lib/portal/files/unlock.ts`, `src/lib/portal/files/actions.ts` (before `signSensitiveLink`), `src/app/portal/auth/confirm/route.ts` (before `notifyAdminsOfSignup`), `src/lib/portal/push/actions.ts` (before `allowPushSave`), `src/lib/portal/updates/actions.ts` (before `announceChurchWide`), `src/lib/portal/admin/actions.ts` and `src/lib/portal/admin/offboard.ts` (before `setBan`, `deleteAllFactors`), `src/lib/portal/calendar/actions.ts` (before `decidedEventOwner`), `src/lib/portal/directory/actions.ts` (before `relayContact`), `src/lib/portal/admin/digest-actions.ts` (before the manual send)
- Modify: `docs/security/SECURITY-PLAN.md` (a "View as and the service role" table)

**Interfaces:**
- Consumes: `getPortalViewer()`, `readOnlyRefusal()` (Task 4).
- Produces: nothing new; each session-triggered path returns its existing failure shape (or `readOnlyRefusal`) before `createPortalAdminClient()` runs.

Audit, every `createPortalAdminClient` / secret-key user (from `grep -rln createPortalAdminClient src`), recorded in the SECURITY-PLAN table:

| Path | Triggered by | While viewing |
|---|---|---|
| `api/portal/calendar/[token]`, `push/drain`, `security-alerts/drain`, `storage-sweep`, `word-drafts`, `word-drafts/remind`, `api/portal/digest` | token or `CRON_SECRET`, skipped by the proxy, no session | not reachable as a viewer; no change |
| `src/lib/events/public.ts`, `api/contact`, `api/subscribe` (throttle) | public site, no portal session | no change |
| `admin/digest-load.ts` (`weekRun`) | admin page GET, reads only, no per-person data | allowed |
| `files/unlock.ts` grant, `files/sensitive-sign.ts`, `auth/notify-admins.ts`, `updates/announce.ts`, `auth/throttle.ts` `allowPushSave`, `admin/auth-admin.ts`, `calendar/owner-contact.ts`, `directory/relay.ts`, `digest/live.ts` manual send | a session request | refused before the admin client |

- [ ] **Step 1: Write the failing test** `each session-triggered service-role path refuses while viewing` (Review Focus 5): one `it` per row of the last table line, with `getPortalViewer` mocked as viewing and `@/lib/portal/supabase/admin` mocked so `createPortalAdminClient` is a spy; assert the spy is never called and the path's failure result comes back. Plus `guard: the same paths reach the admin client when not viewing` for the unlock grant and `notifyAdminsOfSignup`.

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run --project unit src/lib/portal/view-as/service-role.test.ts`
Expected: FAIL, admin client called.

- [ ] **Step 3: Add the checks** at each call site (before the admin client, after input validation), and the SECURITY-PLAN table.

- [ ] **Step 4: Run** `npx vitest run --project unit`. Expected: PASS.

- [ ] **Step 5: Commit** `fix(portal): service-role paths refuse while viewing as`.

---

### Task 7: No side effects, hidden pages, read-only screens

**Files:**
- Create: `src/components/portal/view-as/ViewAsContext.tsx`, `src/components/portal/view-as/HiddenWhileViewing.tsx`, `src/components/portal/view-as/ReadOnlyNote.tsx`, `src/components/portal/view-as/side-effects.test.tsx`, `src/components/portal/view-as/write-surfaces.test.ts`
- Modify: `src/lib/portal/shell/nav.ts` (`ShellViewer`), `src/lib/portal/shell/load.ts`, `src/components/portal/PortalFrame.tsx`, `src/components/portal/seen/MarkSeen.tsx`, `src/components/portal/home/HomeView.tsx` (`PushOptInCard`), `src/app/portal/account/page.tsx`, `src/app/portal/security/setup/page.tsx`, `src/app/portal/security/verify/page.tsx`, the sensitive folder screen under `src/components/portal/files/` (`SensitiveUnlock.tsx`), and each client component the write-surface test lists

**Interfaces:**
- Consumes: `getPortalViewer`, `targetBlockWarning`, `torontoDate`, `my_access` row via `calendarCaller`.
- Produces:
  - `type ViewAsBanner = { id: string; name: string; firstName: string; role: ChurchRole; ministries: string[]; expiresAt: string; warning: string | null }`
  - `ShellViewer` gains `viewAs: ViewAsBanner | null` and `viewEnded: "expired" | null` (from the `x-portal-view-ended` request header). `NONE` in `PortalFrame` gets both as null.
  - `ViewAsProvider({ value: ViewAsBanner | null, children })` and `useViewAs(): { readOnly: boolean; firstName: string | null }`.
  - `HiddenWhileViewing({ firstName }: { firstName: string })` renders exactly `Hidden while viewing as {firstName}. This is their private account information.`
  - `ReadOnlyNote({ firstName })` renders `Read-only while viewing as {firstName}.`

Behaviour while viewing:
- `PortalFrame`: no `shellAccess()` refresh (a POST, refused by the gate; the layout value stays); `OnlineProvider` gets `me={null}`, so presence is never tracked and the pref sync never fires; no `BadgeSync`, no `PushDeviceCheck`; `RegisterWorker` unchanged.
- `MarkSeen` does nothing. `PushOptInCard` isn't rendered.
- Account and security pages render `HiddenWhileViewing` only (this covers the calendar feed link, push devices, email preferences, two-step factors and recovery).
- Sensitive folder screen: lists unchanged; instead of the unlock form, `This folder is sensitive. Its files stay closed while viewing as {first name}.`
- File open and download go through Task 8's GET route while viewing (Dwayne, December 27: ordinary files must open). Sensitive folder files stay closed (above).
- Every write form or button: disabled with `ReadOnlyNote` above the form, or hidden where a disabled control would mislead.

- [ ] **Step 1: Write the failing tests:**
  - `side-effects.test.tsx`: `PortalFrame while viewing never calls shellAccess` (navigate twice); `never tracks presence` (`OnlineProvider` receives null); `renders no BadgeSync or PushDeviceCheck`; `MarkSeen while viewing calls no action`; `guard: not viewing, all four still run`.
  - `hidden pages show the notice`: account page and both security pages with a viewing `getPortalViewer` mock render exactly the hidden copy for `Celine` and none of `CalendarFeedSection`, `PushSettingsSection`, `ShowOnlineSwitch`, `TotpSetup`.
  - `sensitive folder stays closed while viewing`: the notice renders and the unlock form doesn't.
  - `write-surfaces.test.ts`, `every client component that imports a portal action respects read-only`: every non-test `.tsx` under `src/components/portal` importing from `@/lib/portal/*/actions` either calls `useViewAs(` or is on an allow-list in the test (`SignOutButton.tsx`, `view-as/*`, `auth/*`, the two-step components), each entry with a one-line reason.
  - `loadShellViewer while viewing returns the banner with the warning`: viewing Celine (staff, `mfa_required_from` 2027-01-05, no factor, today 2027-01-06) → `viewAs.warning` is the two-step line; `viewEnded` is `"expired"` when the header is present.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run --project unit src/components/portal/view-as`
Expected: FAIL.

- [ ] **Step 3: Implement** the context, notices, `ShellViewer` fields, frame and page changes, and the read-only pass over the components the write-surface test lists.

- [ ] **Step 4: Run** `npx vitest run --project unit`. Expected: PASS, including `src/test/apostrophes.test.ts`.

- [ ] **Step 5: Commit** `feat(portal): no side effects and private pages hidden while viewing as`.

---

### Task 8: Files open while viewing

Dwayne's decision (December 27, 2026): while viewing, ordinary files open and download exactly as they would for the person. Sensitive folder files stay closed. The existing `viewUrl`, `downloadUrl` and `forumAttachmentUrl` server actions are POSTs, which the Task 5 gate refuses, so viewing uses a GET route instead. The route runs the same checks as the actions, as the viewer, through the caller's own Supabase client, so RLS on `files`, `folders`, forum attachments and `storage.objects` (switched to `viewer_id()` in Task 2) decides what opens.

**Files:**
- Create: `src/app/api/portal/view-as/file/route.ts`, `src/app/api/portal/view-as/file/route.test.ts`, `src/lib/portal/files/link.ts`, `src/lib/portal/files/link.test.ts`
- Modify: `src/lib/portal/files/actions.ts` (`viewUrl`, `downloadUrl` call the shared function), `src/lib/portal/forum/attachments.ts` (`forumAttachmentUrl` calls it), the client components that call those three actions (open through the route when `useViewAs().readOnly`), `src/lib/portal/access.ts` only if the route needs a path constant

**Interfaces:**
- Consumes: `getPortalViewer()` (Task 4), `useViewAs()` (Task 7), `filesCaller`, `signView`, `signDownload`, `isSensitiveFolder`, `previewOf`.
- Produces:
  - `type FileLinkKind = "view" | "download"` and `type FileLinkSource = "library" | "forum"`.
  - `fileLink(caller: FilesCaller, input: { source: FileLinkSource; id: string; kind: FileLinkKind; folderId?: string }, opts: { viewing: boolean }): Promise<DownloadResult>`. This is the non-sensitive path that both the actions and the route use. With `viewing: true`, a file in a sensitive folder returns `{ ok: false, error: SENSITIVE_CLOSED }` before any record or unlock call. With `viewing: false`, the sensitive branch is unchanged: the actions keep calling `recordSensitive` and `signSensitiveLink` themselves.
  - `SENSITIVE_CLOSED` in `src/lib/portal/files/copy.ts`, exactly: `This folder is sensitive. Its files stay closed while viewing.`
  - `GET /api/portal/view-as/file?source=library|forum&id=<uuid>&kind=view|download`. Zod-validated. Responds only while viewing (`getPortalViewer().viewingAs` set). Otherwise it returns 404, so the route never becomes a second way to fetch files outside view-as. On success, 302 to the signed URL with `Cache-Control: no-store`; on failure, 404 with `{ "error": "<copy>" }`. It writes nothing and logs nothing to the audit log; each open isn't logged, which matches the spec's "Pages viewed aren't logged individually."

- [ ] **Step 1: Write the failing tests**
  - `link.test.ts`:
    - `viewing: a library file the person can see signs a view link`;
    - `viewing: a file the person can't see returns NOT_FOUND`, using the RLS-shaped mock where `files` returns no row;
    - `viewing: a sensitive folder file returns SENSITIVE_CLOSED and never calls recordSensitive or the unlock`;
    - `viewing: a forum attachment the person can see signs a download link`;
    - `viewing: view of a non-previewable mime returns NO_PREVIEW`;
    - `guard: not viewing, a sensitive file still goes through recordSensitive` (the actions are unchanged).
  - `route.test.ts`:
    - `404 when not viewing`;
    - `400 on a bad id or kind`;
    - `302 to the signed URL with no-store while viewing`;
    - `404 with the copy when fileLink refuses`;
    - `never calls a server action or the admin client`.
  - The PGlite fidelity check, added to Task 2's fidelity file as `fidelity: storage objects a viewer can sign match the person's`: for the `staff` and `sensitiveMember` fixtures, the set of `storage.objects` names readable while viewing equals the set readable as the person, minus objects in sensitive folders when viewing.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run --project unit src/lib/portal/files/link.test.ts src/app/api/portal/view-as/file`
Expected: FAIL.

- [ ] **Step 3: Implement** `fileLink`, the route, and the switch in the three actions and their client callers. Client: while `readOnly`, an open or download button becomes a plain link to the route (`target="_blank"` for view, `download` for download), so no POST is ever made.

- [ ] **Step 4: Run** `npx vitest run --project unit` and `npx vitest run --project pglite`. Expected: PASS.

- [ ] **Step 5: Commit** `feat(portal): files open while viewing as, sensitive files stay closed`.

---

### Task 9: Start, banner, exit, sign-out and Audit labels

**Files:**
- Create: `src/lib/portal/view-as/actions.ts`, `src/app/api/portal/view-as/exit/route.ts`, `src/components/portal/view-as/ViewAsBanner.tsx`, `src/components/portal/view-as/ViewAsButton.tsx`, `src/components/portal/view-as/ViewEndedNotice.tsx`, tests beside each (`*.test.ts(x)`), `src/app/api/portal/view-as/exit/route.test.ts`
- Modify: `src/components/portal/admin/PersonRow.tsx` (`PersonRow`, `PersonCard`), `src/components/portal/admin/PeopleScreen.tsx`, `src/components/portal/admin/PersonScreen.tsx`, `src/components/portal/PortalFrame.tsx` (banner above `PortalShell`, notice), `src/components/portal/SignOutButton.tsx`, `src/app/portal/admin/audit/page.tsx`

**Interfaces:**
- Consumes: `useViewAs`, `ViewAsBanner` data (Task 7), `VIEW_AS_EXIT_ROUTE` (Task 5), `ROLE_LABELS`, `ministryList`.
- Produces:
  - `startViewAs(targetId: string): Promise<ActionResult>` (`"use server"`): Zod uuid; refuses when `getPortalViewer()` is null; calls `start_view_as`; maps 42501 and 22023 to portal-voice messages (wording is the builder's call per the spec); on success the client does `window.location.assign("/portal")` (full load, so the layout re-renders).
  - `POST /api/portal/view-as/exit`, JSON `{ reason: "exit" | "switch" | "sign_out" }` (Zod): same-origin check on `Origin` (403 otherwise); reads the target id from `my_view_state` before ending; calls `end_view_as(reason)`; returns `{ next }` = `/portal/admin/people/{target}` for exit, `/portal/admin/people` for switch, `/portal/sign-in` for sign_out; `Cache-Control: private, no-store`.
  - `shortName(fullName: string): string` → `Celine R.` (first name, last word's initial and a full stop; one word stays as is).
  - `ViewAsBanner({ value }: { value: ViewAsBanner })`, `ViewAsButton({ personId, name })`, `ViewEndedNotice()`.

- [ ] **Step 1: Write the failing tests:**
  - `ViewAsBanner.test.tsx`: `shows name, role and ministries` → text `Viewing as Celine R.`, `Staff`, `Graphics, Media`, `Read-only`, `24 min left` (fake clock 24 minutes before `expiresAt`); `shows the warning line with the ⚠ icon when set`; `Exit posts reason exit and loads next`; `Switch person posts reason switch`; `reloads the page at expiry`; `banner is burgundy with white text` (classes `bg-burgundy` and `text-white`); `Exit and Switch person are at least 44 px tall` (`min-h-11`).
  - `ViewEndedNotice.test.tsx`: renders exactly `View as ended after 30 minutes.` once.
  - `ViewAsButton` / People tests: `shows View as on approved rows for a super admin`; `not on own row`; `not on suspended or declined rows`; `not for an admin who isn't a super admin` (`PeopleScreen` gets `canViewAs` from the load's `superAdmin`); `person page shows View as for an approved person`.
  - `actions.test.ts`: `refuses a bad id` (no RPC); `maps 42501`; `returns ok on success`.
  - `route.test.ts`: `refuses a cross-origin post`; `refuses an unknown reason`; `ends with the reason and returns next for exit, switch and sign_out`; `not viewing returns next without logging` (`end_view_as` returns false).
  - `SignOutButton.test.tsx`: `sign out while viewing posts exit before signOut` (Review Focus 4: fetch to the exit route with `sign_out` resolves before the `signOut` action is called; if the fetch fails, `signOut` still runs).
  - Audit page test: `labels view-as events` → `view_as.start` shows `View as started`, `view_as.end` shows `View as ended`.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run --project unit src/components/portal/view-as src/lib/portal/view-as src/app/api/portal/view-as src/components/portal/admin src/components/portal/SignOutButton.test.tsx src/app/portal/admin/audit`
Expected: FAIL.

- [ ] **Step 3: Implement.** The banner is a fixed bar above the shell, not part of `PortalShell`, so it never reads as normal UI; it reserves its own height so it covers no content, and wraps to two lines on narrow screens with Exit always visible.

- [ ] **Step 4: Run** `npx vitest run` (both projects) and `npm run lint` and `npx tsc --noEmit`. Expected: all pass.

- [ ] **Step 5: Commit** `feat(portal): view-as button, banner and exit`.

---

### Task 10: Release

**Files:**
- Modify: `docs/portal/LAUNCH-CHECKLIST.md` (new section "One-time: View as release (`feat/portal-view-as`)"), `docs/portal/ACCESS-POLICY.md` (only once the pastors approve), `../LEDGER.md` (Design Office stamp)
- Create: `docs/design-office/view-as/evidence.md` (screenshots and notes for the review)

**Interfaces:** none.

- [ ] **Step 1: Write the LAUNCH-CHECKLIST section**, each line a checkbox needing Dwayne's OK:
  - **Hard gate:** the pastors approve "Super admins can view the portal as you, read-only, to check access. Every view is recorded." in `docs/portal/ACCESS-POLICY.md` ("Checking what you can see"). Until then nothing below is pushed. When they approve, delete the line `*Awaiting the pastors’ approval; not in force until approved.*` in the same release commit.
  - **Before the push (security review R1, December 28, 2026):** on hosted, `select has_table_privilege('postgres', 'auth.sessions', 'select')` returns true. `portal.viewer_id()` reads `auth.sessions` from `20261227000400` on, and every RLS helper calls it, so if this is false the whole portal errors for everyone. Stop and fix the grant first.
  - `supabase db push` the four migrations in order: `20261227000100_portal_view_as_sessions.sql`, `20261227000200_portal_view_as_reads.sql`, `20261227000300_portal_view_as_read_only.sql`, `20261227000400_portal_view_as_hardening.sql`. Main must not go out before them. Before pushing, rerun `npm run gen:view-as` against a snapshot that includes every migration already on production and confirm the generated `0200` is unchanged (a migration merged since this branch was cut may have added a read helper).
  - After the push, smoke test the two-step reset (security re-review R2): view as a staff member, have a second Super Admin reset your two-step, reload, and confirm the view has ended. If it hasn't, hosted Auth isn't lowering the session to aal1 on factor removal; the token check still ends the view within the hour, but note it in the LEDGER.
  - After the push: `select count(*) from pg_trigger where tgname = 'refuse_while_viewing'` equals the count of base tables in `public` and `portal` minus two.
  - On hosted, confirm `postgres` owns every table in `public` and `portal`: `select schemaname, tablename, tableowner from pg_tables where schemaname in ('public', 'portal') and tableowner <> 'postgres'` returns no rows. The trigger loop in `20261227000300` walks `information_schema.tables`, which lists only tables the running role has rights on, so a table owned by another role would be skipped silently while `src/test/pg/view-as-read-only.test.ts` (the catalog check near line 142, run as the PGlite superuser) still passes. Any row returned: attach `refuse_while_viewing` to that table by hand before going on.
  - `npm run gen:types`, diff against the hand-edited types, commit `chore(portal): regenerate types after view-as push`.
  - Production smoke check (spec, Rollout): Dwayne views as one staff member, one lead and one leadership person; on each, tries one write (post an update or upload a file) and sees it refused; checks the banner name, role, ministries and minutes; exits; confirms Admin → Audit shows a start and an end for each.
  - No `src/lib/portal/changes/entries.ts` entry: Super Admin only, nothing staff see changes.
  - Rollback: `drop trigger refuse_while_viewing` is not a rollback (it removes the write guard). Roll back by deleting every `view_as_sessions` row and revoking `execute` on `portal.start_view_as` from `authenticated`; `viewer_id()` then always equals `auth.uid()`.

- [ ] **Step 2: Security review.** Dispatch the `security-reviewer` agent on the three migrations, `src/proxy.ts`, `src/lib/portal/view-as/`, the exit route and the Task 6 call sites, with the spec's anti-goals as the brief. Fix every critical and high finding with a test; rerun `npx vitest run`.

- [ ] **Step 3: Design Office review** (portal UI is design-gated, `~/.claude/rules/common/design-gate.md`). Build the evidence pack in `docs/design-office/view-as/evidence.md`: the banner (desktop and phone, with and without a warning line, at 1 minute left), the expiry notice, a hidden page, the sensitive-folder note, the read-only note on a form, the View as button on People and the person page. Run the review from `corex-creative-council` ("The Design Office") with fresh reviewer subagents. Ship only on SHIP; stamp `../LEDGER.md` with a line in the existing format (`- 2027-01-DD · Design Office: SHIP … · KCLC portal View as: banner, expiry notice, hidden notice, read-only notes, View as button · heads … · scores …`). Until then any screenshot shared is labelled "not yet reviewed".

- [ ] **Step 4: Verify** `npx vitest run`, `npm run lint`, `npx tsc --noEmit`, `npm run build` all exit 0.

- [ ] **Step 5: Commit** `docs(portal): view-as release checklist and review stamps`. Push and the production steps wait for Dwayne and the pastors' approval.
