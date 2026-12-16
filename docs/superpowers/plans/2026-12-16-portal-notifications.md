# Portal Alerts and App-Icon Badge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Approved staff can turn on phone and desktop alerts with one tap. They get six kinds of alert, each with its own switch, with generic lock-screen wording, held during quiet hours. The installed app's icon carries the portal's "What's new" count. Tapping Sign out, being offboarded, or another person taking over the device stops that device's alerts; an idle sign-out doesn't.

**Architecture:**
- **Data:**
  - `push_subscriptions` (one row per device) and `push_prefs` (one row per person), own-row RLS behind the MFA gate, as `section_visits` does.
  - `push_outbox` (service role only) is filled by after-row triggers on `posts`, `forum_replies`, `events`, `plan_comments`, `ministry_plans` and `profiles`, plus an hourly birthday job.
  - `portal.badge_counts()` is the one SQL source for the badge, matching `loadUnread`'s filters.
- **Sending:** a Node drain (`drainPushOutbox`) claims rows with `for update skip locked`, applies quiet hours, sends with `web-push` 4.0.0, and records results. Server actions nudge it with `after()`. A Vercel Cron job calls `GET /api/portal/push/drain` every minute behind `isCronAuthorized` (`CRON_SECRET`); the route runs a cheap `push_due()` check first. pg_cron only queues birthdays and prunes.
- **Device:** `public/portal-sw.js` (push, notificationclick, badge; no fetch handler), registered with scope `/portal`. The opt-in UI asks for permission only from a tap; Safari-tab iPhones get the Add to Home Screen guide.

**Tech Stack:** Next.js 16.4.6 (App Router, `src/proxy.ts`, server actions, `after()`), Supabase Postgres with RLS and pg_cron, Vercel Cron (the project is on Pro), `web-push` 4.0.0, TypeScript strict, Zod 4, Vitest with PGlite (`src/test/pg`), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-portal-notifications-design.md`
**Research:** `10_Active_Clients/kclc/research/2026-12-16-portal-push-notifications.md`

**Branch:** `feat/portal-notifications` (worktree `kclc-website-notifications`), cut from `origin/main` at `11b31b7`.

**Revised after the critic review (REVISE, round 1):** no pg_net, Vault or `PUSH_DRAIN_SECRET`; no `ForgetDeviceOnSignIn`; `set_push_pref` RPC; per-item notification tags; event dedupe by decision time; quiet hours inside the claim; a catalog grant test; a Rollback section.

**Dwayne's answers (December 16, 2026), now decisions:** idle sign-out keeps alerts (staff don't share devices as a rule; the residual-risk row stays); Sunday quiet 9 a.m. to 1 p.m. Toronto, badge counts everything new, announcement emails unchanged; `VAPID_SUBJECT` is `mailto:admin@kclcministries.org`. Coordinator ruling: handover never auto-subscribes. The previous owner's row is deleted, the device unsubscribes locally, and the new person taps "Turn on alerts".

## Global Constraints
- **Approved staff only.**
  - Every new `authenticated` RPC checks `portal.is_approved()` and `portal.mfa_satisfied()` and raises 42501 otherwise.
  - Recipients are filtered to `status = 'approved'` when queued and again when claimed.
  - No accounts, alerts or switches for volunteers. Nothing new for pending, declined or suspended people.
- **Lock screens never show content.**
  - Wording comes only from the fixed table in `src/lib/portal/push/payload.ts` (spec, "Wording and deep links").
  - The outbox stores no text. `buildPayload` accepts ids, enums and numbers only.
  - Never put a title, name, body, reason or comment text in a payload, a log line or `push_outbox`.
- **Every push shows a notification.** The worker calls `showNotification` on every `push` event, malformed or empty included.
- **Permission only from a tap.** No `Notification.requestPermission()` or `pushManager.subscribe()` outside a click handler.
- **The worker:** `/portal-sw.js`, scope `/portal` (no trailing slash), `updateViaCache: "none"`, no `fetch` listener, no Cache API.
- **Quiet hours** live only in `src/lib/portal/push/quiet-hours.ts`: `NIGHT_QUIET = { startHour: 21, endHour: 7 }` and the single Sunday constant `SUNDAY_SERVICE_QUIET = { weekday: 0, startHour: 9, endHour: 13 }`, America/Toronto. Only `test` alerts skip them.
- **Badge:** `Math.min(count, 99)`; `clearAppBadge()` at 0; never throws; set on open, on return to the foreground, after `markSeen`, and from every push.
- **Announcement emails are unchanged.** No edits under `src/lib/portal/email/`, `src/lib/portal/digest/` or the announcement email paths.
- **Runtime:** `web-push` only in `server-only` modules on the Node runtime. Pin `"web-push": "4.0.0"` exactly.
- **Secrets:** env names only in docs and code. Never read `.env` values. `NEXT_PUBLIC_VAPID_PUBLIC_KEY` is the only new browser value and is read as a literal `process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY`. The drain reuses `CRON_SECRET` through `isCronAuthorized`, as the digest and storage-sweep routes do; there's no new route secret.
- **Feature switch:** everything user-visible stays off unless `PORTAL_PUSH_ENABLED === "true"`. With the switch off, the drain marks due rows `skipped` (`portal.skip_due_push()`) and sends nothing, so no backlog floods out when it's turned on. `pushEnabled()` is read on the server in `src/app/portal/layout.tsx` and passed down.
- **Endpoints and errors:** never filter by endpoint in a PostgREST query string (`.eq("endpoint", ...)` and the like); endpoints travel only in RPC bodies. `send.ts` and `drain.ts` pass caught errors only to `logPortalFailure` (status and host), never to `console.*`, and never serialize a `WebPushError` (it carries the endpoint and response body).
- **Signing out:** shared (12-hour idle) is the default session mode (`src/lib/portal/access.ts`, `SignInForm.tsx`, `auth/confirm/route.ts`), so idle sign-out must not end alerts. A device unsubscribes only on a tapped Sign out, on suspension or decline (the status trigger), on handover (the previous owner's row is deleted and the device unsubscribed; the new person must tap to opt in, never auto-subscribed), and on Turn off or Remove. Decided by Dwayne on December 16, 2026: staff don't share devices as a rule.
- **SQL:**
  - Refusals raise 42501, bad arguments 22023, broken rules 23514, rate limits 54000.
  - Definer functions use `set search_path = ''`. Revoke from `public, anon, authenticated` first, then grant explicitly. Only six functions are executable by `authenticated`: `save_push_subscription`, `forget_push_endpoint`, `touch_push_subscription`, `queue_test_push`, `my_badge_count` and `set_push_pref`. Everything else these migrations add to `portal`, `queue_birthday_pushes` and the sweep, claim and finish functions included, is `service_role` only, and a catalog test proves it. The three tables get explicit `grant ... to service_role`.
  - Source triggers never block the source write: their bodies catch `others` and `raise warning`.
  - Follow the comment-header style of `20261222000400_portal_retention.sql`. pg_cron calls sit inside availability checks, as `20261222000900_portal_schedule_prune_logs.sql` does. No pg_net, no Vault.
- **Migrations are local only**, tested in PGlite, until Task 10. Never use `--remote` before then. `database.types.ts` is hand-edited, with RPC Args typed `| null` where SQL accepts null.
- **Code:**
  - Zod at every boundary. No `console.log` (use `logPortalFailure`/`logPortalNotice`).
  - No `transition-all`, no default Tailwind blue.
  - Tap targets are 44 px or more.
  - Use the existing portal components (`src/components/portal/ui.tsx`) and KCLC colours: navy `#131430`, gold `#F1C22A`, burgundy `#692638`.
- **Copy:** Canadian English, no em dashes. Every user-facing string, notification wording included, gets the behuman pass.
- **Tests:** a test that passes before its implementation exists is labelled `guard:` in its name.
- **Commits:** the same author setting as `docs/superpowers/plans/2026-12-16-staff-birthdays.md` (Global Constraints, Commits; Vercel needs the Corex author), a conventional message, and the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No push.

## Review Focus
1. **Content on a lock screen.** The payload builder takes no free text, and the worker's fallback is generic. Owner: Tasks 4 and 6.
2. **Silent push.** Every `push` path calls `showNotification`. Owner: Task 6.
3. **SSRF through the endpoint.** Only the four push-service hosts are accepted, in Zod and in SQL. Owner: Tasks 2 and 4.
4. **The drain door.** `GET` behind `isCronAuthorized` (`CRON_SECRET`): 401 without it or with a wrong value, a cheap `push_due()` first, counts only in the response, due rows skipped when the switch is off. Owner: Task 5.
5. **Wrong person, wrong device.** Actors never alert themselves; suspended people get nothing; a tapped Sign out and offboarding remove devices; idle sign-out doesn't; a handed-over device drops the old owner. Owner: Tasks 2, 3 and 7.
6. **Quiet hours.** Nothing but tests leaves between 21:00 and 07:00 Toronto or on Sunday from 09:00 to 13:00, across DST; the hold happens inside the claim statement, and the sweep alone releases held rows after 07:00. Owner: Tasks 3, 4 and 5.
7. **Badge parity.** `badge_counts` equals what `loadUnread`'s queries see under the recipient's RLS. Owner: Task 2.
8. **Deploy order.** Migrations first, the hosted-database walk-through next, the feature switch off at deploy, on only after real-device checks; a written rollback. Owner: Task 10.
9. **Grants.** The catalog test lists every new `portal` function and allows `authenticated` only the six named ones. Owner: Tasks 2 and 3.

