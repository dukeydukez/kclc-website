# Launch sign-off: KCLC website and staff portal (kclcministries.org)

Gate 2 (corex-secure-build). Evidence pasted under each line. Unsigned = not launched.

First checked on the morning of December 16, 2026 against `main` at `2395d5a`. **Re-checked the same afternoon against `main` at `73967b5`** (what's live: phone alerts turned on at 3:39 p.m., staff birthdays, the directory change and five dependency updates) and the hosted Supabase project `kclc-portal` (`wmfgvkwknhxrjuyzohfh`). Every result below is from the re-check unless it says otherwise. **Re-checked again on December 30, 2026 against `main` at `f8fa89f`** (adds sensitive folders, two-step alerts and super admin view-as); that re-check is in E0 and overrides older figures where they differ. Read with `docs/security/SECURITY-PLAN.md`. Every database check below was read-only. No live data was changed, no form that sends email was submitted, and no secret value appears in this file.

Result (December 30): 7 PASS, 3 MANUAL, 1 NOT DONE (pen test, your call). No automated check has regressed since December 16. **Launch date moved on December 30:** the staff launch is now after the Consecration Fast (January 4 to 10, 2027); exact date to be set. An internal review of the signed-in database functions ran the same night (E10): 0 critical, high or medium findings, 4 low.

- [x] `launch-check.sh` re-run on December 30, 2026 at `f8fa89f`: 0 FAIL. **PASS**, 2 accepted WARNs (E0, E1).
- [x] Supabase Security Advisor: 0 errors. **PASS** (December 30: 86 warnings and 10 notes, explained in E0 and E2).
- [ ] RLS: anon key and a second user cannot read or write another user's rows. **PASS for the anon key. MANUAL for the second user** (steps in E3).
- [x] Admin and export URLs logged out return 401 or redirect. **PASS** (31 URLs, plus the phone-alert and new portal routes, E4; sensitive-access, security-alert and view-as routes added December 30, E0).
- [x] Junk input handled; duplicate signup doesn't reveal existing accounts. **PASS** (E5).
- [ ] Each role tested against the role table. **MANUAL**, Dwayne or a super admin (steps in E6).
- [x] Retention job exists and is scheduled. **PASS** (E0 and E7; seven jobs as of December 30, every one has run, 0 failures in 14 days).
- [ ] Keyboard and screen-reader pass (WCAG 2.2 AA); exports escape formula cells. **Automated check PASS (0 axe violations on 5 pages). Keyboard and screen reader: MANUAL.** Formula cells: not applicable, there is no export (E8).
- [x] Privacy page live; privacy contact named. **PASS** (E9; the pastors haven't reviewed the wording yet).
- [ ] Pen test (if Gate 1 said yes): done, 0 open issues. **NOT DONE.** Gate 1 says yes. Whether launch goes ahead before it is your decision (E10).
- [x] INCIDENTS.md created. **PASS** (`docs/security/INCIDENTS.md`, no incidents as of December 16, 2026).

## Evidence

### E0. Re-check, December 30, 2026

Against `main` at `f8fa89f` (CI on that commit: success) and the hosted project `kclc-portal`. Every database query ran with `npx supabase db query --read-only`; nothing was changed and no form was submitted.

**What's new since December 16:** sensitive folders (Altar Call and Intercession locked December 19), two-step change alerts, and super admin view-as (December 28). Production migrations run to `20261227000400`, which matches the repo.

**launch-check.sh: 0 FAIL, 2 WARN.**

- `'unsafe-inline'` on the public site: same accepted WARN as E1.
- New: "service-role used in files without server-only" for `confirm/route.ts`, `directory/actions.ts`, `files/unlock.ts` and two test files. **This is a false positive.** The script searches for the text `serviceRole`, and these files call the view-as guard `serviceRoleRefusal()`. The admin client itself, `src/lib/portal/supabase/admin.ts`, starts with `import "server-only"`. Every non-test file on the list is a route handler or a `"use server"` action, so none of them can reach the browser.

**Security Advisor: 0 errors.**

| Level | Finding | Count | Since December 16 |
|---|---|---|---|
| WARN | `authenticated_security_definer_function_executable` | 85 | Up from 62. The added functions belong to sensitive folders, two-step alerts and view-as, and each one checks its caller. |
| WARN | `anon_security_definer_function_executable` | 1 | Still `public.rls_auto_enable()` (held-back item 9). |
| WARN | `auth_leaked_password_protection` | 0 | Gone: protection has been on since December 16. |
| INFO | `rls_enabled_no_policy` | 10 | Up from 6. The new ones are `portal.mfa_factor_ledger`, `portal.security_alert_outbox`, `portal.view_as_sessions` and `public.sensitive_unlocks`, which are server-only by design (SECURITY-PLAN section 3). |

**Database side (read-only SQL):**

- Tables in `public` or `portal` without RLS: 0 rows.
- Table grants to `anon`: 0 rows. Policies for `anon` or `public`: 0 rows. `anon` has no USAGE on `portal`.
- Storage buckets `portal-files` and `portal-avatars`: both `public = false`.
- Sensitive folders: 2 of 12 folders are marked sensitive.

**Logged out (live, December 30):**

| URL | Status |
|---|---|
| `/portal`, `/portal/admin`, `/portal/admin/people`, `/portal/files`, `/portal/admin/sensitive-access` | 307 to sign-in |
| `GET` and `POST` `/api/portal/view-as`, `/view-as/start`, `/view-as/end` | 401 |
| `/api/portal/security-alerts/drain`, `push/drain`, `storage-sweep`, `digest`, `/api/portal/anything` | 401 |
| `/privacy`, `/portal/sign-in` | 200 |

HSTS is still live (`max-age=63072000`).

**Scheduled jobs (`cron.job`): seven, all active.** Each one's last run succeeded, and no run failed in the last 14 days.

```
jobname                       schedule     last run (UTC)          status
portal-mfa-reconcile          40 8 * * *   2026-12-30 08:40        succeeded
portal-prune-logs             15 8 * * *   2026-12-30 08:15        succeeded
portal-prune-security-alerts  45 8 * * *   2026-12-30 08:45        succeeded
portal-prune-sensitive        35 8 * * *   2026-12-30 08:35        succeeded
portal-prune-stale-records    45 8 * * *   2026-12-30 08:45        succeeded
portal-push-birthdays         0 * * * *    2026-12-31 03:00        succeeded
portal-push-prune             30 8 * * *   2026-12-30 08:30        succeeded
```

`retention.prune` appears 14 times in `audit_log`, last on December 30 at 08:45 UTC. That closes the first-run paste requested in E7.

**Two-step for the sensitive folders:** of the 7 members of the ministries that own the locked folders, 1 has a verified authenticator. The other 6 can't open Altar Call or Intercession until they set one up (Account > Set up). This doesn't block launch: the folders fail closed. It does block the Presbytery from using them.

**Documentation drift: fixed December 30.** `docs/portal/ACCESS-POLICY.md` still said the altar call and intercession exception was "awaiting the pastors' approval". The pastors approved it on December 19 with the locked-folders wording (confirmed by Dwayne on December 30), so the line was removed and SECURITY-PLAN section 3 now records the approval.

### E1. launch-check.sh

`bash ~/.claude/skills/corex-secure-build/scripts/launch-check.sh . https://kclcministries.org`

```
PASS  lockfile committed (package-lock.json)
PASS  npm audit: 0 high/critical in production deps
PASS  automated dependency updates configured
PASS  no .env file tracked by git
PASS  no secret-looking NEXT_PUBLIC_ names
PASS  no hardcoded key patterns in source
PASS  gitleaks: no secrets in git history
PASS  service-role files import server-only (or none)
PASS  privacy page route exists
PASS  CI runs tests or lint
PASS  header strict-transport-security
PASS  header content-security-policy
PASS  header referrer-policy
PASS  header permissions-policy
PASS  header x-content-type-options
PASS  clickjacking protection
WARN  CSP script-src allows 'unsafe-inline'
----
FAIL 0  WARN 1
```

**Accepted WARN: `'unsafe-inline'` in the public site's script-src.** The script checks the home page, which is the public site. Its pages are built ahead of time (static), so they can't carry a per-request nonce, and SECURITY-PLAN section 1 (Headers) keeps `'unsafe-inline'` there for that reason. The public site holds no signed-in session and no personal data in the page. The portal, where the sessions and data are, uses a nonce and no `'unsafe-inline'`:

```
public  /           script-src 'self' 'unsafe-inline' https://js.churchcenter.com https://challenges.cloudflare.com
portal  /portal/sign-in  script-src 'self' 'nonce-<per-request>' 'strict-dynamic' https://challenges.cloudflare.com
                         frame-ancestors 'none'; connect-src 'self' https://wmfgvkwknhxrjuyzohfh.supabase.co wss://...
```

HSTS is live: `strict-transport-security: max-age=63072000` (2 years). That closes the SECURITY-PLAN note asking you to confirm it.

Headers on live, CI, Dependabot, secrets scan and npm audit are all in the list above. Supporting detail:

- CI (`.github/workflows/ci.yml`): `npm ci`, `tsc --noEmit`, `npm test`, `npm audit --omit=dev --audit-level=high`, gitleaks; every action pinned to a commit SHA (now checkout v7.0.1, setup-node v7.2.0, gitleaks-action v3.0.0). Last run on `main`: `73967b5` (`feat(portal): turn on phone alerts`), success, December 16, 2026 20:39 UTC.
- Dependabot (`.github/dependabot.yml`): npm weekly, GitHub Actions monthly. It's working: eight pull requests opened December 16. Five were tested and merged the same day (#1, #2, #3 Actions; #4 minor and patch group; #7 `@types/node` 26). Three major versions are held until after launch (#5 framer-motion 15, #6 motion 15, #8 eslint 10).
- Unit tests on `73967b5` (clean `npm ci`): `Test Files 312 passed (312)`, `Tests 4045 passed (4045)`; `tsc --noEmit` exit 0.

### E2. Supabase Security Advisor

`npx supabase db advisors --remote --type security --level info` (read-only, linked project kclc-portal, production)

| Level | Finding | Count | What it means |
|---|---|---|---|
| ERROR | none | 0 | |
| WARN | `authenticated_security_definer_function_executable` | 62 | Up from 53 this morning; the phone-alerts release added the five alert functions (`save_push_subscription`, `set_push_pref`, `forget_push_endpoint`, `touch_push_subscription`, `queue_test_push`), each of which checks the caller. Signed-in users can call the portal's helper functions (`can_see_folder`, `is_admin`, `submit_plan` and so on). By design: SECURITY-PLAN section 4 says helper functions are `security definer` with an empty `search_path`, and each one re-checks who's calling. The second-user test (E3) and the pen test (E10) are what prove that holds. |
| WARN | `anon_security_definer_function_executable` | 1 | `public.rls_auto_enable()`. It isn't in our migrations; it's Supabase's own "enable RLS on new tables" helper. It returns `event_trigger`, and Postgres refuses to run an event-trigger function when it's called directly, so the anon key can't use it. All it ever does is turn RLS on. Low risk; listed under Held back as a clean-up. |
| WARN | `auth_leaked_password_protection` | 1 | Supabase can block passwords found in known breaches (HaveIBeenPwned). It's off. It's a Pro plan feature, so turn it on with the Pro upgrade. |
| INFO | `rls_enabled_no_policy` | 6 | The six `portal.*_log` and `digest_runs` tables have RLS on and no policies, so only the server can touch them. Intended (SECURITY-PLAN section 3). |

You don't need to screenshot the dashboard for this line, since the CLI reads the same advisor. If you want the picture for the file: Dashboard > Advisors > Security Advisor, filter Errors, expect "No issues".

### E3. RLS from the outside

**Database side (read-only SQL).** Every table in `public` and `portal` has RLS on. There are no views.

```
tbl                       rls   policies
portal.announcement_log   True  0
portal.auth_attempt_log   True  0
portal.contact_log        True  0
portal.digest_runs        True  0
portal.forum_log          True  0
portal.upload_log         True  0
public.audit_log          True  2
public.calendar_feeds     True  2
public.events             True  5
public.files              True  4
public.folders            True  3
public.forum_attachments  True  3
public.forum_reactions    True  4
public.forum_replies      True  4
public.forum_threads      True  4
public.key_dates          True  3
public.locations          True  3
public.ministries         True  4
public.ministry_members   True  3
public.ministry_plans     True  2
public.plan_comments      True  3
public.plan_dates         True  2
public.plan_snapshots     True  2
public.posts              True  5
public.profiles           True  4
public.push_outbox        True  1
public.push_prefs         True  4
public.push_subscriptions True  3
public.section_visits     True  4
public.word_drafts        True  2
```

- Table grants to `anon` in `public` or `portal`: **0 rows**.
- Policies that apply to `anon` or `public`: **0 rows**.
- `anon` has no USAGE on the `portal` schema.
- Functions `anon` can execute: only `public.rls_auto_enable` (event trigger, see E2).
- The RESTRICTIVE two-step policy is on 24 tables (25 policies), up from 21 (22) with the three alert tables.
- Storage buckets `portal-avatars` and `portal-files`: both `public = false`.

**Outside test with the anon key.** The key was taken from the live site's browser JavaScript (where it's public by design) and not pasted here. It's valid: `GET /auth/v1/settings` returned 200. Then against `https://wmfgvkwknhxrjuyzohfh.supabase.co/rest/v1/`:

```
GET  public.profiles           permission denied for table profiles [401]
GET  public.audit_log          permission denied for table audit_log [401]
GET  public.forum_threads      permission denied for table forum_threads [401]
GET  public.forum_replies      permission denied for table forum_replies [401]
GET  public.forum_attachments  permission denied for table forum_attachments [401]
GET  public.ministry_plans     permission denied for table ministry_plans [401]
GET  public.plan_comments      permission denied for table plan_comments [401]
GET  public.plan_snapshots     permission denied for table plan_snapshots [401]
GET  public.calendar_feeds     permission denied for table calendar_feeds [401]
GET  public.events             permission denied for table events [401]
GET  public.files              permission denied for table files [401]
GET  public.posts              permission denied for table posts [401]
GET  public.word_drafts        permission denied for table word_drafts [401]
GET  public.ministry_members   permission denied for table ministry_members [401]
GET  portal.auth_attempt_log   permission denied for schema portal [401]
GET  portal.contact_log        permission denied for schema portal [401]
GET  portal.upload_log         permission denied for schema portal [401]
PATCH public.profiles (id matches no row)   permission denied for table profiles [401]
DELETE public.audit_log (id matches no row) permission denied for table audit_log [401]
POST public.forum_threads (empty array)     permission denied for table forum_threads [401]
RPC  portal.directory_contacts              permission denied for schema portal [401]
STORAGE list portal-files                   [] [200]   (empty: no object visible to anon)
```

Re-check after phone alerts (same key, read from the live site's script and not pasted here; `GET /auth/v1/settings` 200):

```
GET  public.push_outbox                        permission denied for table push_outbox [401]
GET  public.push_subscriptions                 permission denied for table push_subscriptions [401]
GET  public.push_prefs                         permission denied for table push_prefs [401]
GET  public.profiles                           permission denied for table profiles [401]
POST public.push_subscriptions (empty array)   permission denied for table push_subscriptions [401]
DELETE public.push_outbox (id matches no row)  permission denied for table push_outbox [401]
RPC  portal.queue_test_push, my_badge_count    permission denied for schema portal [401]
```

The other four alert functions answered 404 to an empty call (no matching parameters), which proves nothing either way. The database side does: `anon` has no USAGE on `portal` and can execute no function there.

The write attempts were built so they couldn't change anything even if allowed (a filter that matches no row, an empty insert). All were refused before that mattered.

**Second user: MANUAL** (needs a real staff login; Dwayne or a super admin, about 15 minutes):

1. Have two approved test accounts: A (`staff`, member of ministry X only) and B (`staff`, member of ministry Y only). Neither should be an admin.
2. Sign in as A at https://kclcministries.org/portal/sign-in. Open the browser's developer tools, Application > Cookies, and find the `sb-wmfgvkwknhxrjuyzohfh-auth-token` cookie (it may be split into `.0` and `.1` parts). Its value starts with `base64-`; decode the rest and copy the `access_token` field. Don't paste the token anywhere but your terminal; it expires within the hour.
3. In a terminal, with `KEY` set to the publishable key and `TOKEN` to A's access token:
   - `curl -s -H "apikey: $KEY" -H "Authorization: Bearer $TOKEN" "https://wmfgvkwknhxrjuyzohfh.supabase.co/rest/v1/ministry_plans?select=ministry_id"` must list only ministry X's plan.
   - Same for `posts?select=id,ministry_id`, `files?select=id,folder_id` and `plan_comments?select=id`: nothing from ministry Y, nothing from leadership-only folders.
   - `audit_log?select=id` must return `[]`.
   - `profiles?select=id,email,phone` must not show B's email or phone unless B opted into the directory.
   - `curl -s -X PATCH -H "apikey: $KEY" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"church_role":"super_admin"}' ".../rest/v1/profiles?id=eq.<A's own id>"` must fail or change nothing (check A's role afterwards in Admin > People).
   - Try to edit one of B's posts: `PATCH .../rest/v1/posts?id=eq.<B's post id>` with `{"title":"x"}` must return `[]` or an error, and B's post must be unchanged.
4. Sign out. Paste the outputs under this line:

```
(second-user results go here)
```

### E4. Logged-out access to admin, portal and API routes

Every page under `src/app/portal/admin`, every route under `src/app/api/portal`, the other portal pages, and the dev-only preview pages. No CSV or other export route exists in the code (`grep -ril csv src` finds none outside tests), so there's no export URL to test.

| URL (logged out) | Status |
|---|---|
| `/portal` | 307 to `/portal/sign-in?next=%2Fportal` |
| `/portal/admin` | 307 to sign-in |
| `/portal/admin/people` | 307 to sign-in |
| `/portal/admin/people/<uuid>` | 307 to sign-in |
| `/portal/admin/people/<uuid>/offboard` | 307 to sign-in |
| `/portal/admin/audit` | 307 to sign-in |
| `/portal/admin/digest` | 307 to sign-in |
| `/portal/admin/folders` | 307 to sign-in |
| `/portal/admin/key-dates` | 307 to sign-in |
| `/portal/admin/ministries` | 307 to sign-in |
| `/portal/account`, `/directory`, `/files`, `/forum`, `/plans`, `/calendar`, `/updates`, `/search`, `/changes` | 307 to sign-in (each) |
| `/portal/calendar/<uuid>/ics` | 307 to sign-in |
| `/portal/preview`, `/portal/preview/admin/people` | 307 to sign-in (and `notFound()` in production) |
| `GET /api/portal/digest` | 401 |
| `GET /api/portal/digest` with a wrong bearer | 401 |
| `GET /api/portal/storage-sweep` | 401 |
| `GET /api/portal/word-drafts/remind` | 401 |
| `POST /api/portal/word-drafts` with no secret | 401 |
| `GET /api/portal/calendar/<bad token>` (short and full-length) | 404 (the token is the credential; a wrong one reveals nothing) |
| `GET /api/portal/anything` | 401 |
| `/portal/about-you`, `/portal/changes` (new since the morning check) | 307 to sign-in |
| `GET /api/portal/push/drain` (phone alerts sender) | 401 |
| `GET /api/portal/push/drain` with a wrong bearer | 401 |
| `POST /api/portal/push/drain` | 405 |
| `/portal-sw.js` (the alerts service worker) | 200, public by design: it holds no data and its own CSP is `default-src 'self'` |

Note: `CRON_SECRET` is set in Vercel Production (since December 14, 2026), so these 401s show the routes refuse callers without it. Vercel's scheduled calls do succeed: see held-back item 7.

### E5. Junk input and duplicates

Live requests, each one rejected by validation before the rate-limit counter and before any email or beehiiv call (`src/app/api/contact/route.ts` lines 140 to 165, `src/app/api/subscribe/route.ts`):

```
contact: name "<script>alert(1)</script>", bad email, 10,000-char message
  -> {"error":"Please enter a valid email address."} [400]
contact: malformed JSON              -> {"error":"Invalid request."} [400]
subscribe: email "not-an-email"      -> {"error":"Valid email required"} [400]
subscribe: malformed JSON            -> {"error":"Valid email required"} [400]
```

Nothing was sent or counted: `portal.auth_attempt_log` for the last hour had only `signin` (2) and `signin_ip` (2) rows, no `contact` or `subscribe` rows.

Covered by unit tests instead of live (so nobody gets an email): oversize fields on their own (name over 120, message or details over 5,000), the attachment checks, sign-up junk ("returns field errors without calling Supabase") and the announcements route (`src/app/api/announcements/route.test.ts`). `npx vitest run` on the auth, contact, subscribe and contact-schema test files: `Test Files 4 passed (4)`, `Tests 109 passed (109)`.

**Duplicate sign-up** (from code and tests, not live): `signUp` in `src/lib/portal/auth/actions.ts` treats `user_already_exists` and `email_exists` as success and returns the same "Check your email" message. The test "gives a duplicate sign-up the same neutral message" (`src/lib/portal/auth/actions.test.ts`) checks all three cases (new address; existing address with confirmations on, where Supabase returns a fake user; existing address with confirmations off) and expects the identical response. It passes. The newsletter form answers "Subscribed" whether or not the address is already on the list, and `reactivate_existing: false` means someone who unsubscribed is never re-added.

### E6. Roles

The role table is SECURITY-PLAN section 2. The database enforces it (RLS, `can_administer()`, `can_manage_people()`, the RESTRICTIVE two-step policy, and the `member` role refused by a check constraint). The sign-in-as-each-role check needs real accounts.

**MANUAL** (Dwayne or a super admin, about 30 minutes). Use test accounts, not real staff. For each role, sign in, then try each item and tick it:

| Role | Must see / do | Must NOT see / do |
|---|---|---|
| Pending | Lands on `/portal/pending` | Any other portal page |
| Suspended or declined | Signed out on sign-in | Anything |
| Staff | Directory (opted-in fields only), own ministries' folders, posts, plans, forum, calendar | Admin menu, other ministries' plans, Board & Finance folder, `/portal/admin/*` (redirect or "not allowed") |
| Ministry lead | As staff, plus pin posts and delete files in their ministry, upload to church-wide folders | Other ministries' admin actions |
| Leadership (two-step on) | Board & Finance folder, every ministry's plan, church-wide announcement, confirm events | People management, audit log |
| Admin (two-step on) | Folders, ministries, key dates, any file, Word This Week drafts | Pending profiles, unshared contact details, audit log, role changes |
| Super admin (two-step on) | Everything, including People, Audit, role changes | Removing the last super admin (must be refused; enforced in the database by the `guard_last_admin` trigger as well as the app, so don't test it live while there's only one super admin) |

Also: for leadership, admin and super admin, sign in without completing two-step and confirm the portal sends you to set it up or verify it and shows no data until you do.

Result: ________ (initials, date)

### E7. Retention

`select jobname, schedule, command, active from cron.job` (read-only):

```
jobname                     schedule     command                                active
portal-prune-logs           15 8 * * *   select portal.prune_logs()             True
portal-prune-stale-records  45 8 * * *   select portal.prune_stale_records()    True
portal-push-birthdays       0 * * * *    select portal.queue_birthday_pushes()  True
portal-push-prune           30 8 * * *   select portal.prune_push()             True
```

The two `portal-push-*` jobs came with phone alerts. `portal-push-birthdays` has run twice (20:00 and 21:00 UTC), 0 failures. `portal-push-prune` clears sent and dead alert rows and first runs December 17 at 08:30 UTC.

`select jobname, status, start_time, return_message from cron.job_run_details order by start_time desc limit 5`:

```
jobname            status     start_time                     return_message
portal-prune-logs  succeeded  2026-12-16 08:15:00.187569+00  1 row
portal-prune-logs  succeeded  2026-12-15 08:15:00.166527+00  1 row
portal-prune-logs  succeeded  2026-12-14 08:15:00.163477+00  1 row
```

`portal-prune-logs` has already run three days in a row. `portal-prune-stale-records` (the 24-month rule) has no run yet; its first run is December 17, 2026 at 08:45 UTC (3:45 a.m. Toronto). After that, run the second query again and paste the row here:

```
(first portal-prune-stale-records run goes here; also check the retention.prune row in audit_log
 and that auth_users_without_profile is 0)
```

Not covered by any job, by policy (SECURITY-PLAN section 3): posts and folder files, the live `ministry_plans` row, pending applicants, pinned forum threads. Storage orphans are removed by the hourly sweep, which is confirmed running (held-back item 7).

### E8. Accessibility

**Automated: PASS.** axe-core 4.11.1 (already in `node_modules`, run through the repo's Playwright against the live site, rules tagged WCAG 2.0, 2.1 and 2.2 A and AA):

```
https://kclcministries.org/privacy        [HTTP 200] 0 violation types, 28 rules passed
https://kclcministries.org/connect        [HTTP 200] 0 violation types, 29 rules passed  (contact form with the newsletter opt-in)
https://kclcministries.org/portal/sign-in [HTTP 200] 0 violation types, 26 rules passed
https://kclcministries.org/portal/sign-up [HTTP 200] 0 violation types, 27 rules passed
https://kclcministries.org/portal/forgot  [HTTP 200] 0 violation types, 26 rules passed
```

axe catches roughly a third of real problems, so this doesn't replace a person.

**Keyboard and screen reader: MANUAL** (Dwayne or anyone on the team, about 20 minutes, Mac with VoiceOver: Cmd+F5 turns it on and off):

1. On `/privacy`, `/connect` (both forms, including the "Send me the KCLC newsletter" box and the file attachment) and `/portal/sign-in`, `/portal/sign-up`, `/portal/forgot`: unplug the mouse and use only Tab, Shift+Tab, Space and Enter.
2. Every field, box and button can be reached in a sensible order, and you can always see where the focus is.
3. The newsletter box can be ticked with Space, and VoiceOver reads its full label, including the unsubscribe line.
4. Submit a form empty: VoiceOver announces the error, and focus goes to it or near it.
5. Turnstile on sign-up can be completed by keyboard.

Result: ________ (initials, date)

**Exports escape formula cells:** not applicable. The code has no CSV or spreadsheet export. If one is added later, this check comes back.

### E9. Privacy page and contact

`https://kclcministries.org/privacy` returns 200 and names `admin@kclcministries.org` as the privacy contact (a role address, no personal name, your decision per SECURITY-PLAN section 3). It's linked from the opt-in text on `/connect`. Open item: the pastors haven't reviewed the wording yet.

### E10. Pen test

**NOT DONE.** SECURITY-PLAN section 5 says a paid pen test is needed, because the portal meets three of the five triggers: several admin roles (super admin, admin, leadership, ministry leads), finances (budget lines in the 2027 ministry plans and the Board & Finance folder) and pastoral content (the Prayer forum category; counselling and grief requests through the contact form). Nothing above replaces it. The automated and outside tests show the doors are shut to strangers; a pen tester checks whether a signed-in staff member can reach what they shouldn't, which is where the 62 signed-in-callable functions in E2 matter most.

**Internal review of the signed-in functions, December 30, 2026 (not a pen test).** An independent reviewer (a separate Claude agent, read-only) went through all 84 `security definer` functions that signed-in users can call, reading each definition from the live project, plus the related triggers, the row rules on files, folders, profiles, ministry members and phone-alert tables, and the storage policies on both buckets. Nothing was written.

- Every function checks who's calling; pending, suspended and declined accounts fail `is_approved`.
- All 84 pin `search_path` to `''`; none builds SQL from text (no `EXECUTE format`); `anon` can run none of them.
- Sensitive folders: no way round the fresh two-step code. Only the service role can create an unlock, the app does so only after the code is verified, file rows and downloads need a live unlock, and search and badge counts don't reveal locked files.
- View-as: stays read-only; the `refuse_while_viewing` trigger is on every table in `public` and `portal` (checked live).
- Role and status: no function changes `church_role`; only `offboard_person` changes status, and it needs a super admin at two-step. Correction to earlier notes: the last-super-admin rule is also enforced in the database (`guard_last_admin`, `supabase/migrations/20261215001500_portal_super_admin.sql`, enabled in production, checked December 30), not only in the app.
- Phone alerts: no one can touch another person's devices; test alerts are capped at 3 an hour.

Findings (all LOW; fixes approved by Dwayne December 30, **live December 31, 2026**, see held-back item 12):

| # | Finding | Who | Fix |
|---|---|---|---|
| L1 | `file_row_exists`, `upload_too_old`, `folder_is_sensitive` and `ministry_has_sensitive_folder` answer "does this exist?" without checking the caller can see it (`upload_too_old` needs no approval at all). Yes/no only, and the caller must guess a hidden folder's id and file name. | Any signed-in account | Answer only callers who could see the item anyway |
| L2 | `set_plan_approver`: an admin can make themselves a plan approver, then finalize other ministries' plans (audited). | Admin at two-step | Refuse self-assignment unless super admin |
| L3 | `log_admin_event`: an admin can write audit entries for events that didn't happen (under their own name). | Admin at two-step | Write the entry with the action; remove direct access |
| L4 | `set_plan_dates`: any leadership-role person can change church-wide plan deadlines (audited). Dwayne decided deadlines are admin only. | Leadership at two-step | Admin at two-step only |

This narrows the gap a pen test covers but doesn't replace it.

Decision pending: budget. Whether the launch goes ahead before the pen test is your call, and your signature below records it. Tick one:

- [ ] Launch after the Consecration Fast on ________ (date) and book the pen test for ________ (date), accepting the risk until then.
- [ ] Hold the launch until the pen test is done with 0 open issues.

## Held back from this launch (and why)

Open items. None are FAILs in the checks above, but each one should be closed or consciously accepted before launch (moved December 30 from December 31 to after the Consecration Fast, January 4 to 10, 2027; date to be set):

1. **Pen test.** Not booked; budget decision pending (E10). Internal review of the signed-in functions done December 30 (E10): 4 LOW findings, see item 12.
2. **Supabase Pro upgrade: done December 16, 2026.** The Kingsway Community Life Centre organization is on Pro ($25 a month plus 13% tax; first invoice $28.25, paid; renews January 16). Spend cap is on, so usage above the plan's quota is never billed. The Pro compute credit covers `kclc-portal`; the empty test project `kclc-portal-staging` was moved to a separate free organization, "KCLC Testing", so it costs nothing. Daily backups (7 days) come with Pro. Leaked-password protection (E2) switched on December 16, 2026 (Auth, Sign In / Providers, Email; checked after a reload). Supabase-side inactivity timeout and time-box both set to 720 hours (30 days) the same day (Auth, Sessions; checked after a reload), not the 12 hours in `docs/portal/LAUNCH-CHECKLIST.md`: 12 hours would sign out staff who ticked "Keep me signed in", which the app allows for 30 days idle. The app still signs shared-device sessions out after 12 hours idle; a stolen session token now dies within 30 days at most. `kclc-portal` moved from Nano to Micro compute the same evening (about 7:18 p.m.; price unchanged at $9.68 a month before tax, covered by the Pro compute credit). After the restart the dashboard shows Micro, RAM at 49% of 1 GB (Nano was at 60 to 65% of 0.5 GB) and 9 live database connections; `/portal/sign-in` returned 200 throughout.
3. **Access policy: closed.** The pastors approved it on December 16, 2026, including its phone-alerts lines (`docs/portal/ACCESS-POLICY.md`, on `main`). It's the only control keeping children's details and pastoral notes out of free text and uploads, so share it with staff at launch.
4. **Pastors' review of the `/privacy` wording.**
5. **beehiiv confirmation email branding.** New subscribers get beehiiv's double opt-in email; check it carries KCLC's name and branding, not a generic beehiiv template.
6. **First runs of `portal-prune-stale-records` and `portal-push-prune`: closed December 30, 2026.** Both have run daily since December 17; `retention.prune` is in the audit log 14 times, last on December 30 at 08:45 UTC (E0).
7. **Scheduled storage sweep: confirmed December 16, 2026.** Vercel production request logs (`vercel logs --environment production --since 7d`, filtered to `/api/portal/storage-sweep`): **47 of 47 scheduled runs returned 200**, every hour at :17 from December 14 at 7:17 p.m. to December 16 at 5:17 p.m. Toronto, with no missing hour. The only 401s (3) were off-schedule logged-out probes from the security checks (6:09 and 7:11 a.m. and 4:59 p.m. on December 16), not scheduled calls, so the secret is valid. The route logs nothing on success, so these logs show each run finished, not how many orphans it removed.
8. **Manual checks in E3 (second user), E6 (roles) and E8 (keyboard and screen reader).**
9. **Clean-up: done December 30, 2026.** EXECUTE on `public.rls_auto_enable()` revoked from `public`, `anon` and `authenticated` (`supabase/migrations/20261230000100_revoke_rls_auto_enable.sql`, approved by Dwayne). Its event trigger still fires, because Postgres doesn't check EXECUTE when it fires an event trigger. Verified after the push: the function's ACL is `{postgres=X/postgres}`, so `anon` and `authenticated` can no longer execute it; event trigger `ensure_rls` is still enabled; the advisor now shows 0 `anon_*` warnings and 84 `authenticated_*` (down from 85); `/` and `/portal/sign-in` return 200.
10. **Phone alerts real-device checks** (live since December 16, 3:39 p.m.): iPhone on iOS 18 and iOS 26 as a Home Screen app, an Android phone, the desktop Chrome app; the badge number, Sign out removing the device, handover to a second account, and an alert raised after 21:00 arriving after 07:00 with no nudge (`docs/portal/LAUNCH-CHECKLIST.md`). Don't rotate the VAPID keys casually: every saved device is bound to the public key.
11. Carried from SECURITY-PLAN: 28 pre-existing lint errors (lint doesn't block CI), and the Android real-device check (`docs/portal/LAUNCH-CHECKLIST.md`, section 7).
12. **Internal review findings L1 to L4: fixed, live December 31, 2026.** Independent review approved the fix after three rounds; 4,827 tests pass. Migration `20261231000100_portal_definer_hardening.sql` applied to production at about 12:15 p.m. Toronto (approved by Dwayne), code pushed as `79d369c` and deployed 12:21 p.m.; CI success. Verified read-only after the push: `log_admin_event` and the new `trusted_caller` execute only for `postgres`; trigger `audit_ministry_change` is enabled; `set_plan_dates` now requires an admin with two-step; `/`, `/connect` and `/portal/sign-in` return 200 and logged-out portal routes redirect to sign-in; no production errors in the first 10 minutes. Dwayne's spot check passed the same afternoon (folder and file, Altar Call unlock with his code, "Can approve plans" off and on, Key Dates). Rollback SQL kept outside the repo (`portal-security-checks/rollback-20261231000100.sql`), tested against a copy, not used.

Signed: ____________ Dwayne Holness, date ________
