# Portal alerts and the app-icon badge: design

December 16, 2026. Status: revised after critic review (REVISE, round 1); Dwayne's answers to the three open questions folded in the same day. Dwayne approved the proposal ("everything looks good") and the coordinator set the binding decisions below.

Research: `10_Active_Clients/kclc/research/2026-12-16-portal-push-notifications.md` (architecture in section 8, files in 8.5). Proposal: "KCLC Staff app: alerts and badge numbers" (December 16, 2026).

## Intent
Staff only learn something happened in the portal when they open it or read an email. This feature lets the installed KCLC Staff app buzz a phone and carry a number on its icon, the way a real app does. Each alert is something a person would want to act on: their event was decided, someone answered them, a new update went out. Nothing sensitive ever shows on a lock screen, and a phone that changes hands stops getting the last person's alerts.

## Decisions
**Binding (Dwayne's approval plus the coordinator's brief, December 16, 2026)**
- **Six alerts, each a per-person switch:**

  | Alert | Category key | Default |
  |---|---|---|
  | A new update or announcement | `updates` | On |
  | A reply in a forum thread I started or replied in | `forum_replies` | On |
  | My event was approved or declined | `event_decisions` | On |
  | A comment or review on my ministry's plan | `plan_reviews` | On |
  | A new staff sign-up is waiting (admins only) | `admin_signups` | On for admins |
  | Staff birthdays | `birthdays` | Off. Only people who shared their birthday are ever announced |

- **Quiet hours:** 9 p.m. to 7 a.m. America/Toronto every night, plus Sunday 9 a.m. to 1 p.m. Alerts raised in a quiet window are held and sent when it ends. The Sunday window is one constant.
- **The badge** is the count of everything new to me across updates, the calendar and the forum. It extends the existing `section_visits` and `loadUnread` logic. Display caps at 99. It's re-set when the app opens and after `mark_seen`, and every push carries a fresh total.
- **Lock-screen text is generic, never content.** No titles, names, bodies, reasons or comment text. Every push shows a notification, because iOS revokes permission after a silent push.
- **Devices:** iOS 16.4 is the floor. iPhone users in a Safari tab see an Add to Home Screen guide. Permission is only ever asked from a tap, never on page load.
- **Announcement emails are unchanged.** Push doesn't suppress or alter any email.
- **Sign-out and offboarding** delete that device's or that person's subscriptions. Approved staff only, never volunteers.
- **Plumbing:**
  - a service worker at `/portal-sw.js`, scoped `/portal`, with no fetch handler and no caching;
  - `worker-src 'self'` added to the portal CSP;
  - `web-push` 4.x on the Node runtime;
  - an outbox table filled by database triggers, drained by a route behind the cron-auth guard (`isCronAuthorized`, `CRON_SECRET`), nudged by the server actions that cause events, with a sweep every minute. The coordinator changed the sweep from pg_cron plus pg_net to **Vercel Cron** after the critic review (the project is on Pro), so there's no pg_net, no Vault and no second secret;
  - RLS on every new table, following `section_visits`;
  - Zod at every boundary;
  - VAPID keys in env (names only in docs).