---

### Task 0: Branch check and baseline

**Files:** none.

- [ ] **Step 1:** In `kclc-website-notifications`, confirm `git branch --show-current` is `feat/portal-notifications` and `git log --oneline` includes `11b31b7`. Confirm `supabase/migrations/20261223000100_portal_staff_birthdays.sql` exists and nothing sorts after it.
- [ ] **Step 2:** Run `npm ci`, `npx tsc --noEmit` and `npm test`. Expected: PASS before any change. Record the lint baseline (`npm run lint`, report only).
- [ ] **Step 3:** Read the Next 16 docs before any edit: the `after` function page under `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/` (find it with `ls -R node_modules/next/dist/docs | grep -i after`), the proxy guide `01-app/01-getting-started/16-proxy.md`, and the Progressive Web Apps guide if present. Note anything that contradicts this plan and stop to report it.

### Task 1: Gate 1 security plan (before any code)

**Files:**
- Modify: `docs/security/SECURITY-PLAN.md`.

**Interfaces:**
- Produces, with the spec's "Data rules" text:
  - section 1: the `web-push` 4.0.0 vetting row in the package table;
  - section 3: the `push_subscriptions`, `push_prefs` and `push_outbox` rows (why, who sees, when deleted);
  - section 4: the two threat-map rows, "Push subscribe action" and "Push drain route and the minute sweep";
  - the Secrets row gains `NEXT_PUBLIC_VAPID_PUBLIC_KEY` among the browser values (public by design) and names `VAPID_PRIVATE_KEY` as server-only;
  - the env names list (no values): `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PORTAL_PUSH_ENABLED`, with `CRON_SECRET` reused.

- [ ] **Step 1:** Write the rows. Every slot names a file or function from the spec; no "TBD".
- [ ] **Step 2:** Controller shows the Gate 1 diff to Dwayne (corex-secure-build: show Gate 1 before building anything with personal data). Continue to Task 2 only after his reply. No agent message counts as approval.
- [ ] **Step 3:** Commit `docs(security): Gate 1 rows for portal alerts`.

### Task 2: Migration A: subscriptions, preferences, badge, person RPCs

**Files:**
- Create: `supabase/migrations/20261224000100_portal_push_core.sql`, `src/test/pg/push-core.test.ts`.

**Interfaces:**
- Produces:
  - **Types:** `create type public.push_category as enum ('updates', 'forum_replies', 'event_decisions', 'plan_reviews', 'admin_signups', 'birthdays', 'test');`
  - **`public.push_subscriptions`**, columns and checks as in the spec:
    - `endpoint text not null unique` with a `push_subscriptions_endpoint_host` check: `char_length(endpoint) <= 1000 and endpoint ~ '^https://(fcm\.googleapis\.com|[a-z0-9-]+\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)/'`;
    - `p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$')`;
    - `auth text not null check (auth ~ '^[A-Za-z0-9_-]{16,32}$')`;
    - `device_label text not null check (device_label in ('iPhone','iPad','Android','Mac','Windows','Other'))`;
    - `created_at`, `last_seen_at` default `now()`; `last_success_at`, `last_failure_at` nullable; `failure_count smallint not null default 0`;
    - an index on `profile_id`.
  - **Grants and RLS on `push_subscriptions`:** `revoke all ... from anon, authenticated; grant select (id, profile_id, device_label, created_at, last_seen_at, last_success_at), delete ... to authenticated;` (no endpoint or keys through PostgREST), RLS on, a restrictive `push_subscriptions_mfa_gate` (as `section_visits_mfa_gate`), and `push_subscriptions_select_own` and `push_subscriptions_delete_own` (`profile_id = (select auth.uid()) and (select portal.is_approved())`).
  - **`public.push_prefs`:** columns from the spec; RLS on, MFA gate, own-row select, insert and update policies; `grant select` plus the column-scoped insert and update grants from the spec. An `updated_at` stamp trigger like `portal.stamp_section_visit`. A PostgREST upsert can't work here: its `on conflict do update` sets every column, `profile_id` included, and the update grant leaves `profile_id` out, so it fails with 42501.
  - **`portal.set_push_pref(p_category public.push_category, p_on boolean) returns void`** (security invoker, so RLS and the column grants still apply): 22023 for `test`; then `insert into public.push_prefs (profile_id, <column>) values (auth.uid(), p_on) on conflict (profile_id) do update set <column> = excluded.<column>`, with `<column>` chosen by a `case` over the six categories (one static statement per category, no dynamic SQL). The grants match `section_visits`: `insert (profile_id, <the six columns>)` and `update (<the six columns>)`; the own-row insert policy pins `profile_id = auth.uid()`.
  - **Grants to `service_role`:** `grant select, insert, update, delete on public.push_subscriptions, public.push_prefs to service_role` (and the outbox in Task 3), stated explicitly rather than relying on defaults.
  - **`portal.push_pref_on(p_profile uuid, p_category public.push_category) returns boolean`** (definer, stable, no `authenticated` grant): the row's value, or the default (`birthdays` false, `test` true, everything else true) when there's no row.
  - **`portal.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_device_label text) returns uuid`** (definer):
    - 42501 unless approved and `mfa_satisfied()`;
    - 22023 when any format rule fails (the same regexes as the checks, tested before the write so the error is 22023, not 23514);
    - for a row with this endpoint owned by someone else: deletes it when both keys match, otherwise raises 22023 (the action shows the existing "couldn't be saved" copy);
    - 23514 "remove a device first" when the caller already has 10 rows and this endpoint isn't one of them;
    - `insert ... on conflict (endpoint) do update set p256dh, auth, device_label, last_seen_at = now()`, returning the id.
  - **`portal.forget_push_endpoint(p_endpoint text, p_p256dh text, p_auth text) returns void`** (definer, approved and MFA): deletes only where the endpoint matches and either `profile_id = auth.uid()` or both keys match the stored row (holding the endpoint and keys proves the device is in hand; the endpoint alone isn't enough). It returns void whether or not a row went, so it can't be used to test whether an endpoint is registered. This is how a handover removes the previous owner's row.
  - **`portal.touch_push_subscription(p_endpoint text) returns boolean`** (definer, approved and MFA): refreshes `last_seen_at` on the caller's row and returns true, or returns false when the caller has no row for that endpoint (someone else's, or none). On false the client forgets the endpoint, unsubscribes locally and shows "Turn on alerts"; it never re-saves without a tap.
  - **`portal.badge_counts(p_profiles uuid[]) returns table (profile_id uuid, badge int)`** (definer, stable): the spec's three counts per approved profile, using `section_visits.seen_at` or `now() - interval '14 days'`. Non-approved ids return 0. `service_role` only.
  - **`portal.my_badge_count() returns int`** (definer): approved and MFA or 42501, then `badge_counts(array[auth.uid()])`.
  - **`portal.drop_push_on_status_change()`**, after update of `status` on `public.profiles`, for each row: when `new.status in ('suspended','declined')` and `old.status` differs, delete the person's `push_subscriptions`. (Task 3 extends it to the outbox.)
  - **Privileges:** `authenticated, service_role` get execute on `save_push_subscription`, `forget_push_endpoint`, `touch_push_subscription`, `my_badge_count` and `set_push_pref`. `service_role` only on `badge_counts` and `push_pref_on`. Trigger functions get no execute grant.

