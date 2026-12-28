# Staff portal: Super Admin "View as"

**Status:** draft for Dwayne's approval, December 27, 2026
**Branch:** `feat/portal-view-as` (from `origin/main` 8fde9d5)

## Why

Dwayne (Super Admin) needs to see the portal exactly as a given staff member sees it. There are two uses:

1. **Launch check, before December 31.** Walk through real people's views and confirm each person's access is right: role, ministries, folders, plans, forum, calendar.
2. **Support after launch.** When someone says "I can't see X", look at their view instead of guessing.

The work runs over Dwayne's Jamaica trip (December 29 to January 12). He's bringing his laptop.

## Goals

- A Super Admin picks any approved person who isn't a Super Admin (Dwayne's call, December 28, 2026) and browses the whole portal as that person: same tabs, same lists, same counts, same empty states.
- Fidelity comes from the database rules the portal already enforces, not from screens pretending, and every page loader reads as the same person (section 3a), so screens match too.
- Strictly read-only while viewing. Nothing can be created, changed, approved, uploaded or deleted as anyone.
- Every start and end is recorded in the admin audit log.
- One obvious way out, always on screen.

## Non-goals

- Admins, leadership and staff don't get this. Super Admin only.
- No "view as a role" with made-up people. It's always a real person.
- No acting on someone's behalf. Writes are refused, never redirected.
- No change to the `/portal/preview` fixture screens.

## Anti-goals (a failure even if it works)

- Any path where a write lands while viewing, through a form, a server action, an RPC, a trigger or storage.
- Viewing-as that outlives the Super Admin's own session, or survives their demotion.
- Showing secrets that belong to the person rather than to their access: calendar feed token, two-step factors, push devices, recovery details.
- The person's view changing because Dwayne viewed it: seen markers, unread counts, "online" status, read receipts.
- Opening sensitive-folder contents without Dwayne's own two-step unlock.

## Constraints found in the code

- **Access lives in Postgres RLS.** Policies and helpers read `(select auth.uid())` directly: about 190 references across the migrations, many in superseded versions. The central helpers (`is_approved`, `is_admin`, `is_super_admin`, `is_leadership`, `is_member`, `is_lead`, `my_access`, `can_see_folder`, `can_manage_folder`, `can_upload_to`, `my_details`, `my_badge_count`, `my_show_online` and others) carry most of the load.
- **The project uses Supabase publishable keys.** Minting a JWT for another user isn't an option, so `auth.uid()` will always be the real signed-in Super Admin.
- `portal.current_session_id()` already gives a per-session id from the JWT. Sensitive-folder unlocks are keyed on it.
- `src/proxy.ts` calls `portal.my_access()` and applies `decidePortalAccess` (MFA, details-answered, pending, idle).
- Server actions are POST requests. Page loads are GET.
- The service-role client (`createPortalAdminClient` or the secret key) is used in the sensitive unlock grant (`files/unlock.ts`), the calendar token feed, the word-drafts remind, push drain, security-alerts drain and storage-sweep crons, `src/lib/events/public.ts`, `auth/throttle.ts`, `auth/notify-admins.ts` and `updates/announce.ts`. These writes have no `auth.uid()`, so the refusal triggers don't cover them; section 4 audits each.
- Many page loaders filter by the real user id from `auth.getUser()` rather than relying on RLS alone: `shell/load.ts:25`, `home/load.ts`, `search/load.ts`, `birthdays/load.ts`, `seen/load.ts`, `calendar/session.ts`, `forum/view.ts:49-53`, `plans/detail.ts:228` and others.
- Eight helpers read `auth.jwt()` (for example `mfa_satisfied`, `can_manage_sensitive`, `session_aal2`). Those always see Dwayne's aal2.
- Two-step sign-in (aal2) is already required for Super Admins.

## Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | **Live read-only view-as through an "effective person" function in RLS** | Exact fidelity, one switch. Touches the checks that guard everything, so it needs heavy DB tests and a security review. | **Picked by Dwayne** |
| B | Access-check page: per-person list of what they can reach, computed by the DB | Low risk, about a day, good for a roster audit. Shows a list, not their screens. | Not picked. Could follow later as a summary tab. |
| C | Sign in as the person (magic link or minted session) | Skips their two-step, writes look like theirs, breaks the approved access policy. Minting isn't possible with publishable keys anyway. | Dropped |

## Design

### 1. One session row says who you're viewing as

New table `portal.view_as_sessions`:

| column | type | note |
|---|---|---|
| `session_id` | uuid PK | `portal.current_session_id()` of the Super Admin's session |
| `admin_id` | uuid | `auth.uid()` at start |
| `target_id` | uuid | the person being viewed |
| `started_at` | timestamptz | |
| `expires_at` | timestamptz | `started_at + 30 minutes`, extended on each start |

RLS is on, with no direct grants. It's touched only through the functions below.