**Decided by the planner from the inputs (flagged for Dwayne's awareness)**
- **Birthday alerts carry no names.** The binding rule says lock-screen text is never content. A name is personal, so the alert says "A staff birthday today" (or "3 staff birthdays today") and the portal home shows who. Nobody gets an alert about their own birthday.
- **Admin sign-up alerts go to the same people the sign-up email goes to:** approved super admins, the only role that can approve (`src/lib/portal/auth/notify-admins.ts`).
- **"My event"** means the event's `created_by` or `owner_id`, deduplicated, never the person who made the decision.
- **"My ministry plan"** means every approved member of that ministry (leads and team), never the commenter or the reviewer who acted. Review means the plan was marked Final or reopened. Leads only was the alternative.
- **Forum reply alerts** go to the thread's author and every earlier replier. There's no per-thread mute in v1; the `forum_replies` switch is all or nothing.
- **The birthdays switch** is open to every approved person, and only birthdays that were shared are ever counted. (The binding phrase "only for people sharing their birthday" could also mean reciprocity; that reading wasn't built.)
- **"Reset on open"** means the icon is set to the current "What's new" count when the app opens, which falls to zero as sections are read. It isn't cleared outright.
- **The badge stays exactly "everything new across updates, calendar and forum".** Replies, event decisions and plan comments aren't in that count, so one of those alerts can arrive with an unchanged number. Accepted.
- **"Send me a test" skips quiet hours.** The person just tapped it; holding it until 7 a.m. would look broken. It's limited to three an hour.
- **A kill switch, `PORTAL_PUSH_ENABLED`,** keeps the UI hidden and the drain from sending until real-device testing passes, the same pattern as `PORTAL_DIGEST_ENABLED`. While it's off, the drain marks due rows `skipped`, so nothing piles up and floods out when it's turned on.
- **Push endpoints are limited to the four real push services** (Apple, Google FCM, Mozilla, Microsoft WNS), so a staff account can't make the server post to an arbitrary URL.
- **Idle sign-out keeps alerts (Dwayne, December 16, 2026).** Staff don't share devices as a rule. Shared (12-hour idle) is the default session mode (`src/lib/portal/access.ts`, `SignInForm.tsx`, `auth/confirm/route.ts`), so idle sign-out must not end alerts or they'd die daily. The residual risk stays in the threat map.
- **Handover never auto-subscribes (coordinator ruling).** When someone else opens the portal on a subscribed device, the previous owner's row is deleted and the device unsubscribes locally; the new person gets "Turn on alerts" and opts in with a tap.

## Goals
- A staff member on iPhone (Home Screen app, iOS 16.4+), Android, Mac or Windows can turn alerts on with one tap and receives the six kinds they leave switched on.
- The icon number matches the portal's own "What's new" count within one page load or one push.
- No alert reaches a person who isn't approved at send time, and none reaches a device after its owner taps Sign out or is offboarded.
- Alerts raised overnight or during Sunday service arrive when the quiet window ends, not lost and not early.
- A failed send is retried; a dead subscription is removed; nothing is lost when a function times out.

## Non-goals
- No alerts for new forum threads or new calendar events. The badge covers them.
- No email changes, and no suppression of emails for people with alerts on.
- No offline mode, no caching, no fetch handler.
- No Declarative Web Push in this release (a later spike, research 8.6).
- No per-ministry or per-thread mute.
- No push to pending, declined or suspended people, and no accounts for volunteers.

## Anti-goals (a failure even if it works)
- Any post title, reply text, event title, decline reason, plan comment, person's name or prayer detail on a lock screen.
- A silent push, which gets the app's permission revoked on iOS.
- A permission prompt on page load.
- A shared iPad still buzzing for the person who tapped Sign out, or for the previous owner after someone else turned alerts on from it.
- Alerts dying every day because idle sign-out unsubscribed the device.
- A cached authenticated page served by the worker.
- The drain route callable without its secret, or the server posting to a URL that isn't a push service.
- An alert sent at 2 a.m. or during Sunday service.

## Platforms

| Device | Alert | Icon number | What the person sees in the portal |
|---|---|---|---|
| iPhone or iPad, Home Screen app, iOS 16.4+ | Yes | Yes | "Turn on alerts" button |
| iPhone or iPad, Safari tab, iOS 16.4+ | No | No | The Add to Home Screen guide |
| iPhone or iPad below iOS 16.4 | No | No | "Alerts need iOS 16.4 or later. You'll keep getting email." |
| Android Chrome (tab or installed) | Yes | Dot only, set by Android | "Turn on alerts" button |
| Mac or Windows, installed app or browser | Yes | Number on installed apps | "Turn on alerts" button |
| Anything without Push API support | No | No | "This browser can't show alerts." |

Detection is a pure function of the user agent, `display-mode: standalone`, `navigator.standalone`, and the presence of `serviceWorker`, `PushManager` and `Notification`. Feature detection wins over the user agent wherever they disagree.

## Data design
Two migrations, local and PGlite-tested until rollout:
- `supabase/migrations/20261224000100_portal_push_core.sql`: subscriptions, preferences, the badge count, the person-facing RPCs, and the status trigger.
- `supabase/migrations/20261224000200_portal_push_outbox.sql`: the outbox, the source triggers, the drain RPCs, birthday queueing, pruning, and the pg_cron schedule for birthdays and pruning (pg_cron is already in use; the per-minute sweep is Vercel Cron).

**Grants, checked by catalog.** Of the functions these migrations add to `portal`, only six are executable by `authenticated` (never `anon`): `save_push_subscription`, `forget_push_endpoint`, `touch_push_subscription`, `queue_test_push`, `my_badge_count` and `set_push_pref`. Everything else (`badge_counts`, `push_pref_on`, `enqueue_push`, `queue_birthday_pushes`, `push_due`, `claim_push_batch`, `finish_push`, `skip_due_push`, `prune_push`, the trigger functions) is `service_role` only or has no execute grant. A PGlite test reads `pg_proc` for every `portal` function whose name matches `(push|badge)` and checks `has_function_privilege` for `anon` and `authenticated`, rather than trusting a hand list. Trigger functions get `revoke all ... from public`, so they report false too. Task 10 runs the same query on the hosted database and records the output. The three tables get explicit `grant select, insert, update, delete ... to service_role`.

**`public.push_subscriptions`** (one row per device):

| Column | Rule |
|---|---|
| `id uuid` | Primary key |
| `profile_id uuid` | FK `profiles` on delete cascade |
| `endpoint text` | Unique. `https://`, at most 1,000 characters, host one of `fcm.googleapis.com`, `*.push.apple.com`, `updates.push.services.mozilla.com`, `*.notify.windows.com` |
| `p256dh text` | base64url, 80 to 100 characters |
| `auth text` | base64url, 16 to 32 characters |
| `device_label text` | One of `iPhone`, `iPad`, `Android`, `Mac`, `Windows`, `Other`, derived on the server from the user agent. The raw user agent is never stored |
| `created_at`, `last_seen_at`, `last_success_at`, `last_failure_at` | `timestamptz` |
| `failure_count smallint` | Default 0 |

- RLS on, with the restrictive MFA gate (`portal.mfa_satisfied()`) and own-row `select` and `delete` for approved people.
- `authenticated` gets a column-scoped `select (id, profile_id, device_label, created_at, last_seen_at, last_success_at)` and `delete`, so the endpoint and keys can never be read through PostgREST. No insert or update grant: writes go through `portal.save_push_subscription`, because a device that changes hands must replace the old owner's row, which own-row RLS can't do.
- At most 10 devices per person (23514 beyond that).

**`public.push_prefs`** (one row per person, absent means defaults):
- `profile_id uuid` primary key, FK `profiles` on delete cascade;
- booleans `updates`, `forum_replies`, `event_decisions`, `plan_reviews`, `admin_signups` (default true) and `birthdays` (default false);
- `updated_at timestamptz`.
- RLS on, MFA gate, own-row `select`, `insert` and `update` for approved people. Column grants: `insert (profile_id, updates, forum_replies, event_decisions, plan_reviews, admin_signups, birthdays)` and `update (updates, forum_replies, event_decisions, plan_reviews, admin_signups, birthdays)`.
- **Writes go through `portal.set_push_pref(p_category public.push_category, p_on boolean)`**, security invoker, so RLS and the column grants still apply. A PostgREST upsert would fail: its `on conflict do update` touches `profile_id`, which has no update grant (42501). The RPC runs `insert into public.push_prefs (profile_id, <column>) values (auth.uid(), p_on) on conflict (profile_id) do update set <column> = excluded.<column>` for the one column `p_category` names (a `case` over the six categories, 22023 for `test`). A PGlite test runs the exact statement as a staff member.

**`public.push_outbox`** (one row per person per event):

| Column | Rule |
|---|---|
| `id uuid` | Primary key |
| `profile_id uuid` | FK `profiles` on delete cascade |
| `category public.push_category` | Enum: the six keys plus `test` |
| `variant text` | `new`, `approved`, `declined`, `comment`, `final` or `reopened` |
| `ref_id uuid` | The source row for the deep link (post, thread, event, ministry); null for sign-ups, birthdays and tests |
| `item_count smallint` | Birthdays only, 1 to 99 |
| `dedupe_key text` | At most 120 characters, unique with `profile_id`, so a retried trigger or a second birthday run queues nothing twice |
| `status public.push_outbox_status` | `queued`, `sending`, `sent`, `skipped` or `dead` |
| `attempts smallint`, `send_after`, `claimed_at`, `sent_at`, `created_at` | Bookkeeping |
| `last_status smallint` | The last HTTP status only, never a response body |

- RLS on, the MFA gate, no policies for `authenticated`, and no grants to `anon` or `authenticated`. Only the definer RPCs and the service role (explicit grants) touch it.
- The outbox stores no text at all. Wording comes from a fixed table in the app (below), so a database row can't smuggle content onto a lock screen.

**Who gets queued.** One definer helper, `portal.enqueue_push(p_recipients uuid[], p_category, p_variant, p_ref uuid, p_count smallint, p_dedupe text)`, inserts a row for each recipient who:
- is `approved`;
- has at least one subscription;
- has that category on (from `push_prefs`, or the default when there's no row);
- isn't the person who caused the event (callers pass the actor; the helper drops them);
- for `admin_signups`, is a `super_admin`.

`on conflict (profile_id, dedupe_key) do nothing`.

**Source triggers** (after-row, definer, each calls `enqueue_push`):

| Source | Fires when | Recipients | Variant | Dedupe key |
|---|---|---|---|---|
| `posts` insert | always | every approved person (posts are visible to all approved staff) except the author | `new` | `post:<id>` |
| `forum_replies` insert | the thread isn't removed | the thread's author plus authors of earlier, not-removed replies, except the replier | `new` | `reply:<id>` |
| `events` update of `status` | `proposed` becomes `confirmed` or `declined` | `created_by` and `owner_id`, except `auth.uid()` and `approved_by` | `approved` or `declined` | `event:<id>:<status>:<epoch of approved_at, or now() when null>`, so an event sent back to proposed and decided again alerts again |
| `plan_comments` insert | always (comments and offline notes, replies included) | approved members of the comment's ministry, except the author | `comment` | `plan-comment:<id>` |
| `ministry_plans` update of `status` | becomes `final`, or leaves `final` (reopened) | approved members of that ministry, except `auth.uid()` | `final` or `reopened` | `plan:<ministry>:<status>:<finalized_at or now>` |
| `profiles` update of `email_confirmed` | becomes true while `status = 'pending'` | approved super admins | `new` | `signup:<profile id>` |
| pg_cron, hourly | the Toronto hour is 9 | approved people with `birthdays` on, when at least one other approved person's celebration date is today (Feb 29 rule from `src/lib/portal/birthdays/dates.ts`, repeated in SQL) | `new`, with `item_count` | `birthday:<Toronto date>` |

The triggers never block the source write. Each wraps its body in `begin ... exception when others then raise warning ...; end`, so a push bug can't stop someone posting.

**The status trigger.** `portal.drop_push_on_status_change()`, after update of `status` on `profiles`: when the new status is `suspended` or `declined`, it deletes that person's subscriptions and their `queued` and `sending` outbox rows. This covers `portal.offboard_person`, which suspends, and any direct status change. Deleting the profile cascades.

## The badge
**One count, in SQL.** `portal.badge_counts(p_profiles uuid[]) returns table (profile_id uuid, badge int)`, definer, `service_role` only. For each approved recipient it adds:
- `posts` created after the `updates` visit, by someone else (a null author counts as someone else);
- `events` created after the `calendar` visit, by someone else, not `declined`, and not `leadership` visibility unless the recipient's `church_role` is `super_admin`, `admin` or `leadership`;
- `forum_threads` created after the `forum` visit, by someone else, not removed.

A section with no visit row looks back 14 days, the same as `FIRST_VISIT_LOOKBACK_MS` in `src/lib/portal/seen/sections.ts`. These are exactly the filters in `newItems` (`src/lib/portal/seen/load.ts`) under the recipient's RLS. A PGlite parity test holds them together.

`portal.my_badge_count() returns int`, definer, for `authenticated`: approved and `mfa_satisfied()` or 42501, then `badge_counts(array[auth.uid()])`.

**In the app.**
- `loadBadgeCount()` in `src/lib/portal/seen/load.ts` calls `my_badge_count`; it fails quiet to `null`.
- `markSeen` and `markAllSeen` return `{ ok, badge: number | null }`. The badge is read after the stamp only when `pushEnabled()`; otherwise it's null and no extra query runs.
- A client helper, `applyBadge(n)`, calls `navigator.setAppBadge(Math.min(n, 99))` when `n > 0`, `clearAppBadge()` when `n === 0`, and nothing when `n` is null or the API is missing. It never throws.
- `BadgeSync` (in the portal shell) applies the count on mount and on every `visibilitychange` to visible. `MarkSeen` applies the count its action returns.
- Every push payload carries `badge`, and the worker applies it the same way.
- Tapping Sign out clears the badge.

## Wording and deep links
`src/lib/portal/push/payload.ts` builds every payload from `(category, variant, refId, itemCount, badge)` and nothing else. There's no parameter that could carry text from the database.

| Category, variant | Title | Body | Opens | TTL | Urgency | Topic |
|---|---|---|---|---|---|---|
| `updates`, `new` | New update in KCLC Staff | Open the app to read it. | `/portal/updates#post-<id>` | 1 day | normal | `updates` |
| `forum_replies`, `new` | New reply in a thread you're in | Open the app to read it. | `/portal/forum/<thread id>` | 1 day | normal | `forum` |
| `event_decisions`, `approved` | Your event was approved | Open the app for the details. | `/portal/calendar/<id>` | 1 day | normal | none |
| `event_decisions`, `declined` | Your event needs a look | Open the app for the details. | `/portal/calendar/<id>` | 1 day | normal | none |
| `plan_reviews`, `comment` | New comment on your ministry plan | Open the app to read it. | `/portal/plans/<ministry id>` | 1 day | normal | none |
| `plan_reviews`, `final` | Your ministry plan was marked final | Open the app for the details. | `/portal/plans/<ministry id>` | 1 day | normal | none |
| `plan_reviews`, `reopened` | Your ministry plan was reopened | Open the app for the details. | `/portal/plans/<ministry id>` | 1 day | normal | none |
| `admin_signups`, `new` | A new staff sign-up is waiting | Open the app to review it. | `/portal/admin/people` | 1 day | normal | `signups` |
| `birthdays`, `new` | A staff birthday today, or "<n> staff birthdays today" | Open the app to send your wishes. | `/portal` | 12 hours | low | `birthdays` |
| `test`, `new` | Alerts are on | This is the test you asked for. | `/portal/account#alerts` | 10 minutes | normal | none |

- Payload JSON: `{ v: 1, title, body, url, badge, tag }`. `tag` is `<category>:<link id>` (for example `forum_replies:<thread id>`), so a newer alert about the same thing replaces the older one and alerts about different things never silently replace each other. `birthdays`, `test` and `admin_signups` keep the fixed tags `birthdays`, `test` and `admin_signups` (sign-up alerts carry no link id worth splitting on). An earlier draft said the tag "groups" alerts; it doesn't, a shared tag replaces.
- The forum thread id comes from the reply's `thread_id`, looked up in the claim RPC, never from text.
- The copy above goes through the behuman pass and the Design Office round with the rest of the UI. Any change keeps it generic.

## Quiet hours
`src/lib/portal/push/quiet-hours.ts` holds the only copy of the rules:
- `NIGHT_QUIET = { startHour: 21, endHour: 7 }`;
- `SUNDAY_SERVICE_QUIET = { weekday: 0, startHour: 9, endHour: 13 }` (the single Sunday constant);
- `quietUntil(now: Date): Date | null` returns when the current quiet window ends in Toronto time, or null when it isn't quiet. It handles back-to-back windows and both DST changes (for example Sunday March 14, 2027, when 2 a.m. doesn't exist);
- `describeQuietHours()` writes the Account page line from the constants, so the copy can't drift.

The drain applies it inside the claim. It passes `p_quiet_until` (the result of `quietUntil(now)`, or null) to `portal.claim_push_batch`, and in the same statement every due non-`test` row moves to `send_after = p_quiet_until` instead of being claimed. There's no separate hold call, so nothing can slip out between a hold and a claim. The per-minute sweep's cheap `portal.push_due()` check then sees nothing due overnight, and the held rows go out on the first sweep after 7 a.m. (or 1 p.m. on Sunday), with no action needed to nudge them.


## Sending
- **Library:** `web-push` 4.0.0, pinned exactly, on the Node runtime only (`export const runtime = "nodejs"` on the route; server actions are Node by default). 4.0.0 is ESM and ships no type declarations, so expect to write `src/types/web-push.d.ts` declaring only `setVapidDetails`, `sendNotification` and `WebPushError`, copied from the README. Its `timeout` option is a socket idle timeout, not a total deadline, so the drain also wraps each send in its own 10-second total limit.
- **`src/lib/portal/push/send.ts`:** sets VAPID details once from env, sends one payload to one subscription with that category's TTL, urgency and topic, and maps the result to:
  - `delivered` (201);
  - `gone` (404, 410): the subscription is deleted;
  - `retry` (429, 5xx, timeout, network);
  - `device_failed` (403 from `fcm.googleapis.com`, which FCM returns when a subscription was made with a different key): counted against that device, which is deleted after five failures with no success since;
  - `config` (400, and 403 from any other service, such as Apple's `BadJwtToken`): logged as a configuration fault, never held against the device;
  - `too_big` (413).
- **`src/lib/portal/push/drain.ts`, `drainPushOutbox({ now, budgetMs })`:**
  1. When `PORTAL_PUSH_ENABLED` isn't "true", calls `portal.skip_due_push()`, which marks every due `queued` row `skipped`, and stops. Nothing piles up to flood out when the switch is turned on. When the VAPID values are missing, it logs and stops without skipping (a configuration fault shouldn't lose alerts).
  2. Calls `portal.claim_push_batch(50, p_quiet_until)`, which in one statement:
     - moves due non-`test` rows to `send_after = p_quiet_until` when that isn't null (quiet hours);
     - marks `skipped` any due row whose recipient is no longer approved (or no longer a super admin, for sign-ups) or whose source row is gone or removed;
     - reclaims `sending` rows claimed more than five minutes ago;
     - locks due `queued` rows with `for update skip locked`, sets them `sending`, adds one attempt;
     - returns each row with its recipient's subscriptions, the badge from `badge_counts`, and the forum thread id where needed.
  3. Sends with at most six in flight.
  4. Calls `portal.finish_push(p_results jsonb)`:
     - the row is `sent` if any device took it;
     - otherwise `queued` again with `send_after = now() + 2^attempts minutes` on `retry` while attempts are under 5, else `dead`;
     - each device gets `last_success_at`, or `failure_count + 1` and `last_failure_at`;
     - `gone` deletes that subscription, and so does a fifth `device_failed` with no success since. Every subscription delete or update is constrained to `profile_id` = that outbox row's recipient, so a bad result can't touch anyone else's device.
  5. Loops until nothing is due or about 20 seconds have passed.
- **The route,** `src/app/api/portal/push/drain/route.ts`, `GET` (Vercel Cron calls GET): `isCronAuthorized(request)` (`CRON_SECRET`, as the digest and storage-sweep routes use) or 401. It first calls the cheap `portal.push_due()` (one `exists` query: a due `queued` row or a stale `sending` row) and returns `{ due: false }` at once when there's nothing to do; otherwise it runs `drainPushOutbox` and returns counts only. It's added to the proxy's exempt routes next to the digest and storage-sweep routes.
- **The sweep:** Vercel Cron, `{ "path": "/api/portal/push/drain", "schedule": "* * * * *" }` in `vercel.json` (the project is on Pro, which the hourly storage sweep already needs). A row queued with no nudge at all, for example by a pg_cron job or a direct SQL write, is delivered by the sweep alone, and overnight rows held until 07:00 go out on the first sweep after 07:00.
- **Nudges:** the actions that cause events call `after(() => drainPushOutbox(...))` from `next/server` once their write succeeds: `createPost`, `createReply`, `approveEvent`, `declineEvent`, `addPlanComment`, `finalizePlan`, `reopenPlan`, the sign-up confirm route, and `sendTestPush`. A nudge failure is logged and never affects the action's result. Nudges only make alerts faster; the sweep is what guarantees them.
- **Birthdays:** pg_cron job `portal-push-birthdays`, `0 * * * *`, runs `portal.queue_birthday_pushes()` (`service_role` only), which acts only when the Toronto hour is 9. Running hourly keeps 9 a.m. right through DST without two schedules. On Sundays the alerts are queued at 9 and held until 1 p.m. by quiet hours.
- **Pruning:** pg_cron job `portal-push-prune`, daily at 08:30 UTC, runs `portal.prune_push()`. It deletes outbox rows older than 30 days and subscriptions where `greatest(last_seen_at, coalesce(last_success_at, last_seen_at))` is more than 60 days old (iOS can drop a subscription without telling anyone, and Apple sometimes returns 201 for a stale endpoint).

## The service worker
`public/portal-sw.js`, plain JavaScript, no imports, no build step.
- `push`: parse the JSON safely. On any problem, fall back to `{ title: "KCLC Staff", body: "Open the app to see what's new.", url: "/portal", tag: "portal" }`. Always call `self.registration.showNotification` inside `event.waitUntil`, with `icon` `/staff-app/icon-192.png` (the manifest's 192 icon), `badge` `/staff-app/badge-96.png` (a new 96 by 96 px monochrome, transparent-background mark, which Android draws in the status bar), `tag`, and `data.url`. Apply `badge` through `self.navigator.setAppBadge` when present. Never return before showing.
- `notificationclick`: close it. `safeUrl` accepts `data.url` only when it resolves to the worker's own origin and its `pathname` is exactly `/portal` or starts with `/portal/` (so `/portalx` and `/portal-sw.js` are refused); anything else becomes `/portal`. Focus an open portal window and call `navigate(url).catch(() => clients.openWindow(url))`; with no open window, `clients.openWindow(url)`.
- `install` calls `skipWaiting()`, `activate` calls `clients.claim()`. There's no `fetch` listener and no Cache API use anywhere in the file.
- `pushsubscriptionchange` isn't relied on (WebKit doesn't fire it). The page re-checks on open instead.

**Registration.** `RegisterWorker`, a client component, calls `navigator.serviceWorker.register("/portal-sw.js", { scope: "/portal", updateViaCache: "none" })` on mount. Registering asks nothing of the person. The scope is `/portal`, not `/portal/`, because scope matching is a string prefix and the start URL is `/portal`.

**One mount point.** `src/app/portal/layout.tsx` reads `pushEnabled()` on the server and passes it to `PortalFrame`. `PortalFrame` (`src/components/portal/PortalFrame.tsx`) mounts `RegisterWorker` and `BadgeSync` beside the shell, only when it renders the signed-in shell (the preview routes render it too, which the Playwright check uses). Nothing else mounts them.

**Headers and CSP** (`src/lib/portal/security-headers.ts`):
- `portalContentSecurityPolicy` gains `worker-src 'self'`.
- `PUBLIC_PATHS` stops matching `/portal-sw.js`, and a dedicated rule for it sets `Content-Type: application/javascript; charset=utf-8`, `Cache-Control: no-cache, no-store, must-revalidate` and `Content-Security-Policy: default-src 'self'; script-src 'self'`. The worker runs under its own response's CSP, not the page's.
- The file sits at the site root so `src/proxy.ts` never gates it (the matcher covers `/portal/:path*` only), and updates never hit a sign-in redirect.

## Turning alerts on
**Where:** a card on the portal home ("Get alerts on your phone") and an "Alerts" section on My account (`#alerts`). Both are hidden unless `PORTAL_PUSH_ENABLED` is "true".

**States** (from `detectPushContext` plus the live subscription):

| State | Card on home | Account section |
|---|---|---|
| `ios-add-to-home-screen` | The three-step guide | The same guide |
| `ios-needs-update` | Hidden | "Alerts need iOS 16.4 or later. You'll keep getting email." |
| `unsupported` | Hidden | "This browser can't show alerts." |
| `ready` | "Turn on alerts" button | The same button |
| `denied` | Hidden | How to allow alerts again (iOS: Settings > Notifications > KCLC Staff; others: the site settings) |
| `lost` (this device opted in before but its subscription is gone) | "Turn alerts back on" button | The same button |
| `subscribed` | Hidden | Category switches, "Send me a test", this person's devices with "Remove", and "Turn off on this device" |

- The home card can be dismissed for 30 days (`localStorage`), and never shows on a device that's already subscribed.
- **The tap.** The worker registration is awaited on mount and kept in a ref. The button's click handler calls `Notification.requestPermission()` and, when granted, `registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })` straight away in the same handler chain, then saves through `savePushSubscription`. Nothing in this path runs on load.
- **On every open** with a live subscription on the device, the page calls `touchPushDevice({ endpoint })`, which returns whether the endpoint is saved as the signed-in person's.
  - Saved as theirs: `last_seen_at` is refreshed.
  - Not saved as theirs (saved for someone else, or pruned): `PushDeviceCheck`, a shell component mounted by `PortalFrame` next to `BadgeSync` (so it runs on every signed-in portal page while the feature is on, not just home or Account) calls `forgetPushDevice({ endpoint, keys })`, which deletes the previous owner's row for that endpoint when the keys match, then calls `subscription.unsubscribe()` locally and shows "Turn on alerts". The new person opts in with their own tap; nobody is subscribed without one. A pruned row of their own ends the same way: the handover clears this device's opt-in flag, so it reads `ready` ("Turn on alerts"), not `lost`.
  - No live subscription but this device opted in before (permission still granted, flag still set): the `lost` state. A handover or a tapped Sign out clears the flag, and a permission reset to "default" clears it too, so those read `ready`.
- **The admin switch** (`admin_signups`) shows only to super admins. **The birthdays switch** says "Alerts you on the morning of a staff birthday. Names show in the portal, never on your lock screen."
- **Quiet hours line:** the `describeQuietHours()` sentence, for example "Alerts wait from 9 p.m. to 7 a.m., and on Sundays from 9 a.m. to 1 p.m., then arrive together."
- **The Add to Home Screen guide:** three numbered steps with icons. Tap the Share button. Tap Add to Home Screen and leave Open as Web App on. Open KCLC Staff from your Home Screen and sign in. Then a line: "Alerts need iOS 16.4 or later."

**Server actions** (`src/lib/portal/push/actions.ts`, each Zod-validated, each returning the house `ActionResult` from `src/lib/portal/auth/schema.ts`):
- `savePushSubscription({ endpoint, keys: { p256dh, auth } })`: derives `device_label` from the request's user agent, then calls `portal.save_push_subscription`;
- `forgetPushDevice({ endpoint, keys })` (parsed with `subscriptionInputSchema`): this device, on "Turn off on this device" and on handover;
- `removePushDevice({ id })`: a device from the list, own rows only through RLS;
- `setPushPref({ category, on })`: calls `portal.set_push_pref`;
- `sendTestPush()`: `portal.queue_test_push()` (three an hour, 42501 for anyone not approved, 54000 past the limit), then a nudge;
- `touchPushDevice({ endpoint })`: returns `{ owned: boolean }`;
- `loadMyBadge()`.

`loadPushSettings()` selects only `id, device_label, created_at, last_seen_at` from `push_subscriptions` (never the endpoint or keys) plus the prefs row.

**Database RPCs for `authenticated`** (`set search_path = ''`, approved and `mfa_satisfied()` or 42501, revoke first then grant):
- `portal.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_device_label text)` (definer): re-checks every format rule (22023), removes another person's row for the same endpoint only when both keys match it (the device changed hands), and otherwise raises 22023, shown as the existing "That device couldn't be saved" copy; then upserts the caller's row, and refuses an 11th device (23514);
- `portal.forget_push_endpoint(p_endpoint text, p_p256dh text, p_auth text)` (definer): deletes only where the endpoint matches and either `profile_id = auth.uid()` or both keys match the stored row (holding the endpoint and keys proves the device is in hand; the endpoint alone isn't enough). It returns void whether or not a row went, so it can't be used to test whether an endpoint is registered. This is what lets a handover remove the previous owner's row;
- `portal.touch_push_subscription(p_endpoint text) returns boolean` (definer): sets `last_seen_at` on the caller's row and returns true, or returns false when the caller has no row for that endpoint;
- `portal.set_push_pref(p_category public.push_category, p_on boolean)` (invoker, see Data design);
- `portal.queue_test_push()` (definer);
- `portal.my_badge_count()` (definer).

## Signing out and changing hands
Shared (12-hour idle) is the default session mode, so the proxy's idle sign-out happens to most staff regularly. It must not end alerts (decided by Dwayne, December 16, 2026: staff don't share devices as a rule). There's no `ForgetDeviceOnSignIn`. A device stops getting someone's alerts in exactly four ways:
- **Sign out (the button):** `SignOutButton` fills hidden `push_endpoint`, `push_p256dh` and `push_auth` fields from `getSubscription()` on mount, and on submit calls `subscription.unsubscribe()` and clears the badge. `signOut(formData)` parses `{ endpoint, keys }` with `subscriptionInputSchema` (optional), calls `portal.forget_push_endpoint` while the session still exists, then signs out as today. If the forget is refused (for example the session has dropped below the MFA level), sign-out still goes ahead and the row self-heals: the device has already unsubscribed locally, so the next send gets 410 and the drain deletes the row. MFA isn't skipped to make the forget succeed.
- **Suspension, decline or offboarding:** the status trigger deletes every subscription and pending alert at once.
- **Handover:** when someone else signs in on the device and opens any portal page, `PushDeviceCheck`, a shell component mounted by `PortalFrame` next to `BadgeSync` (so it runs on every signed-in portal page while the feature is on, not just home or Account) calls `touchPushDevice`, which reports the endpoint isn't theirs; it then calls `forgetPushDevice({ endpoint, keys })`, which deletes the previous owner's row for that endpoint (the keys match, because it's the same browser subscription), then calls `subscription.unsubscribe()` locally and shows "Turn on alerts". The new person opts in with their own tap; nobody is subscribed without one.
- **Turn off or Remove** on My account.

Idle sign-out leaves the subscription in place: the same person signing back in carries on. If a different person signs in, the handover rule ends the previous owner's alerts on that device and leaves it unsubscribed until the new person taps. Between an idle sign-out and the next sign-in, the device still gets the last person's alerts, which never carry content; that residual risk stays in the threat map.

## Data rules (Gate 1, corex-secure-build)
**`docs/security/SECURITY-PLAN.md`, section 1:**
- a new package row: `web-push` 4.0.0, sends Web Push from the drain. Vetting: published November 6, 2026; about 14.9 million downloads a week (npm, December 9 to 15, 2026); `web-push-libs/web-push`, active, last push December 14, 2026; no API signature changes from 3.6.7; ESM, no bundled types; Node only; pinned exact;
- the Secrets row adds `NEXT_PUBLIC_VAPID_PUBLIC_KEY` to the list of browser values (the VAPID public key is public by design), and names `VAPID_PRIVATE_KEY` as server-only.

**Section 3:** three rows:
- `push_subscriptions` (push endpoint, two public keys, a coarse device label): to deliver alerts the person asked for. Seen by the person (id, label and dates only in the UI); the drain (service role) reads them to send. Deleted on Sign out from that device, on "Turn off" or "Remove", on handover to another person, when the push service says it's gone, after five FCM key failures, after 60 days with no check-in or delivery, at once on suspension or decline, and with the profile.
- `push_prefs`: the person's choices. Seen by the person. Deleted with the profile.
- `push_outbox` (who, which kind of alert, a source id; no text): delivery and retry. Service role only. Deleted after 30 days, at once on suspension or decline (pending rows), and with the profile.

**Section 4, threat map:** two rows:

| Way in | Risk | Control |
|---|---|---|
| Push subscribe action (`savePushSubscription`, `portal.save_push_subscription`) | M | Signed-in approved staff at the required two-step level only (proxy plus RPC). Zod and SQL both check the endpoint is `https` on one of four push-service hosts, so the server can't be pointed at an internal or attacker URL; keys are base64url with fixed lengths; device label is derived on the server from a fixed list. At most 10 devices per person. On handover the previous owner's row is deleted and the device unsubscribed, and the new person must tap to opt in, so a handed-over device stops alerting the previous person and never starts alerting the new one silently. No raw user agent stored. Residual: after an idle sign-out, the device keeps the last person's content-free alerts until someone signs in or taps Sign out. |
| Push drain route (`/api/portal/push/drain`) and the minute sweep | M | `GET` behind `isCronAuthorized` (`CRON_SECRET`, 32+ characters, the same guard as the digest and storage sweep); Vercel Cron sends it. The route returns counts only, and a cheap "anything due?" check comes first. Claiming uses `for update skip locked`, so a nudge and the sweep running together never double-send. Recipients are re-checked as approved at send time. Payloads come from a fixed wording table and carry no database text; they're encrypted end to end (`aes128gcm`). The VAPID private key is server-only. A non-FCM 403 is treated as a configuration fault and logged, never as a dead device. |

**Section 2 (login rules):** nothing new. Super admins are the only role that receives sign-up alerts.

**`src/app/privacy/page.tsx`:**
- the staff portal paragraph adds: "If you turn on alerts, we keep a push address for each device you choose, so we can send the alerts you asked for. Alerts never show what was written, only what kind of thing happened.";
- the processors list adds: "Apple, Google, Mozilla and Microsoft push services: deliver portal alerts to your device. They see an encrypted message they can't read.";
- the retention list adds: "Alert settings for a device are deleted when you turn them off, sign out on that device, or your account is suspended."

**`docs/portal/ACCESS-POLICY-DRAFT.md`:** "Phone alerts are optional and only for approved staff. They never show content on a lock screen. Signing out or being offboarded stops them."

**Env, names only** (file values in `09_Command_Center/.env` per the key-filing rule, and in Vercel; add the names, without values, to `.env.example`):
- `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:admin@kclcministries.org`, decided by Dwayne on December 16, 2026; never localhost);
- `PORTAL_PUSH_ENABLED`;
- `CRON_SECRET` is reused, not new.

The VAPID pair is generated once and never rotated casually: every subscription is bound to the public key.

## Rollout
1. Dwayne approves the two migration pushes.
2. Push both migrations. Verify:
   - `select jobname, schedule from cron.job where jobname like 'portal-push-%';` returns `portal-push-birthdays` and `portal-push-prune`;
   - `select has_table_privilege('authenticated', 'public.push_outbox', 'select');` is `false`;
   - the full catalog query: `select p.proname, has_function_privilege('anon', p.oid, 'execute'), has_function_privilege('authenticated', p.oid, 'execute') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'portal' and p.proname ~ '(push|badge)';` shows exactly the six named functions true for `authenticated` and none for `anon`. The output goes in `kclc/LEDGER.md`.
3. Run the end-to-end verifier walk-through **against the hosted database**, from a local `next dev` with the feature on locally and still off in production.
4. Set the VAPID values and subject in Vercel with `PORTAL_PUSH_ENABLED` unset. Merge and deploy (merging to main deploys, and adds the Vercel Cron entry). Nothing shows, and the sweep marks any due rows `skipped`.
5. Set `PORTAL_PUSH_ENABLED=true` for Dwayne's test, then run the real-device checks: an iPhone on iOS 18 and one on iOS 26 (Home Screen app), an Android phone, desktop Chrome. Check the lock-screen wording, the badge number, the deep link, "Send me a test", Sign out removing the device, handover to a second account (the first stops, the second sees "Turn on alerts" and isn't subscribed until a tap), idle sign-out keeping alerts, the Safari-tab guide, and an alert raised after 21:00 arriving after 07:00 with no nudge.
6. With Dwayne's go-ahead, turn it on in production and record the result in `kclc/LEDGER.md`.

`docs/security/LAUNCH-SIGNOFF.md` (Gate 2) lives on the `docs/launch-signoff` branch, not `main`. Its update for this feature goes there.

## Rollback
In order, each step independent:
1. Set `PORTAL_PUSH_ENABLED` off (unset) in Vercel and redeploy. The UI disappears, and the sweep marks due rows `skipped`. This alone stops every alert.
2. Remove the `/api/portal/push/drain` entry from `vercel.json` and deploy.
3. In the SQL editor: `select cron.unschedule('portal-push-birthdays'); select cron.unschedule('portal-push-prune');`.
4. Drop the six source triggers (`drop trigger ... on public.posts` and the rest) so writes no longer queue rows. A forward migration does this if it's ever permanent; the tables can stay until then.
5. Devices stay subscribed but receive nothing. If the feature is abandoned, a later migration drops the three tables, and the worker file can be replaced by one that calls `self.registration.unregister()`.

## Tests that prove the rules
**PGlite**
- RLS: own-row only on subscriptions and prefs; `authenticated` can't select `endpoint`, `p256dh` or `auth`; no direct insert into subscriptions; no access at all to the outbox for `authenticated` or `anon`; the MFA gate refuses an admin at aal1 past `mfa_required_from`; pending people refused.
- Grants by catalog: every `portal` function whose name matches `(push|badge)` is checked with `has_function_privilege` (trigger functions included, revoked from `public`); only the six named functions are executable by `authenticated`, none by `anon`; `service_role` has explicit table grants.
- `set_push_pref`: the exact `insert ... on conflict (profile_id) do update` statement runs as a staff member, creates the row, then updates one column without touching the others; 22023 for `test`.
- `save_push_subscription`: refuses `http://`, a non-push host, `https://fcm.googleapis.com.evil.com/`, bad keys and an 11th device; replaces another person's row for the same endpoint.
- `touch_push_subscription` returns true for the caller's own endpoint and false for another person's or an unknown one.
- `forget_push_endpoint` called by a second person with wrong keys changes nothing; with matching keys it deletes the first person's row for that endpoint and nothing else. `save_push_subscription` over another person's endpoint with wrong keys raises 22023 and changes nothing; with matching keys it takes the row over.
- `finish_push` given a device id that belongs to someone other than the row's recipient leaves that device untouched.
- Each source trigger queues the right people: never the actor, never pending or suspended people, never people without a device or with the category off; nothing for a removed thread; sign-ups only to super admins.
- Events: proposed to confirmed, back to proposed, then confirmed again queues two rows.
- A failing enqueue doesn't block the source insert.
- The status trigger: offboarding deletes subscriptions and queued alerts.
- `badge_counts` equals the invoker-RLS counts `loadUnread` would see, for staff and for leadership (leadership events); declined events and removed threads aren't counted; the 14-day lookback.
- `claim_push_batch`: quiet-hours hold in the same statement (tests still claimed), skip locked, stale reclaim, skips for suspended recipients and vanished sources; `finish_push` retry back-off, `dead` after five attempts, `gone` deletes, five `device_failed` deletes.
- `skip_due_push` marks due rows skipped and leaves future rows alone; `push_due` is true only with a due or stale row.
- `queue_birthday_pushes`: only at 9 Toronto; Feb 29 on Feb 28 in 2027; the birthday person isn't alerted about themselves; nothing twice in one day.
- `queue_test_push`: three an hour.
- `prune_push`: uses the later of `last_seen_at` and `last_success_at`.

**Unit (Vitest)**
- `quietUntil`: 20:59 and 21:00, 06:59 and 07:00, Sunday 08:59, 09:00, 12:59 and 13:00, Saturday 22:00 (ends Sunday 07:00), and the DST mornings of March 14, 2027 and November 7, 2027.
- `payload`: every category and variant gives the fixed strings; tags are `<category>:<link id>`, with `birthdays` and `test` fixed; a guard that the builder's input type has no string field except ids; same-origin `/portal` URLs only; topics at most 32 URL-safe characters.
- `detectPushContext`: every state in the table, including iPadOS desktop-mode user agents and iOS 16.3 versus 16.4.
- Zod schemas: endpoint hosts, key lengths, categories.
- `send.ts` result mapping for 201, 404, 410, 413, 429, 500, 400, an FCM 403, an Apple 403 and a timeout.
- `drainPushOutbox`: with the switch off, `skip_due_push` and nothing else; quiet hours passed into the claim; budget stop.
- The sweep alone: a row queued with no nudge is sent by one call to the route; a row queued at 22:00 and held is sent by the first call after 07:00 and not before.
- The route: 401 without auth, 401 with a wrong secret, `{ due: false }` without draining when nothing is due, 200 with counts otherwise; `vercel.json` has the per-minute entry.
- `security-headers`: `worker-src 'self'` present; the `/portal-sw.js` rule and its exclusion from `PUBLIC_PATHS`.
- The worker, run in `node:vm` with stubs: shows a notification for good, malformed and empty pushes; two pushes with different link ids get different tags; caps the badge at 99; rejects `https://evil.com`, `//evil.com`, `/portalx` and `/portal-sw.js`; falls back to `openWindow` when `navigate` rejects; has no `fetch` listener and no `caches` use.
- Components: the opt-in never calls `requestPermission` on mount; the click calls it and then `subscribe`; the guide renders for Safari-tab iPhones; the admin switch hides for non-super-admins; previews never call actions; a device whose endpoint isn't the signed-in person's is forgotten and unsubscribed on open, then shows "Turn on alerts", and `savePushSubscription` is never called without a click.
- `markSeen` doesn't call `my_badge_count` when the switch is off.
- `signOut` forgets the endpoint before signing out.
- A guard that nothing under `src/lib/portal/email/` or `src/lib/portal/digest/` changed behaviour (their existing suites pass untouched).

**Playwright**
- On the dev server, a portal preview page registers `/portal-sw.js` with scope `<origin>/portal`, logs no CSP violation, and `/portal-sw.js` is served with the no-store cache header and its own CSP.

## Review
- Code review and security review before merge. The security review must try the endpoint SSRF cases, the drain route without and with the wrong secret, a suspended recipient, and a handover between two accounts.
- A Design Office round on the home opt-in card, the Account Alerts section (every state), the Add to Home Screen guide and the monochrome badge mark, at 390 and 1440 px, plus the screen standards checklist. Notification wording gets the behuman pass.

## Settled after the critic review
These were open in the first draft and are now decisions with the defaults above:
- the birthdays switch is open to all approved staff; only shared birthdays are counted;
- "reset on open" sets the current count;
- the badge counts updates, calendar and forum only, even when an alert is about something else;
- plan alerts go to every approved member of the ministry;
- admin alerts go to super admins only, matching the sign-up email.

## Answered by Dwayne, December 16, 2026
No questions remain open.
1. **Idle sign-out keeps alerts.** Staff don't share devices as a rule. The residual-risk row stays in the threat map.
2. **Confirmed:** the Sunday quiet window of 9 a.m. to 1 p.m. America/Toronto; the badge counts everything new (updates, calendar, forum); announcement emails are unchanged.
3. **`VAPID_SUBJECT` = `mailto:admin@kclcministries.org`.**

The coordinator also ruled that handover never auto-subscribes the new person (see "Signing out and changing hands").