- [ ] **Step 1: Write the failing PGlite tests** in `src/test/pg/push-core.test.ts` (`createTestDb`, `asUser`, `asService`, following `section-visits.test.ts`):
  - **RLS:**
    - `a person reads and deletes only their own subscriptions`;
    - `authenticated can't insert or update push_subscriptions directly (42501)`;
    - `authenticated can't select endpoint, p256dh or auth, even on its own row (42501)`;
    - `anon has no access to either table`;
    - `pending people can't save a subscription or read prefs`;
    - `MFA gate: an admin at aal1 past mfa_required_from is refused`;
    - `push_prefs: own row only; a person can't set someone else's`.
  - **`set_push_pref`:**
    - `runs the exact insert ... on conflict (profile_id) do update statement as a staff member: creates the row, then flips forum_replies without touching the other columns`;
    - `guard: a direct PostgREST-style upsert of push_prefs as authenticated fails with 42501` (documents why the RPC exists);
    - `refuses test with 22023 and pending people with 42501`.
  - **`touch_push_subscription`:** `returns true for the caller's own endpoint and false for another person's or an unknown one`.
  - **`forget_push_endpoint`:** `a second person with wrong keys changes nothing`; `with matching keys it deletes the first person's row and no other row`; `the caller's own row goes with any keys`; `an unknown endpoint is a no-op and returns the same as a hit`.
  - **`save_push_subscription` takeover:** `another person's endpoint with wrong keys raises 22023 and changes nothing`; `with matching keys the row moves to the caller`.
  - **`save_push_subscription`:**
    - `saves an Apple, an FCM, a Mozilla and a WNS endpoint`;
    - `refuses http://, https://example.com/, https://fcm.googleapis.com.evil.com/x, a 1,001-character endpoint, a short p256dh and an auth with "+" with 22023`;
    - `refuses a device label outside the list with 22023`;
    - `the same endpoint saved by a second person removes the first person's row`;
    - `saving the same endpoint twice keeps one row and refreshes the keys`;
    - `an 11th device raises 23514; re-saving one of the ten is fine`.
  - **Defaults:** `push_pref_on is true for updates and false for birthdays with no row, and follows the row when present`.
  - **Badge:**
    - `badge_counts counts posts, events and threads created after each visit by someone else`;
    - `declined events and removed threads aren't counted; null authors are`;
    - `a staff member's count leaves out leadership events; a leadership member's includes them`;
    - `with no visit rows it looks back 14 days`;
    - `parity: for a staff and a leadership fixture, my_badge_count equals the sum of the three invoker-RLS counts that loadUnread's filters produce` (run the same filters as `newItems` through `asUser` and compare);
    - `my_badge_count refuses pending people with 42501`;
    - `authenticated can't execute badge_counts`.
  - **Status trigger:** `suspending through offboard_person deletes the person's subscriptions; declining does too; other people's stay`.
  - **Trigger functions** (`drop_push_on_status_change`, the prefs stamp trigger): `revoke all on function ... from public`.
  - **Catalog grants (partial here, completed in Task 3):** `select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'portal' and p.proname ~ '(push|badge)'`, then `has_function_privilege('authenticated', p.oid, 'execute')` and the same for `anon`: only the five person RPCs above are executable by `authenticated`, none by `anon`; `has_table_privilege('service_role', ...)` is true for select, insert, update and delete on both tables.
- [ ] **Step 2:** Run `npx vitest run src/test/pg/push-core.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Write the migration.
- [ ] **Step 4:** Run `npx vitest run src/test/pg`. Expected: every suite PASSES, including `offboarding`, `retention` and `section-visits`.
- [ ] **Step 5:** Commit `feat(portal): push subscriptions, preferences and badge count`.

### Task 3: Migration B: outbox, source triggers, drain RPCs, pg_cron jobs

**Files:**
- Create: `supabase/migrations/20261224000200_portal_push_outbox.sql`, `src/test/pg/push-outbox.test.ts`.

**Interfaces:**
- Consumes: `push_pref_on`, `badge_counts`, `drop_push_on_status_change` (Task 2).
- Produces:
  - **Types:** `public.push_outbox_status as enum ('queued', 'sending', 'sent', 'skipped', 'dead')`.
  - **`public.push_outbox`** as in the spec: `variant text not null check (variant in ('new','approved','declined','comment','final','reopened'))`, `item_count smallint check (item_count between 1 and 99)`, `dedupe_key text not null check (char_length(dedupe_key) <= 120)`, `unique (profile_id, dedupe_key)`, `attempts smallint not null default 0`, `send_after timestamptz not null default now()`, and a partial index on `(send_after) where status = 'queued'`. RLS on, a restrictive MFA gate, no other policies, `revoke all from anon, authenticated`, `grant select, insert, update, delete on public.push_outbox to service_role`.
  - **`portal.enqueue_push(p_recipients uuid[], p_actor uuid, p_category public.push_category, p_variant text, p_ref uuid, p_count smallint, p_dedupe text) returns int`** (definer, no `authenticated` grant): inserts for distinct recipients who are approved, aren't `p_actor`, have a subscription, have `push_pref_on` true, and (for `admin_signups`) are `super_admin`. `on conflict do nothing`. Returns the number queued.
  - **Source trigger functions** (definer, after-row, each body wrapped in `begin ... exception when others then raise warning 'push enqueue failed: %', sqlerrm; end`), with the recipients, variants and dedupe keys from the spec's table:
    - `portal.push_on_post()` on `posts` insert;
    - `portal.push_on_forum_reply()` on `forum_replies` insert (skip when the thread's or the reply's `removed_at` is set);
    - `portal.push_on_event_decision()` after update of `status` on `events`, when `old.status = 'proposed' and new.status in ('confirmed','declined')`; the actor is `coalesce(auth.uid(), new.approved_by)`; the dedupe key is `'event:' || new.id || ':' || new.status || ':' || extract(epoch from coalesce(new.approved_at, now()))::bigint`, so a second decision after a reopen queues again;
    - `portal.push_on_plan_comment()` on `plan_comments` insert;
    - `portal.push_on_plan_status()` after update of `status` on `ministry_plans`, to or from `final`;
    - `portal.push_on_signup_confirmed()` after update of `email_confirmed` on `profiles`, when `new.email_confirmed and not old.email_confirmed and new.status = 'pending'`.
  - **`portal.drop_push_on_status_change()`** is replaced to also delete the person's `queued` and `sending` outbox rows.
  - **`portal.queue_birthday_pushes(p_now timestamptz default now()) returns int`** (definer): returns 0 unless `extract(hour from p_now at time zone 'America/Toronto') = 9`. Otherwise, for each approved recipient with `birthdays` on, it counts approved people other than the recipient whose celebration date is the Toronto date (month and day equal, or Feb 29 on Feb 28 when the year isn't a leap year), and queues one row with `item_count = least(n, 99)` and `dedupe_key = 'birthday:' || <Toronto date>` when `n > 0`.
  - **`portal.queue_test_push() returns void`** (definer, approved and MFA): 54000 when the caller has three `test` rows created in the last hour; else one `test` row with `dedupe_key = 'test:' || gen_random_uuid()`.
  - **`portal.push_due() returns boolean`** (service role, stable): `exists` a `queued` row with `send_after <= now()` or a `sending` row claimed more than five minutes ago. The route calls this first and returns at once when false.
  - **`portal.skip_due_push() returns int`** (service role): marks every due `queued` row `skipped` and returns the count. Used when the feature switch is off.
  - **`portal.claim_push_batch(p_limit int, p_quiet_until timestamptz) returns table (id uuid, profile_id uuid, category public.push_category, variant text, ref_id uuid, link_id uuid, item_count smallint, badge int, subscriptions jsonb)`** (service role), one call doing:
    0. when `p_quiet_until` isn't null, `update ... set send_after = p_quiet_until where status = 'queued' and send_after <= now() and category <> 'test'` (the quiet-hours hold, in the same function, so a nudge and the sweep can't race between a hold and a claim);
    1. reset to `queued` any `sending` row claimed more than five minutes ago;
    2. mark `skipped` the due rows whose recipient isn't approved, isn't a super admin (for `admin_signups`), or whose source is gone or removed (post deleted; reply removed or its thread removed; event deleted; ministry deleted);
    3. lock up to `p_limit` due `queued` rows `order by send_after for update skip locked`, and set `status = 'sending'`, `claimed_at = now()`, `attempts = attempts + 1`;
    4. return them with `link_id` (the forum thread id for `forum_replies`, else `ref_id`), the `badge_counts` value, and `subscriptions` as `[{ id, endpoint, p256dh, auth }]`.
  - **`portal.finish_push(p_results jsonb) returns void`** (service role). Input: `[{ id, outcome: 'sent' | 'retry' | 'dead', devices: [{ id, result: 'delivered' | 'gone' | 'failed', status }] }]`. For each item:
    - `sent` sets `status = 'sent', sent_at = now()`;
    - `retry` sets `status = 'queued', send_after = now() + make_interval(mins => power(2, attempts)::int)` while `attempts < 5`, else `dead`;
    - `dead` sets `dead`;
    - `last_status` takes the last device status;
    - devices: `delivered` sets `last_success_at`; `failed` adds one to `failure_count` and sets `last_failure_at`; `device_failed` (an FCM 403) does the same and deletes the subscription on the fifth with no `last_success_at` after the first failure; `gone` deletes the subscription. Every subscription update and delete includes `profile_id = <the outbox row's profile_id>`, so a device id that isn't the recipient's is ignored.
  - **`portal.prune_push() returns jsonb`** (service role): deletes outbox rows with `created_at < now() - interval '30 days'` and subscriptions where `greatest(last_seen_at, coalesce(last_success_at, last_seen_at)) < now() - interval '60 days'`, and returns both counts.
  - **`queue_birthday_pushes`** is `service_role` only (pg_cron runs as the owner).
  - **Schedule**, inside the same availability check as `20261222000900` (pg_cron only; the minute sweep is Vercel Cron, Task 5):
    - `cron.schedule('portal-push-birthdays', '0 * * * *', 'select portal.queue_birthday_pushes()')`;
    - `cron.schedule('portal-push-prune', '30 8 * * *', 'select portal.prune_push()')`.
    - Without pg_cron: `raise warning` and continue, so PGlite still migrates.