- `portal.start_view_as(target uuid)`, security definer. It requires the **real** caller (by `auth.uid()`, never `viewer_id()`) to be an approved `super_admin` at aal2 with a non-null session id. The target must be approved, must not be the caller, and must not be a Super Admin (added December 28, 2026, migration 20261227000400). It upserts the row for this session, so there's one target at a time, and logs `view_as_start` with the target to the admin audit log.
- `portal.end_view_as()` deletes this session's row and logs `view_as_end`.
- Expired rows are ignored at read time and swept by the existing log-prune job.

### 2. `portal.viewer_id()`: who reads are for

```sql
-- stable, security definer, search_path ''
select coalesce(
  (select v.target_id
     from portal.view_as_sessions v
     join public.profiles a on a.id = v.admin_id
    where v.session_id = portal.current_session_id()
      and v.admin_id = (select auth.uid())
      and v.expires_at > now()
      and a.status = 'approved' and a.church_role = 'super_admin'),
-- December 28, 2026 (security review M1, L1; migration 20261227000400): the view also
-- needs the caller still at aal2 and their session still in auth.sessions, at aal2;
-- and it ends if the target becomes a Super Admin (re-review R2, R3).
  (select auth.uid()))
```

`portal.is_viewing()` is `viewer_id() is distinct from auth.uid()`.

Because the Super Admin check runs live, demotion or suspension ends viewing on the next request. A signed-out or expired session has a different or null session id, so the row stops matching.

### 3. Read paths switch to `viewer_id()`

A new migration `create or replace`s, in their **latest** versions:

- every read helper listed under Constraints, plus any other `portal.*` function used in a `using (...)` clause;
- every `for select` policy, and the `using` half of `for all` policies, that references `auth.uid()` directly (for example `author_id = auth.uid()` on drafts and notifications).

Each one swaps `(select auth.uid())` for `(select portal.viewer_id())`. `with check` clauses and write-only functions keep `auth.uid()`. They never run while viewing because of section 4.

The builder generates the list from the live schema (`pg_policies`, `pg_proc`), not by grepping migrations, and commits it into the migration as a checked inventory.

`portal.my_access()` describes the target while viewing, so pages render as them. A separate `portal.my_view_state()` (reads `auth.uid()` only) returns the **real** caller's `church_role`, `status`, `mfa_required_from` and `viewing_as_id`, `viewing_as_name`, `view_expires_at`. The proxy gates the session itself (signed in, idle, Super Admin's own two-step) on `my_view_state()`, never on `my_access()`.

### 3a. App loaders read as the viewer

One server helper, `getPortalViewer()`, returns `{ uid, viewingAs, realUid }`: `uid` is the target while viewing, the signed-in person otherwise. Every loader that today uses `auth.getUser()` for filtering, flags or ownership (the list under Constraints, plus any others the builder finds by grep) switches to `getPortalViewer().uid`. Admin, Super Admin and aal2 flags shown on screens come from the target's `my_access()` row, so admin tools vanish when viewing a staff member. A lint-style test fails if a file under `src/lib/portal` or `src/app/portal` calls `auth.getUser()` outside an allow-list (proxy, auth actions, `getPortalViewer`).

### 4. Writes are refused while viewing

Defence in depth, three layers:

1. **Database, tables.** A `portal.refuse_while_viewing()` trigger function raises `view_as_read_only` (SQLSTATE `P0001`, a fixed message). It's attached `before insert or update or delete` to every table in `public` and `portal`, except `portal.view_as_sessions` and the admin audit log table. The migration attaches it with a loop over `information_schema.tables`, so no table is missed. A pg test fails if any table lacks it, which catches tables added later.
2. **Database, storage.** Insert, update and delete policies on `storage.objects` for portal buckets get `and not portal.is_viewing()`.
3. **App.** While viewing, `src/proxy.ts` answers any non-GET/HEAD request under `/portal` and `/api/portal` with 403. Two exceptions: the exit action, and the sign-out action, which also ends viewing. Every write button and form is hidden or disabled, under a read-only note.

Service-role and cron writes have no user session, so `is_viewing()` is false for them. The builder audits each service-role path listed under Constraints: cron and token routes aren't reachable from a viewing session; the session-triggered ones (sensitive unlock grant, `notify-admins`, `announce`, `throttle`) each get an explicit `is_viewing` refusal before the admin client is used, with a test.

### 5. No side effects on the person

While viewing, the client skips anything that writes or broadcasts:

- seen and read markers (`src/lib/portal/seen`);
- online presence tracking and pref sync (`src/lib/portal/online`);
- push device checks (`src/lib/portal/push`);
- "About you" prompts.

The database would refuse these anyway. Skipping them avoids error noise.

The proxy doesn't send Dwayne to the *target's* two-step setup or "About you" screens. The Super Admin's own aal2 is still required to start and to keep viewing, judged from `my_view_state()`. **The target's own blocks show in the banner (Dwayne, December 27).** The page still renders as the person, but the banner adds a warning line for anything that would stop them in real life, worked out from the target's `my_access()` row and two-step factor state through `decidePortalAccess` run against the target's facts:

```
 ⚠ Celine can't get in yet: two-step setup not done (required since January 5, 2027).
```

Covered: two-step setup required and missing, "About you" not answered, pending, suspended (start is refused for non-approved targets, so this applies if status changes mid-view). Because `auth.jwt()` helpers (`mfa_satisfied`, `session_aal2`, `can_manage_sensitive` and others) always see Dwayne's aal2, the banner is the only place the target's two-step state shows. Those helpers keep their current meaning, and the doc doesn't pretend the target's session level is simulated.

### 6. Hidden while viewing

These pages show "Hidden while viewing as {first name}. This is their private account information." instead of content:

- account and security pages (two-step factors, recovery);
- calendar feed token and subscription URL;
- push devices;
- notification email preferences.

Sensitive folders appear in lists exactly as the person sees them. Opening a file needs an unlock grant, which is a write, so it's refused. The screen says the folder is sensitive and contents stay closed while viewing. Dwayne's own unlocks don't apply while viewing.

### 7. Screens

- **Start:** a "View as" button on each approved row of Admin → People and on the person page. Super Admin only. Confirming lands on `/portal` as them.
- **Banner:** a fixed bar above the portal shell on every page while viewing.

```
 ● Viewing as Celine R. · Staff · Graphics, Media   Read-only · 24 min left   [ Exit ]
```

  It uses its own colour (KCLC burgundy #692638 bar, white text) so it never reads as part of the normal UI. Exit calls `end_view_as` and returns to that person's admin page.
- **Switching person:** the banner has "Switch person", which ends viewing and returns to Admin → People. While viewing, admin pages are the target's, so there's no in-view picker.
- **Expiry:** at 30 minutes the next request falls back to Dwayne's own view, with a one-time notice "View as ended after 30 minutes."

### 8. Audit and transparency

- `view_as_start` and `view_as_end` appear in Admin → Audit, with who, whom and when.
- Pages viewed aren't logged individually.
- See Open questions for whether staff are told.

## Testing

- **pg tests (`src/test/pg/`):**
  - each helper returns the target's answer while viewing and the admin's otherwise;
  - non-Super-Admin, aal1, suspended-target and self-target starts are refused;
  - expiry, demotion and suspension mid-view each end viewing;
  - another session of the same admin is not viewing;
  - every table refuses insert, update and delete while viewing, enumerated from the catalogue;
  - storage writes are refused;
  - every write RPC (`submit_plan`, `save_plan_draft`, `record_upload`, forum posts and so on) is refused.
- **Fidelity test (DB):** for fixture people across each role, every `select` on every portal table and view run *as that person* returns the same rows as the same `select` run by a Super Admin *viewing as* that person.
- **Fidelity test (screens):** each portal loader, run for a fixture person directly and for a Super Admin viewing as them, returns equal data.
- **Unit tests:** proxy (non-GET refused while viewing, target MFA redirects skipped, exit allowed), banner, hidden pages.
- **Review:** `security-reviewer` on the migration and proxy before merge. Design Office review on the banner and view-as screens (portal UI).

## Rollout

**Timing (Dwayne, December 27):** the portal launch on December 31 goes ahead regardless. View-as ships as one release when it passes its tests, the security review and Design Office, expected early January during the Jamaica trip.

Migration added to the launch-checklist push order, applied to production the same way as earlier portal migrations. Then a production smoke check: Dwayne views as one staff member, one lead and one leadership person; tries a write and sees it refused; exits.

## Left to the builder

- Exact migration split (helpers, policies and triggers can be one file or three).
- Component structure for the banner and hidden-page notice, following existing portal shell patterns.
- Wording of error toasts, within the voice of existing portal copy.

## Decisions and calls

Decided by Dwayne (December 27, 2026):
- Approach A, live read-only view-as.
- The person's own blocks (two-step not set up, "About you" unanswered) show as a warning in the banner.
- Portal launch doesn't wait for view-as.

Builder's calls, for Dwayne to check:
- Super Admin only; 30-minute expiry; one person at a time; switching goes through Exit.
- Hidden while viewing: account, security, calendar feed link, push devices, email preferences.
- Sensitive folder files stay closed while viewing, even for a Super Admin.
- Ordinary files open and download while viewing, exactly as they would for the person, through a read-only GET route (Dwayne, December 27).
- Screens must match, not only the database (section 3a).
- Staff aren't notified per view; starts and ends go in the admin audit log.

Access policy (Dwayne, December 27): the line "Super admins can view the portal as you, read-only, to check access. Every view is recorded." is added to `docs/portal/ACCESS-POLICY.md` under "Checking what you can see", marked awaiting the pastors' approval. View-as doesn't go live in production until the pastors approve it.