- [ ] **Step 1: Write the failing PGlite tests** in `src/test/pg/push-outbox.test.ts`. Fixtures: three approved staff with devices, one approved staff without a device, one pending, one suspended, one leadership, one super admin, one content admin.
  - **Updates:** `a new post queues every approved person with a device except the author`; `nobody without a device, with updates off, pending or suspended`; `a post inserted by the service role (Word This Week) queues everyone with a device`.
  - **Forum:** `a reply queues the thread author and earlier repliers, not the replier`; `a removed earlier reply's author isn't queued`; `a reply in a removed thread queues nobody`; `two replies queue two rows (distinct dedupe keys)`.
  - **Events:** `approving queues created_by and owner_id once each, not the approver`; `declining queues variant declined`; `confirmed to confirmed, and edits that don't change status, queue nothing`; `proposed to confirmed, back to proposed, then confirmed again (with a new approved_at) queues two rows per recipient`.
  - **Plans:** `a comment queues the ministry's approved members except the author`; `marking final queues variant final; reopening queues reopened`; `a reviewer outside the ministry isn't queued`.
  - **Sign-ups:** `email confirmation on a pending profile queues super admins only, not content admins or leadership`; `confirmation on an approved profile queues nothing`.
  - **Robustness:** `guard: when enqueue_push raises, the post insert still succeeds` (force the failure inside the test, for example by temporarily replacing `portal.enqueue_push` with a body that raises, and assert the post row exists).
  - **Status trigger:** `offboarding deletes the person's queued and sending rows, keeps sent rows, and deletes subscriptions`.
  - **Birthdays:** `at 13:00 UTC on 2027-03-04 (08:00 Toronto) nothing is queued; at 14:00 UTC (09:00 Toronto) a March 4 birthday queues every opted-in person but the birthday person, with item_count 1`; `a Feb 29 birthday queues on 2027-02-28 and not on 2028-02-28`; `running twice the same day queues nothing new`; `a suspended person's birthday isn't counted`; `birthdays are off by default: nobody without a prefs row is queued`.
  - **Test alerts:** `queue_test_push allows three an hour, then 54000`; `refuses pending people with 42501`.
  - **Drain RPCs:**
    - `claim_push_batch returns due rows with subscriptions and badge, marks them sending, adds an attempt`;
    - `a claimed row isn't returned by a second claim` (PGlite is one connection, so assert the state change and the `for update skip locked` clause rather than true concurrency; the security review reads the SQL);
    - `rows with send_after in the future aren't claimed`;
    - `with p_quiet_until set, due non-test rows move to that time and aren't returned; test rows are still claimed`;
    - `push_due is false with nothing due, true with a due row and true with a stale sending row`;
    - `skip_due_push marks due rows skipped and leaves future rows queued`;
    - `a sending row older than five minutes is reclaimed`;
    - `a row for a since-suspended recipient, a deleted post, or a removed reply is marked skipped`;
    - `link_id is the thread id for forum replies`;
    - `finish_push ignores a device id that belongs to someone other than the row's recipient`;
    - `finish_push: sent; retry with 2, 4, 8, 16 minute back-off; dead after the fifth attempt; gone deletes the subscription; failed counts; a fifth device_failed deletes the subscription`;
    - `prune_push deletes 31-day-old outbox rows and subscriptions unseen and undelivered for 61 days, and keeps one seen 61 days ago that delivered yesterday`.
  - **Trigger functions** (`push_on_*`, the replaced `drop_push_on_status_change`): `revoke all on function ... from public`.
  - **Catalog grants** (the full check, in this suite since it runs after both migrations): every function in `portal` whose name matches `(push|badge)` (`p.proname ~ '(push|badge)'`), trigger functions included, is checked with `has_function_privilege`. `authenticated` may execute exactly `save_push_subscription`, `forget_push_endpoint`, `touch_push_subscription`, `queue_test_push`, `my_badge_count` and `set_push_pref`; `anon` none. Because the query is a pattern, not a hand list, a new function can't slip past. `service_role` has select, insert, update and delete on all three tables.
  - **Schedule:** `guard: the migration applies in PGlite without pg_cron (warning only)`.
- [ ] **Step 2:** Run `npx vitest run src/test/pg/push-outbox.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Write the migration.
- [ ] **Step 4:** Run `npx vitest run src/test/pg`. Expected: every suite PASSES, including `forum`, `plans`, `plan-comments`, `calendar`, `offboarding`, `birthdays` and `final-hardening`.
- [ ] **Step 5:** Commit `feat(portal): push outbox, source triggers and drain functions`.

### Task 4: Types and pure modules

**Files:**
- Modify: `src/lib/portal/database.types.ts` (three tables, two enums, every new RPC with `| null` Args where SQL accepts null), `src/lib/portal/env.ts` + `env.test.ts`.
- Create, each with a `*.test.ts`:
  - `src/lib/portal/push/quiet-hours.ts`;
  - `src/lib/portal/push/payload.ts`;
  - `src/lib/portal/push/context.ts`;
  - `src/lib/portal/push/schema.ts`;
  - `src/lib/portal/push/device-label.ts`;
  - `src/lib/portal/push/badge.ts` (client-safe, no `server-only`).

**Interfaces:**
- **`env.ts`:**
  - `pushEnabled(): boolean` is true only when `PORTAL_PUSH_ENABLED === "true"`;
  - `vapidPublicKey(): string | null` reads the literal `process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY`;
  - `vapidServerConfig(): { subject: string; publicKey: string; privateKey: string } | null`, where `subject` must start with `mailto:` or `https://` and never contain `localhost`, and all three must be set;
- **`quiet-hours.ts`:** `NIGHT_QUIET`, `SUNDAY_SERVICE_QUIET` (the spec's values), `PUSH_TIME_ZONE = "America/Toronto"`, `quietUntil(now: Date): Date | null`, `describeQuietHours(): string`. Toronto wall-clock maths through `Intl.DateTimeFormat` with `timeZone`, never the host's local time. Reuse the helpers in `src/lib/portal/calendar/zone.ts` where they fit.
- **`payload.ts`:**
  - `PUSH_CATEGORIES` (the six user categories) and `PushVariant`;
  - `type PayloadInput = { category: PushCategory; variant: PushVariant; linkId: string | null; itemCount: number | null; badge: number }`;
  - `buildPayload(input): { v: 1; title: string; body: string; url: string; badge: number; tag: string }`, with the spec's fixed strings. `tag` is `${category}:${linkId}` so alerts about different items don't replace each other; `birthdays`, `test` and `admin_signups` use the fixed tags `birthdays`, `test` and `admin_signups`;
  - `deliveryOptions(category): { TTL: number; urgency: "very-low" | "low" | "normal" | "high"; topic?: string }`: 86400, 43200 for birthdays, 600 for test; topics `updates`, `forum`, `signups`, `birthdays`;
  - an unknown combination throws (a programming error, which the drain records as `dead`).
- **`context.ts`:**
  - `type PushContext = "unsupported" | "ios-needs-update" | "ios-add-to-home-screen" | "ready" | "denied" | "lost" | "subscribed"`;
  - `detectPushContext(input: { userAgent: string; maxTouchPoints: number; standalone: boolean; hasServiceWorker: boolean; hasPushManager: boolean; hasNotification: boolean; permission: "default" | "granted" | "denied" | null; subscribed: boolean; optedInBefore: boolean }): PushContext`;
  - `iosVersion(userAgent): { major: number; minor: number } | null` (from `OS 16_4` style strings; an iPadOS desktop-mode user agent, `Macintosh` with `maxTouchPoints > 1`, counts as iOS with an unknown version).
- **`schema.ts`:**
  - `PUSH_ENDPOINT_HOSTS` and `pushEndpointSchema` (https, the host allowlist matching the SQL regex, no userinfo, 1,000 characters at most);
  - `subscriptionInputSchema = z.object({ endpoint, keys: z.object({ p256dh, auth }) })` with the SQL regexes;
  - `prefInputSchema = z.object({ category: z.enum(PUSH_CATEGORIES), on: z.boolean() })`;
  - `deviceIdSchema = z.object({ id: z.uuid() })`.
- **`device-label.ts`:** `deviceLabelFrom(userAgent: string | null): "iPhone" | "iPad" | "Android" | "Mac" | "Windows" | "Other"`.
- **`badge.ts`:** `BADGE_DISPLAY_MAX = 99`, `applyBadge(count: number | null, nav?: Navigator): Promise<void>`.

- [ ] **Step 1: Write the failing tests:**
  - **quiet hours** (Toronto times; build each `Date` from an ISO string with an explicit offset):
    - Wednesday 20:59 is null, and 21:00 returns Thursday 07:00;
    - Thursday 06:59 returns 07:00 the same morning, and 07:00 is null;
    - Sunday 08:59 is null, 09:00 returns 13:00, 12:59 returns 13:00, and 13:00 is null;
    - Saturday 22:00 returns Sunday 07:00, not 13:00 (07:00 to 09:00 on Sunday isn't quiet);
    - Saturday 23:00 on 2027-03-13 returns Sunday 2027-03-14T07:00-04:00 (spring forward);
    - Saturday 23:00 on 2027-11-06 returns Sunday 2027-11-07T07:00-05:00 (fall back);
    - the same results under `TZ=Pacific/Kiritimati` and `TZ=UTC`;
    - `describeQuietHours()` is "Alerts wait from 9 p.m. to 7 a.m., and on Sundays from 9 a.m. to 1 p.m., then arrive together.";
  - **payload:**
    - each of the ten spec rows gives its exact title, body and URL;
    - birthdays with `itemCount` 1 and 3 give "A staff birthday today" and "3 staff birthdays today";
    - `guard: PayloadInput has no string field but linkId` (a type-level test with `expectTypeOf`);
    - URLs start with `/portal` and contain no `//`;
    - every topic matches `/^[A-Za-z0-9_-]{1,32}$/`;
    - `badge` passes through unchanged (the cap is applied on the device);
    - `forum_replies` for two different thread ids gives two different tags; `birthdays`, `test` and `admin_signups` give fixed tags;
  - **context:**
    - an iPhone iOS 17.5 Safari tab without PushManager is `ios-add-to-home-screen`;
    - iOS 16.3 in a tab or standalone is `ios-needs-update`;
    - iOS 16.4 standalone with PushManager and permission `default` is `ready`;
    - an iPadOS desktop-mode user agent in a tab is `ios-add-to-home-screen`;
    - Android Chrome is `ready`; Firefox desktop is `ready`;
    - permission `denied` is `denied`;
    - `granted` and subscribed is `subscribed`; `granted`, not subscribed, with `optedInBefore` is `lost`;
    - no `serviceWorker` on a desktop browser is `unsupported`;
  - **schema:** accepts the four hosts; refuses `http:`, `https://example.com/`, `https://fcm.googleapis.com.evil.com/x`, `https://push.apple.com.evil.com/`, `https://fcm.googleapis.com@evil.com/`, a 1,001-character URL, `+` or `/` in keys, and wrong lengths;
  - **device label:** iPhone, iPad, Android, Mac (desktop-mode iPads also read as `Mac`, since the server can't see touch points), Windows, and null as `Other`;
  - **badge:** 0 calls `clearAppBadge`; 7 calls `setAppBadge(7)`; 250 calls `setAppBadge(99)`; null does nothing; a missing API does nothing; a rejected promise is swallowed;
  - **env:** `pushEnabled` only for "true"; `vapidServerConfig` is null for a localhost subject or a missing key.
- [ ] **Step 2:** Run `npx vitest run src/lib/portal/push src/lib/portal/env.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Pure modules, no I/O.
- [ ] **Step 4:** Run the same and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(portal): push wording, quiet hours, context detection and types`.

### Task 5: Sender, drain, cron route and nudges

**Files:**
- Modify: `package.json`, `package-lock.json` (`"web-push": "4.0.0"`).
- Create:
  - `src/lib/portal/push/send.ts` + test;
  - `src/lib/portal/push/drain.ts` + test;
  - `src/lib/portal/push/nudge.ts` + test;
  - `src/app/api/portal/push/drain/route.ts` + `route.test.ts`;
  - `src/types/web-push.d.ts` (expected: 4.0.0 is ESM and ships no types).
- Modify: `vercel.json` (+ a test that reads it).
- Modify:
  - `src/lib/portal/access.ts` + `access.test.ts` (`PUSH_DRAIN_ROUTE`, `isPushDrainRoutePath`), and `src/proxy.ts` + `src/proxy.test.ts` (skip the session proxy for it, as for the digest and storage-sweep routes);
  - nudges, each + its test: `src/lib/portal/updates/actions.ts` (`createPost`), `src/lib/portal/forum/actions.ts` (`createReply`), `src/lib/portal/calendar/actions.ts` (`approveEvent`, `declineEvent`), `src/lib/portal/plans/actions.ts` (`addPlanComment`, `finalizePlan`, `reopenPlan`), and `src/app/portal/auth/confirm/route.ts` (sign-up).

**Interfaces:**
- **Install check (HARD GATE; the research is already done):** run `npm view web-push@4.0.0 types exports engines` and `ls node_modules/web-push`. Confirm `sendNotification(subscription, payload, options)` and `setVapidDetails(subject, publicKey, privateKey)` against `node_modules/web-push/README.md`, and how 4.x exports them (default or named, ESM). Write the finding in the commit body. Expect to write `src/types/web-push.d.ts` declaring only `setVapidDetails`, `sendNotification` and `WebPushError`, copied from the README. Note that its `timeout` option is a socket idle timeout, not a total deadline, so `send.ts` adds its own total limit. Update the vetting row in `SECURITY-PLAN.md` if the facts differ from Task 1.
- **`send.ts`** (`import "server-only"`):
  - `type DeviceTarget = { id: string; endpoint: string; p256dh: string; auth: string }`;
  - `type SendResult = "delivered" | "gone" | "retry" | "device_failed" | "config" | "too_big"`;
  - `sendToDevice(target, payload, options, deps?): Promise<{ result: SendResult; status: number | null }>`. It calls `setVapidDetails` once per process from `vapidServerConfig()`, then `sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(payload), { ...options, timeout: 10_000 })`, raced against a 10-second total timer (`retry` when the timer wins). Statuses map as 201 delivered; 404 and 410 gone; 413 too_big; 429, 5xx or no status retry; 403 from `fcm.googleapis.com` device_failed (counted against that device); 400 and any other 403 config. It logs the status and the endpoint's host only.
- **`drain.ts`** (`import "server-only"`):
  - `drainPushOutbox({ now = new Date(), budgetMs = 20_000, deps? }): Promise<{ claimed: number; sent: number; retried: number; dead: number; skippedRows: number; skipped: "disabled" | "config" | null }>`;
  - with `pushEnabled()` false: calls `skip_due_push()` and returns `skipped: "disabled"` with the count. With VAPID missing: logs once and returns `skipped: "config"` without skipping rows;
  - otherwise follows the spec's steps with `createPortalAdminClient()`, calling `claim_push_batch(50, quietUntil(now))` (the hold is inside the claim). At most six sends in flight;
  - row outcome: `sent` if any device is `delivered`; `retry` if any is `retry` and none delivered; otherwise `dead` (`config` also logs `logPortalFailure("push config", status)` once per run);
  - never throws: errors are logged and the counts so far are returned.
- **`nudge.ts`:** `nudgePushDrain(): void` calls `after(() => drainPushOutbox({ budgetMs: 8_000 }))` when `pushEnabled()`, inside a try/catch that logs. Outside a request scope it does nothing.
- **Route:** `export const runtime = "nodejs"; export const dynamic = "force-dynamic"; export const maxDuration = 30;` `GET` returns 401 `{ error: "unauthorized" }` unless `isCronAuthorized(request)` (`src/lib/portal/cron-auth.ts`). Then it calls `push_due()`; when false and the switch is on, it returns 200 `{ due: false }` without draining. Otherwise it runs `drainPushOutbox` (which skips due rows when the switch is off) and returns its counts. Other methods: 405.
- **`vercel.json`:** add `{ "path": "/api/portal/push/drain", "schedule": "* * * * *" }` to `crons`, beside the digest, storage-sweep and word-drafts entries.
- **Nudges:** each action calls `nudgePushDrain()` only after its write succeeded, and its result doesn't change.

- [ ] **Step 1: Write the failing tests:**
  - **`send`:** each status maps as listed; the options carry the category's TTL, urgency and topic and `timeout: 10000`; VAPID details are set once across two sends; a thrown network error is `retry`; the log carries the host, not the full endpoint.
  - **`send`, extra:** a 403 from an FCM endpoint is `device_failed`; a 403 from an Apple endpoint is `config`; a send that never settles is `retry` after the total timer.
  - **`drain`:**
    - `pushEnabled` false: calls `skip_due_push` and nothing else, `skipped: "disabled"`;
    - missing VAPID: `skipped: "config"`, one log, no skip;
    - at 22:00 Toronto, `claim_push_batch` gets `p_quiet_until` = the next 07:00; at 10:00 on a weekday it gets null;
    - a claimed `test` row at 22:00 is still sent;
    - one delivered and one gone device: the row is `sent` and the gone device reported `gone`;
    - every device `retry`: outcome `retry`;
    - `config`: outcome `dead` and one failure log;
    - payloads are built with `buildPayload` from `category`, `variant`, `link_id`, `item_count` and `badge` only;
    - it stops when the budget runs out and returns counts;
    - an RPC error returns counts and never throws.
  - **`nudge`:** calls `after` when enabled and not when disabled; a throw inside is logged.
  - **Route:** 401 without auth; 401 with a wrong bearer; 200 `{ due: false }` without calling `drainPushOutbox` when `push_due` is false; 200 with counts when due; 405 on POST; with the switch off, due rows are skipped.
  - **The sweep alone** (route test with the drain's deps faked over an in-memory outbox, or a PGlite-backed fake): a row queued with no nudge is sent by one GET; a non-test row queued at 22:00 Toronto is held by the 22:01 GET, untouched by the 06:59 GET, and sent by the 07:00 GET.
  - **`vercel.json`:** `crons` contains the per-minute entry for `/api/portal/push/drain`, and the existing entries are unchanged.
  - **Access and proxy:** `/api/portal/push/drain` skips the session proxy; `guard: /api/portal/push/other still needs a session`.
  - **Nudges:** `createPost`, `createReply`, `approveEvent`, `declineEvent`, `addPlanComment`, `finalizePlan` and `reopenPlan` call `nudgePushDrain` once on success and not on failure; the confirm route calls it for `type === "signup"` only.
- [ ] **Step 2:** Run `npx vitest run src/lib/portal/push src/app/api/portal/push src/lib/portal/access.test.ts src/proxy.test.ts src/lib/portal/updates src/lib/portal/forum src/lib/portal/calendar src/lib/portal/plans src/app/portal/auth`. Expected: the new tests FAIL.
- [ ] **Step 3:** Run `npm install web-push@4.0.0 --save-exact`, then implement.
- [ ] **Step 4:** Run the same, `npm test` and `npx tsc --noEmit`. Expected: PASS. Run `npm audit --omit=dev --audit-level=high`. Expected: no new high findings.
- [ ] **Step 5:** Commit `feat(portal): push drain, sender and nudges`.

### Task 6: Service worker, headers and registration

**Files:**
- Create: `public/portal-sw.js`, `src/test/portal-sw.test.ts`, `src/components/portal/push/RegisterWorker.tsx` + test, `e2e/push.spec.ts`.
- Modify:
  - `src/lib/portal/security-headers.ts` + `security-headers.test.ts`;
  - `src/components/portal/PortalFrame.tsx` + its test: the one mount point for `RegisterWorker`, `BadgeSync` and `PushDeviceCheck`, rendered with the signed-in shell (the preview routes use it too);
  - `src/app/portal/layout.tsx`: reads `pushEnabled()` on the server and passes it to `PortalFrame`;
  - `public/staff-app/badge-96.png`: a new 96 by 96 px monochrome mark on a transparent background, exported from the existing icon artwork (part of the Design Office round);
  - `playwright.config.ts` (a `push` project, `{ name: "push", testMatch: /push\.spec\.ts$/ }`, and `PORTAL_PUSH_ENABLED: "true"` in the webServer env).

**Interfaces:**
- **Worker** (spec, "The service worker"):
  - `const FALLBACK = { title: "KCLC Staff", body: "Open the app to see what's new.", url: "/portal" }`;
  - `const ICON = "/staff-app/icon-192.png"`, `const BADGE = "/staff-app/badge-96.png"`;
  - `function safeUrl(value)`: `new URL(value, self.location.origin)`; returns `pathname + search` only when the origin matches and `pathname === "/portal" || pathname.startsWith("/portal/")`, else `/portal`;
  - `push`: `event.waitUntil(Promise.all([showNotification(title, { body, icon: ICON, badge: BADGE, tag, data: { url } }), applyBadge(badge)]))`, where `applyBadge` is the worker's own copy of the 99 cap and swallows errors; the fallback tag is `portal`;
  - `notificationclick`: close; `clients.matchAll({ type: "window", includeUncontrolled: true })`; for the first client whose URL is under `${origin}/portal`, `focus()` then `navigate(url).catch(() => clients.openWindow(url))`; with none, `clients.openWindow(url)`;
  - `install` calls `self.skipWaiting()`; `activate` calls `event.waitUntil(self.clients.claim())`;
  - no `fetch` listener, no `caches`, no `importScripts`.
- **Headers:**
  - `portalContentSecurityPolicy` adds `["worker-src", ["'self'"]]`;
  - `PUBLIC_PATHS` becomes `"/:path((?!portal(?:/|$)|api/portal(?:/|$)|portal-sw\\.js$).*)"`;
  - `securityHeaderRules` adds `{ source: "/portal-sw.js", headers: [Content-Type, Cache-Control, Content-Security-Policy, Referrer-Policy same-origin] }` with the spec's values.
- **`RegisterWorker`** (`"use client"`): renders nothing. On mount, when `pushEnabled` is passed true (from the server) and `"serviceWorker" in navigator`, it calls `navigator.serviceWorker.register("/portal-sw.js", { scope: "/portal", updateViaCache: "none" })` and reports a failure without `console.log`. In previews it registers too, so the Playwright check can see it, but nothing ever subscribes.

- [ ] **Step 1: Write the failing tests:**
  - **`src/test/portal-sw.test.ts`:** load `public/portal-sw.js` into `node:vm` with a fake `self` (a listeners map, a `registration.showNotification` spy, `navigator.setAppBadge` and `clearAppBadge` spies, a `clients` stub, `location.origin = "https://kclcministries.org"`), then:
    - a good payload shows its title and body with `tag` and `data.url`;
    - malformed JSON, an empty push and a payload with no title each show the fallback;
    - a badge of 250 calls `setAppBadge(99)`; 0 calls `clearAppBadge`; a missing API doesn't stop the notification;
    - a `setAppBadge` rejection doesn't stop the notification;
    - two pushes for different link ids carry different tags;
    - `notificationclick` with `url: "https://evil.com"`, `"//evil.com"`, `"/portalx"`, `"/portal-sw.js"` or `"/portalx/../../x"` opens `/portal`; `/portal` and `/portal/forum/abc` pass; with an open portal window, it focuses and navigates that window; when `navigate` rejects, it calls `openWindow` with the same URL;
    - the notification uses `badge: "/staff-app/badge-96.png"`;
    - `guard: the source has no "fetch" listener and never mentions caches or importScripts`.
  - **Security headers:**
    - the portal CSP contains `worker-src 'self'`;
    - the `/portal-sw.js` rule has its headers;
    - the `PUBLIC_PATHS` matcher (tested with `path-to-regexp` as the existing tests do) no longer matches `/portal-sw.js` but still matches `/portal-sweater` and `/about`.
  - **`RegisterWorker`:** registers with `{ scope: "/portal", updateViaCache: "none" }` when enabled; does nothing when disabled or unsupported; never calls `Notification.requestPermission`.
  - **`e2e/push.spec.ts`** (local dev server):
    - visit `/portal/preview` and collect console messages;
    - `await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)` equals `${baseURL}/portal`;
    - no console message contains "Content Security Policy" or "Refused to";
    - `request.get("/portal-sw.js")` returns 200 with `cache-control` containing `no-store`, a JavaScript content type, and `content-security-policy` equal to `default-src 'self'; script-src 'self'`.
- [ ] **Step 2:** Run `npx vitest run src/test/portal-sw.test.ts src/lib/portal/security-headers.test.ts src/components/portal/push`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the same, `npm test` and `npx tsc --noEmit`, then `npx playwright test --project=push` on a free port (`lsof -i :3100` first). Expected: PASS.
- [ ] **Step 5:** Commit `feat(portal): service worker scoped to /portal, worker CSP and registration`.

### Task 7: Opt-in, Account section, guide, badge sync, sign-out

**Files:**
- Create, each + test:
  - `src/lib/portal/push/actions.ts` (`"use server"`);
  - `src/lib/portal/push/load.ts` (`loadPushSettings`);
  - `src/components/portal/push/usePushDevice.ts` (the client state hook);
  - `src/components/portal/push/PushOptInCard.tsx`;
  - `src/components/portal/push/PushSettingsSection.tsx`;
  - `src/components/portal/push/AddToHomeScreenGuide.tsx`;
  - `src/components/portal/push/BadgeSync.tsx`;
  - `src/components/portal/push/PushDeviceCheck.tsx`.
- Modify, each + test:
  - `src/lib/portal/seen/load.ts` (`loadBadgeCount`) and `src/lib/portal/seen/actions.ts` (`markSeen` and `markAllSeen` return `badge`, calling `my_badge_count` only when `pushEnabled()`; otherwise `badge: null` and no RPC);
  - `src/components/portal/seen/MarkSeen.tsx` and `src/components/portal/home/WhatsNew.tsx` (apply the returned badge);
  - `src/components/portal/home/HomeView.tsx` and `src/lib/portal/home/load.ts` (the card and the switch flag);
  - `src/components/portal/account/AccountScreen.tsx` (an "Alerts" section, `id="alerts"`) and `src/lib/portal/account/load.ts`;
  - `src/components/portal/PortalFrame.tsx` (`BadgeSync` and `PushDeviceCheck`, the mount point from Task 6);
  - `src/components/portal/SignOutButton.tsx` and `src/lib/portal/auth/actions.ts` (`signOut(formData)`);
  - previews: `src/app/portal/preview/fixtures.ts`, `src/app/portal/preview/account` (states via `?alerts=ready|subscribed|denied|guide|update|unsupported|lost`), the home preview (`?alerts=card|guide`), and `src/components/portal/preview-forms.test.tsx`.

**Interfaces:**
- Consumes: `subscriptionInputSchema`, `prefInputSchema`, `deviceIdSchema`, `deviceLabelFrom`, `detectPushContext`, `applyBadge`, `describeQuietHours`, `vapidPublicKey`, `pushEnabled` (Task 4); the RPCs (Tasks 2 and 3); `nudgePushDrain` (Task 5).
- **Actions** (spec, "Server actions"), each returning the house `ActionResult` from `src/lib/portal/auth/schema.ts` (line 4):
  - 42501 maps to the session-ended copy; 22023 to "That device couldn't be saved. Try again."; 23514 to "You have 10 devices with alerts. Remove one first."; 54000 to "You've sent three tests this hour. Try again later."; anything else to the generic copy. Database text is never returned.
  - `savePushSubscription` reads `headers().get("user-agent")` for the label only.
  - `setPushPref({ category, on })` calls `rpc("set_push_pref", { p_category, p_on })`, never a table upsert.
  - `touchPushDevice({ endpoint })` returns `{ owned: boolean }` from `touch_push_subscription`.
  - `sendTestPush` calls `nudgePushDrain()` after queueing.
  - `loadMyBadge(): Promise<number | null>`.
- **`loadPushSettings()`** selects only `id, device_label, created_at, last_seen_at` from `push_subscriptions` (never the endpoint or keys) plus the prefs row, and returns `{ kind: "ok"; enabled: boolean; prefs: Record<PushCategory, boolean>; devices: { id; label; createdAt; lastSeenAt }[]; isSuperAdmin: boolean; vapidKey: string | null } | { kind: "signed_out" } | { kind: "error" }`. With the feature off it returns `enabled: false` and the UI renders nothing.
- **`usePushDevice(vapidKey)`:**
  - on mount, awaits `navigator.serviceWorker.getRegistration("/portal")` (or `ready`) into a ref, reads `getSubscription()` and `Notification.permission`, and computes the context;
  - `turnOn()` must be called from a click: `Notification.requestPermission().then((p) => p === "granted" ? registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey }) : null)`, then `savePushSubscription(sub.toJSON())`, then `localStorage["kclc-push-opted-in"] = "1"`;
  - `turnOffHere()`: `forgetPushDevice({ endpoint, keys })`, then `subscription.unsubscribe()`, then removes the flag;
  - `savePushSubscription` is only ever called from `turnOn()`. The handover check lives in `PushDeviceCheck`, not in this hook.
- **`PushDeviceCheck`** (new, `src/components/portal/push/PushDeviceCheck.tsx` + test; renders nothing), mounted by `PortalFrame` next to `BadgeSync`, so it runs on every signed-in portal page while the feature is on: with a live subscription, `touchPushDevice({ endpoint })`; when it returns `owned: false` (another person's row, or a pruned one), `forgetPushDevice({ endpoint, keys })`, then `subscription.unsubscribe()`, then it clears the badge. The card and Account section then read `ready` (or `lost` when this person opted in before) and show "Turn on alerts". This is the device handover.
- **`PushOptInCard`:** "Get alerts on your phone", one line of value ("Know when your event is approved or someone replies to you."), the button "Turn on alerts" (or "Turn alerts back on"), and "Not now", which dismisses it for 30 days under `localStorage["kclc-push-card-dismissed-at"]`. For `ios-add-to-home-screen` it shows `AddToHomeScreenGuide` instead. Hidden in every other state.
- **`PushSettingsSection`:** every state from the spec's table; six switches (the admin switch only when `isSuperAdmin`; the birthdays switch with its spec line); "Send me a test"; the device list with "Remove" and "This device" marked; "Turn off on this device"; the `describeQuietHours()` line; errors with `role="alert"`; switches are real `<button role="switch">` elements or labelled checkboxes; 44 px targets.
- **`AddToHomeScreenGuide`:** the spec's three steps, an inline Share icon (SVG, `aria-hidden`), ordered-list semantics, and "Alerts need iOS 16.4 or later."
- **`BadgeSync`:** on mount and on `visibilitychange` to visible, `loadMyBadge()` then `applyBadge`. Renders nothing. Only when the feature is on.
- **Sign-out:** `SignOutButton` keeps its `onSubmit={clearAllDeviceCopies}` and adds the push step: hidden `push_endpoint`, `push_p256dh` and `push_auth` inputs filled on mount, and on submit `subscription.unsubscribe()` plus `applyBadge(0)`, without blocking the submit. `signOut(formData?: FormData)`: if `{ endpoint, keys }` parses with `subscriptionInputSchema`, call `forget_push_endpoint` with all three first and log (never block) on failure, then sign out as today. A refused forget (for example below the MFA level) self-heals: the local unsubscribe makes the next send return 410 and the drain deletes the row. Don't skip MFA to make it succeed.
- **Idle sign-out keeps alerts.** There is no sign-in-page unsubscribe. A device stops getting someone's alerts only through the tapped Sign out, the status trigger, handover, or Turn off and Remove.

- [ ] **Step 1: Write the failing tests:**
  - **Actions:** each refuses bad input with Zod before any RPC; `savePushSubscription` passes the label derived from the user agent and never the raw string; error codes map to the copy above and database text never leaks; `removePushDevice` deletes by id through the user client; `setPushPref` calls the `set_push_pref` RPC and never `.from("push_prefs").upsert`; `touchPushDevice` returns `owned`; `sendTestPush` nudges once; `loadPushSettings` selects only the four device columns.
  - **Seen:** with the switch on, `markSeen` returns `{ ok: true, badge: 3 }` after stamping and a failed badge read returns `badge: null` with `ok: true`; with it off, `my_badge_count` isn't called.
  - **Handover (`PushDeviceCheck`):** `mounted on /portal/forum/x with a live subscription whose touch returns owned: false, it calls forgetPushDevice with the endpoint and keys and unsubscribes`; `owned: true only touches`; `nothing happens with the feature off`; `guard: savePushSubscription is never called on mount, only after a click`; `owned: true only touches`.
  - **`usePushDevice` and `PushOptInCard`:**
    - `guard: rendering never calls Notification.requestPermission or pushManager.subscribe`;
    - clicking "Turn on alerts" calls `requestPermission`, then `subscribe` with `userVisibleOnly: true` and the converted key, then `savePushSubscription`;
    - permission denied shows the denied help and calls nothing else;
    - "Not now" hides it, and a re-render within 30 days stays hidden;
    - the Safari-tab iPhone context renders the guide;
    - a subscribed device never sees the card.
  - **`PushSettingsSection`:** each state renders its copy; the admin switch is absent for non-super-admins; toggling calls `setPushPref` with the right category; "Remove" calls `removePushDevice`; "Send me a test" shows "Sent. It should arrive in a few seconds." on success and the 54000 copy at the limit; the quiet-hours line is present.
  - **`BadgeSync`:** applies on mount and on visibility; does nothing when disabled.
  - **Sign-out:** `signOut` with a valid endpoint and keys calls `forget_push_endpoint(endpoint, p256dh, auth)` before `auth.signOut`; `SignOutButton` fills all three hidden fields; with a bad or missing one it skips the RPC and still signs out; an RPC failure still signs out.
  - **Idle sign-out:** `guard: the sign-in page renders no component that unsubscribes`.
  - **Previews:** every new preview state renders without calling an action (add them to `preview-forms.test.tsx`), and the preview pages call `notFound()` in production.
- [ ] **Step 2:** Run the new tests. Expected: FAIL.
- [ ] **Step 3:** Implement with `ui.tsx` primitives and brand colours only. Motion only on `transform` and `opacity`, respecting `prefers-reduced-motion`.
- [ ] **Step 4:** Run `npm test`, `npx tsc --noEmit`, and the overflow suite with the new preview routes added to `e2e/overflow.spec.ts`. Expected: PASS, 0 overflow, every tap target 44 px or more.
- [ ] **Step 5:** Commit `feat(portal): alerts opt-in, account settings, home-screen guide and badge sync`.

### Task 8: Privacy, policy, data rules and checklists

**Files:**
- Modify:
  - `src/app/privacy/page.tsx` + `page.test.tsx`;
  - `docs/portal/ACCESS-POLICY-DRAFT.md`;
  - `docs/security/SECURITY-PLAN.md` (confirm Task 1's rows, the Secrets row included, still match the code and fix any drift);
  - `.env.example` (add `NEXT_PUBLIC_VAPID_PUBLIC_KEY=`, `VAPID_PRIVATE_KEY=`, `VAPID_SUBJECT=mailto:admin@kclcministries.org` (not a secret), `PORTAL_PUSH_ENABLED=` with a comment; never copy a key value);
  - `docs/portal/LAUNCH-CHECKLIST.md` (the env names, the two pg_cron jobs, the Vercel Cron entry, the real-device checks, and the Rollback steps from the spec).
- Not here: `docs/security/LAUNCH-SIGNOFF.md` lives on the `docs/launch-signoff` branch, not `main`. Its Gate 2 update for alerts is made on that branch in Task 10.
  - `scripts/types-header.txt` (a note that `push_outbox` and the drain RPCs are service-role only).

**Interfaces:**
- Produces the spec's three privacy lines (the staff portal paragraph, the processors list, the retention list) and the access-policy line, verbatim.

- [ ] **Step 1:** Add the failing assertions for the three privacy lines.
- [ ] **Step 2:** Run `npx vitest run src/app/privacy`. Expected: FAIL.
- [ ] **Step 3:** Edit the page and the docs.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `docs(portal): alerts privacy notice, access policy and launch checklist`.

### Task 9: Reviews, Design Office and verification (controller)

- [ ] **Step 1: Full checks.**
  - Run `npx tsc --noEmit`, `npm test`, `npm run lint` (report against the Task 0 baseline) and `npm run build`.
  - Run the Playwright `overflow` and `push` projects on a free port.
  - Expected: PASS, 0 overflow, the worker registered with scope `/portal`, no CSP violations.
- [ ] **Step 2: Code review.** Dispatch `code-reviewer` on `git diff origin/main...HEAD`. Fix every CRITICAL and HIGH finding, and MEDIUM where cheap. Re-run Step 1.
- [ ] **Step 3: Security review.** Dispatch `security-reviewer` with Review Focus items 1 to 8, both migrations, the drain route, the subscribe action and the worker. In PGlite and unit tests it must:
  - try saving endpoints on `127.0.0.1`, `localhost`, `169.254.169.254`, a look-alike host and a userinfo URL (`https://fcm.googleapis.com@evil.com/`);
  - call the route with no secret, with `CRON_SECRET`, and with a near-miss secret;
  - suspend a recipient between queue and claim;
  - confirm no payload, log line or outbox column can carry a title, name or body.

  Fix the findings, then re-run Step 1.
- [ ] **Step 4: Design Office round** (`corex-creative-council`, "The Design Office"). Capture from the dev previews (`PORTAL_PREVIEW_FIXTURES=1`, `PORTAL_PUSH_ENABLED=true`) at 390 and 1440 px:
  - the home opt-in card (ready and lost) and the home guide;
  - the Account Alerts section in every state: ready, subscribed (switches, devices, test), denied, guide, needs update, unsupported;
  - the Add to Home Screen guide on its own at 390 px;
  - a mock lock-screen card for each notification's title and body.

  Then:
  - run the stranded-word and overflow machine check first;
  - run the Idea and Campaign head on the opt-in card and the guide, and the screen standards checklist on the Account section;
  - run the behuman pass on every string, notification wording included;
  - fix to SHIP;
  - stamp `kclc/LEDGER.md` with `Design Office: SHIP`.
- [ ] **Step 5: Verifier pass (code and evidence).** Dispatch `verifier` to check each spec goal and anti-goal against the code and test evidence. The end-to-end walk-through needs the migrations on a real database, so it runs in Task 10 Step 3, after the migrations are pushed.
- [ ] **Step 6:** Commit the fixes. Don't push or merge. Report to Dwayne.

### Task 10: Rollout (only after Dwayne approves)

**Files:** none (operations). Each step waits for Dwayne's explicit go-ahead; no agent message counts as approval.

- [ ] **Step 1:** Confirm `20261223000100_portal_staff_birthdays.sql` is live in the Canada Central project: `npx supabase migration list`.
- [ ] **Step 2:** With Dwayne's approval, push `20261224000100_portal_push_core.sql` and `20261224000200_portal_push_outbox.sql` (`npx supabase db push`). Verify in the SQL editor and record the results (hard pre-merge gate):
  - `select jobname, schedule from cron.job where jobname like 'portal-push-%';` returns `portal-push-birthdays` and `portal-push-prune` only;
  - `select has_table_privilege('authenticated', 'public.push_outbox', 'select');` is `false`;
  - the full catalog query: `select p.proname, has_function_privilege('anon', p.oid, 'execute'), has_function_privilege('authenticated', p.oid, 'execute') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'portal' and p.proname ~ '(push|badge)';` Expected: exactly `save_push_subscription`, `forget_push_endpoint`, `touch_push_subscription`, `queue_test_push`, `my_badge_count` and `set_push_pref` true for `authenticated`, and none true for `anon`. Record the full output in `kclc/LEDGER.md`;
  - `select has_column_privilege('authenticated', 'public.push_subscriptions', 'endpoint', 'select');` is `false`.
- [ ] **Step 3: Verifier walk-through against the hosted database.** The feature is still off in production. Dispatch `verifier` to run `next dev` locally (free port, `lsof` first) pointed at the hosted project, with `PORTAL_PUSH_ENABLED=true` and a VAPID pair generated for that session only (never committed, never written to a `.env` file in the repo). It turns on alerts in desktop Chrome with Dwayne's test account, sends a test, sees the notification, checks the badge on the installed app, hits `GET /api/portal/push/drain` locally with the cron bearer to prove a row queued with no nudge is delivered by the sweep alone, then taps Sign out and confirms the subscription row is gone. Prove the server with `curl -s -o /dev/null -w "%{http_code}"`. Delete the session's subscription and outbox rows afterwards.
- [ ] **Step 4:** Dwayne, or the agent with his approval and without reading values back, generates the production VAPID pair once (`npx web-push generate-vapid-keys`). Values go to Vercel and the `09_Command_Center/.env` register per the key-filing rule. Set `VAPID_SUBJECT=mailto:admin@kclcministries.org` in Vercel. `CRON_SECRET` already exists; no other secret is needed.
- [ ] **Step 5:** With `PORTAL_PUSH_ENABLED` unset in production, merge `feat/portal-notifications` to `main` (`git remote -v` first) and let Vercel deploy. Check the deployment is Ready and the Vercel Cron list shows `/api/portal/push/drain` every minute. Then:
  - `curl -s -o /dev/null -w "%{http_code}" https://kclcministries.org/portal-sw.js` returns 200;
  - `curl -sI https://kclcministries.org/portal-sw.js` shows `no-store` and the worker CSP;
  - `curl -s -o /dev/null -w "%{http_code}" https://kclcministries.org/api/portal/push/drain` returns 401;
  - the Vercel function logs show the per-minute calls returning 200.
- [ ] **Step 6:** Turn on `PORTAL_PUSH_ENABLED=true` for Dwayne's test (a preview deployment, or production with his approval). Real-device checks, recorded in `kclc/LEDGER.md`:
  - an iPhone on iOS 18 and one on iOS 26, Home Screen app: turn on, test alert, lock-screen wording, badge number, the tap opens the right page, the badge drops after reading;
  - the same iPhone in a Safari tab shows the guide;
  - Android Chrome: alert and dot;
  - the desktop Chrome installed app: alert and number;
  - tap Sign out on one device: no more alerts there;
  - idle sign-out (or a fresh sign-in by the same person after one): alerts continue;
  - handover: a second account signs in on the same device and opens the portal; the first account stops getting alerts there, and the second sees "Turn on alerts" and gets nothing until it taps;
  - overnight: an update posted after 21:00 arrives on the first sweep after 07:00 with no nudge involved.
- [ ] **Step 7:** With Dwayne's go-ahead, leave it on in production. Update `docs/security/LAUNCH-SIGNOFF.md` (Gate 2) for the new feature on the `docs/launch-signoff` branch (it isn't on `main`), and record the go-live in `kclc/LEDGER.md`.

### Rollback (any time, each step independent)
1. Unset `PORTAL_PUSH_ENABLED` in Vercel and redeploy. The UI disappears and the sweep marks due rows `skipped`. This alone stops every alert.
2. Remove the `/api/portal/push/drain` entry from `vercel.json` and deploy.
3. In the SQL editor: `select cron.unschedule('portal-push-birthdays'); select cron.unschedule('portal-push-prune');`.
4. Drop the six source triggers (posts, forum_replies, events, plan_comments, ministry_plans, profiles sign-up) so writes stop queuing rows; for a permanent removal, do it in a forward migration. The tables can stay.
5. If the feature is abandoned: a later migration drops the three tables and the two enums, and `public/portal-sw.js` is replaced by a worker that calls `self.registration.unregister()`.
