# Portal alerts and the app-icon badge: design

December 16, 2026. Status: draft for review. Dwayne approved the proposal ("everything looks good") and the coordinator set the binding decisions below.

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
  - an outbox table filled by database triggers, drained by a route behind the cron-auth guard, nudged by the server actions that cause events, with a pg_cron sweep every minute;
  - RLS on every new table, following `section_visits`;
  - Zod at every boundary;
  - VAPID keys in env (names only in docs).

**Decided by the planner from the inputs (flagged for Dwayne's awareness)**
- **Birthday alerts carry no names.** The binding rule says lock-screen text is never content. A name is personal, so the alert says "A staff birthday today" (or "3 staff birthdays today") and the portal home shows who. Nobody gets an alert about their own birthday.
- **Admin sign-up alerts go to the same people the sign-up email goes to:** approved super admins, the only role that can approve (`src/lib/portal/auth/notify-admins.ts`).
- **"My event"** means the event's `created_by` or `owner_id`, deduplicated, never the person who made the decision.
- **"My ministry plan"** means every approved member of that ministry (leads and team), never the commenter or the reviewer who acted. Review means the plan was marked Final or reopened.
- **"Send me a test" skips quiet hours.** The person just tapped it; holding it until 7 a.m. would look broken. It's limited to three an hour.
- **A feature switch, `PORTAL_PUSH_ENABLED`,** keeps the UI hidden and the drain idle until real-device testing passes, the same pattern as `PORTAL_DIGEST_ENABLED`.
- **Push endpoints are limited to the four real push services** (Apple, Google FCM, Mozilla, Microsoft WNS), so a staff account can't make the server post to an arbitrary URL.
- **A separate `PUSH_DRAIN_SECRET`** guards the drain route instead of reusing `CRON_SECRET`, because pg_cron has to hold it in Supabase Vault.

## Goals
- A staff member on iPhone (Home Screen app, iOS 16.4+), Android, Mac or Windows can turn alerts on with one tap and receives the six kinds they leave switched on.
- The icon number matches the portal's own "What's new" count within one page load or one push.
- No alert reaches a person who isn't approved at send time, and none reaches a device after its owner signs out or is offboarded.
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
- A shared iPad still buzzing for the person who signed out.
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
- `supabase/migrations/20261224000200_portal_push_outbox.sql`: the outbox, the source triggers, the drain RPCs, birthday queueing, pruning and the pg_cron schedule.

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
- `authenticated` gets `select` and `delete` only. No insert or update grant: writes go through `portal.save_push_subscription`, because a device that changes hands must replace the old owner's row, which own-row RLS can't do.
- At most 10 devices per person (23514 beyond that).

**`public.push_prefs`** (one row per person, absent means defaults):
- `profile_id uuid` primary key, FK `profiles` on delete cascade;
- booleans `updates`, `forum_replies`, `event_decisions`, `plan_reviews`, `admin_signups` (default true) and `birthdays` (default false);
- `updated_at timestamptz`.
- RLS on, MFA gate, own-row `select`, `insert` and `update` for approved people. Column grants: `insert (profile_id, updates, forum_replies, event_decisions, plan_reviews, admin_signups, birthdays)` and `update (updates, forum_replies, event_decisions, plan_reviews, admin_signups, birthdays)`.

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

- RLS on, the MFA gate, no policies for `authenticated`, and no grants to `anon` or `authenticated`. Only the definer RPCs and the service role touch it.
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
| `events` update of `status` | `proposed` becomes `confirmed` or `declined` | `created_by` and `owner_id`, except `auth.uid()` and `approved_by` | `approved` or `declined` | `event:<id>:<status>` |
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
- `markSeen` and `markAllSeen` return `{ ok, badge: number | null }`, read after the stamp.
- A client helper, `applyBadge(n)`, calls `navigator.setAppBadge(Math.min(n, 99))` when `n > 0`, `clearAppBadge()` when `n === 0`, and nothing when `n` is null or the API is missing. It never throws.
- `BadgeSync` (in the portal shell) applies the count on mount and on every `visibilitychange` to visible. `MarkSeen` applies the count its action returns.
- Every push payload carries `badge`, and the worker applies it the same way.
- Signing out, or reaching the sign-in page, clears the badge.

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

- Payload JSON: `{ v: 1, title, body, url, badge, tag }`. `tag` is the category, so the tray groups alerts.
- The forum thread id comes from the reply's `thread_id`, looked up in the claim RPC, never from text.
- The copy above goes through the behuman pass and the Design Office round with the rest of the UI. Any change keeps it generic.

## Quiet hours
`src/lib/portal/push/quiet-hours.ts` holds the only copy of the rules:
- `NIGHT_QUIET = { startHour: 21, endHour: 7 }`;
- `SUNDAY_SERVICE_QUIET = { weekday: 0, startHour: 9, endHour: 13 }` (the single Sunday constant);
- `quietUntil(now: Date): Date | null` returns when the current quiet window ends in Toronto time, or null when it isn't quiet. It handles back-to-back windows and both DST changes (for example Sunday March 14, 2027, when 2 a.m. doesn't exist);
- `describeQuietHours()` writes the Account page line from the constants, so the copy can't drift.

The drain applies it. When `quietUntil(now)` isn't null, the drain first calls `portal.hold_push(p_until)`, which moves every due `queued` row except `test` to `send_after = p_until`, then sends only what's still due (tests). The minute sweep only nudges when due rows exist, so held rows cause no traffic overnight and go out on the first sweep after 7 a.m. (or 1 p.m. on Sunday).

## Sending
- **Library:** `web-push` 4.0.0, pinned exactly, on the Node runtime only (`export const runtime = "nodejs"` on the route; server actions are Node by default). Its `.d.ts` status is checked at install; if it ships none, a minimal `src/types/web-push.d.ts` declares only `setVapidDetails`, `sendNotification` and `WebPushError` as the README documents them.
- **`src/lib/portal/push/send.ts`:** sets VAPID details once from env, sends one payload to one subscription with that category's TTL, urgency and topic and a 10-second timeout, and maps the result to `delivered`, `gone` (404, 410), `retry` (429, 5xx, timeout, network), `config` (400, 403) or `too_big` (413).
- **`src/lib/portal/push/drain.ts`, `drainPushOutbox({ now, budgetMs })`:**
  1. Does nothing unless `PORTAL_PUSH_ENABLED` is "true" and the three VAPID values are set.
  2. Applies quiet hours (above).
  3. Calls `portal.claim_push_batch(50)`, which:
     - marks `skipped` any due row whose recipient is no longer approved (or no longer a super admin, for sign-ups) or whose source row is gone or removed;
     - reclaims `sending` rows claimed more than five minutes ago;
     - locks due `queued` rows with `for update skip locked`, sets them `sending`, adds one attempt;
     - returns each row with its recipient's subscriptions, the badge from `badge_counts`, and the forum thread id where needed.
  4. Sends with at most six in flight.
  5. Calls `portal.finish_push(p_results jsonb)`:
     - the row is `sent` if any device took it;
     - otherwise `queued` again with `send_after = now() + 2^attempts minutes` on `retry` while attempts are under 5, else `dead`;
     - each device gets `last_success_at`, or `failure_count + 1` and `last_failure_at`;
     - `gone` deletes that subscription.
  6. Loops until nothing is due or about 20 seconds have passed.
- **The route,** `src/app/api/portal/push/drain/route.ts`, `POST` only: `bearerMatches(request, pushDrainSecret())` or 401, then `drainPushOutbox`, returning counts only. It's added to the proxy's exempt routes next to the digest and storage-sweep routes.
- **Nudges:** the actions that cause events call `after(() => drainPushOutbox(...))` from `next/server` once their write succeeds: `createPost`, `createReply`, `approveEvent`, `declineEvent`, `addPlanComment`, `finalizePlan`, `reopenPlan`, the sign-up confirm route, and `sendTestPush`. A nudge failure is logged and never affects the action's result.
- **The sweep:** pg_cron job `portal-push-sweep`, every minute, runs `portal.push_sweep()`. It posts to the drain route through `pg_net` only when a due `queued` row or a stale `sending` row exists, reading the URL and secret from Vault (`portal_push_drain_url`, `portal_push_drain_secret`). Without `pg_net`, `pg_cron` or the Vault secrets (PGlite, or before rollout), it raises a notice and returns.
- **Birthdays:** job `portal-push-birthdays`, `0 * * * *`, runs `portal.queue_birthday_pushes()`, which acts only when the Toronto hour is 9. Running hourly keeps 9 a.m. right through DST without two schedules. On Sundays the alerts are queued at 9 and held until 1 p.m. by quiet hours.
- **Pruning:** job `portal-push-prune`, daily at 08:30 UTC, runs `portal.prune_push()`. It deletes outbox rows older than 30 days and subscriptions not seen for 60 days (iOS can drop a subscription without telling anyone, and Apple sometimes returns 201 for a stale endpoint).

## The service worker
`public/portal-sw.js`, plain JavaScript, no imports, no build step.
- `push`: parse the JSON safely. On any problem, fall back to `{ title: "KCLC Staff", body: "Open the app to see what's new.", url: "/portal" }`. Always call `self.registration.showNotification` inside `event.waitUntil`, with `icon` and `badge` both `/staff-app/icon-192.png` (the manifest's 192 icon), `tag`, and `data.url`. Apply `badge` through `self.navigator.setAppBadge` when present. Never return before showing.
- `notificationclick`: close it, accept `data.url` only when it's a same-origin path starting with `/portal` (anything else becomes `/portal`), focus an open portal window and navigate it, or else `clients.openWindow`.
- `install` calls `skipWaiting()`, `activate` calls `clients.claim()`. There's no `fetch` listener and no Cache API use anywhere in the file.
- `pushsubscriptionchange` isn't relied on (WebKit doesn't fire it). The page re-checks on open instead.

**Registration.** `RegisterWorker`, a client component in the portal shell, calls `navigator.serviceWorker.register("/portal-sw.js", { scope: "/portal", updateViaCache: "none" })` on mount. Registering asks nothing of the person. The scope is `/portal`, not `/portal/`, because scope matching is a string prefix and the start URL is `/portal`.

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
- **On every open** in a subscribed state, `getSubscription()` is compared with the saved endpoint. A changed endpoint is saved again; a missing one shows the `lost` state; a present one calls `touchPushDevice` to refresh `last_seen_at`.
- **The admin switch** (`admin_signups`) shows only to super admins. **The birthdays switch** says "Alerts you on the morning of a staff birthday. Names show in the portal, never on your lock screen."
- **Quiet hours line:** the `describeQuietHours()` sentence, for example "Alerts wait from 9 p.m. to 7 a.m., and on Sundays from 9 a.m. to 1 p.m., then arrive together."
- **The Add to Home Screen guide:** three numbered steps with icons. Tap the Share button. Tap Add to Home Screen and leave Open as Web App on. Open KCLC Staff from your Home Screen and sign in. Then a line: "Alerts need iOS 16.4 or later."

**Server actions** (`src/lib/portal/push/actions.ts`, each Zod-validated, each returning the house `ActionResult`):
- `savePushSubscription({ endpoint, keys: { p256dh, auth } })`: derives `device_label` from the request's user agent, then calls `portal.save_push_subscription`;
- `forgetPushDevice({ endpoint })`: this device, on "Turn off on this device";
- `removePushDevice({ id })`: a device from the list, own rows only through RLS;
- `setPushPref({ category, on })`: upserts the person's `push_prefs` row;
- `sendTestPush()`: `portal.queue_test_push()` (three an hour, 42501 for anyone not approved, 54000 past the limit), then a nudge;
- `touchPushDevice({ endpoint })`;
- `loadMyBadge()`.

**Database RPCs for `authenticated`** (definer, `set search_path = ''`, approved and `mfa_satisfied()` or 42501, revoke first then grant):
- `portal.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_device_label text)`: re-checks every format rule (22023), deletes any other person's row with the same endpoint (the browser has one subscription per worker, so the device changed hands), upserts the caller's row, and refuses an 11th device (23514);
- `portal.forget_push_endpoint(p_endpoint text)`: deletes the caller's row for that endpoint;
- `portal.touch_push_subscription(p_endpoint text)`: sets `last_seen_at` on the caller's row;
- `portal.queue_test_push()`;
- `portal.my_badge_count()`.

## Signing out and changing hands
- **Sign-out button:** `SignOutButton` fills a hidden `push_endpoint` field from `getSubscription()` on mount, and on submit calls `subscription.unsubscribe()` and clears the badge. `signOut(formData)` validates the field (optional, Zod URL), calls `portal.forget_push_endpoint` while the session still exists, then signs out as today.
- **Idle sign-out and suspension** happen in `src/proxy.ts`, which can't know the endpoint. The sign-in page mounts `ForgetDeviceOnSignIn`, which unsubscribes any `/portal` subscription on the device and clears the badge. The server row then dies on the next send (404 or 410) or at the 60-day prune. Until then the push service rejects the dead endpoint, so nothing reaches the device.
- **Offboarding, suspension and decline:** the status trigger deletes every subscription and pending alert at once.
- **A device re-used by someone else:** saving deletes the previous owner's row for that endpoint.

## Data rules (Gate 1, corex-secure-build)
**`docs/security/SECURITY-PLAN.md`, section 1:** a new package row:
- `web-push` 4.0.0: sends Web Push from the drain;
- vetting: published November 6, 2026; about 14.9 million downloads a week (npm, December 9 to 15, 2026); `web-push-libs/web-push`, active, last push December 14, 2026; no API signature changes from 3.6.7; Node only; pinned exact.

**Section 3:** three rows:
- `push_subscriptions` (push endpoint, two public keys, a coarse device label): to deliver alerts the person asked for. Seen by the person; the drain (service role) reads them to send. Deleted on sign-out from that device, on "Turn off" or "Remove", when the push service says it's gone, after 60 days unseen, at once on suspension or decline, and with the profile.
- `push_prefs`: the person's choices. Seen by the person. Deleted with the profile.
- `push_outbox` (who, which kind of alert, a source id; no text): delivery and retry. Service role only. Deleted after 30 days, at once on suspension or decline (pending rows), and with the profile.

**Section 4, threat map:** two rows:

| Way in | Risk | Control |
|---|---|---|
| Push subscribe action (`savePushSubscription`, `portal.save_push_subscription`) | M | Signed-in approved staff at the required two-step level only (proxy plus RPC). Zod and SQL both check the endpoint is `https` on one of four push-service hosts, so the server can't be pointed at an internal or attacker URL; keys are base64url with fixed lengths; device label is derived on the server from a fixed list. At most 10 devices per person. Saving a known endpoint replaces the old owner's row, so a shared device can't keep someone else's alerts. No raw user agent stored. |
| Push drain route (`/api/portal/push/drain`) and the minute sweep | M | `POST` only, `bearerMatches` against `PUSH_DRAIN_SECRET` (32+ characters, different from `CRON_SECRET` and `WORD_DRAFT_SECRET`, or every call is refused), held by pg_cron in Supabase Vault and never in the repo. The route returns counts only. Claiming uses `for update skip locked`, so overlapping runs never double-send. Recipients are re-checked as approved at send time. Payloads come from a fixed wording table and carry no database text; they're encrypted end to end (`aes128gcm`). The VAPID private key is server-only and never `NEXT_PUBLIC_`. 403 from a push service is treated as a configuration fault and logged, never as a dead device. |

**Section 2 (login rules):** nothing new. Super admins are the only role that receives sign-up alerts.

**`src/app/privacy/page.tsx`:**
- the staff portal paragraph adds: "If you turn on alerts, we keep a push address for each device you choose, so we can send the alerts you asked for. Alerts never show what was written, only what kind of thing happened.";
- the processors list adds: "Apple, Google, Mozilla and Microsoft push services: deliver portal alerts to your device. They see an encrypted message they can't read.";
- the retention list adds: "Alert settings for a device are deleted when you turn them off, sign out on that device, or your account is suspended."

**`docs/portal/ACCESS-POLICY-DRAFT.md`:** "Phone alerts are optional and only for approved staff. They never show content on a lock screen. Signing out or being offboarded stops them."

**Env, names only** (file values in `09_Command_Center/.env` per the key-filing rule, and in Vercel):
- `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a `mailto:` address, never localhost);
- `PUSH_DRAIN_SECRET`;
- `PORTAL_PUSH_ENABLED`;
- Supabase Vault: `portal_push_drain_url`, `portal_push_drain_secret`.

The VAPID pair is generated once and never rotated casually: every subscription is bound to the public key.

## Rollout
1. Dwayne approves the two migration pushes.
2. Push both migrations, then add the two Vault secrets in the SQL editor.
3. Verify:
   - `select jobname, schedule from cron.job where jobname like 'portal-push-%';` returns three rows;
   - `select has_table_privilege('authenticated', 'public.push_outbox', 'select');` is `false`;
   - `select has_function_privilege('authenticated', 'portal.claim_push_batch(integer)', 'execute');` is `false`.
4. Set the VAPID, subject and drain-secret env vars in Vercel with `PORTAL_PUSH_ENABLED` unset. Merge and deploy (merging to main deploys). Nothing shows yet.
5. Set `PORTAL_PUSH_ENABLED=true` on a preview or for Dwayne's test, then run the real-device checks: an iPhone on iOS 18 and one on iOS 26 (Home Screen app), an Android phone, desktop Chrome. Check the lock-screen wording, the badge number, the deep link, "Send me a test", sign-out removing the device, and the Safari-tab guide.
6. With Dwayne's go-ahead, turn it on in production and record the result in `kclc/LEDGER.md`.

## Tests that prove the rules
**PGlite**
- RLS: own-row only on subscriptions and prefs; no direct insert into subscriptions; no access at all to the outbox for `authenticated` or `anon`; the MFA gate refuses an admin at aal1 past `mfa_required_from`; pending people refused.
- `save_push_subscription`: refuses `http://`, a non-push host, `https://fcm.googleapis.com.evil.com/`, bad keys and an 11th device; replaces another person's row for the same endpoint.
- Each source trigger queues the right people: never the actor, never pending or suspended people, never people without a device or with the category off; nothing for a removed thread; sign-ups only to super admins.
- A failing enqueue doesn't block the source insert.
- The status trigger: offboarding deletes subscriptions and queued alerts.
- `badge_counts` equals the invoker-RLS counts `loadUnread` would see, for staff and for leadership (leadership events); declined events and removed threads aren't counted; the 14-day lookback.
- `claim_push_batch`: skip locked, stale reclaim, skips for suspended recipients and vanished sources; `finish_push` retry back-off, `dead` after five attempts, `gone` deletes.
- `queue_birthday_pushes`: only at 9 Toronto; Feb 29 on Feb 28 in 2027; the birthday person isn't alerted about themselves; nothing twice in one day.
- `queue_test_push`: three an hour.

**Unit (Vitest)**
- `quietUntil`: 20:59 and 21:00, 06:59 and 07:00, Sunday 08:59, 09:00, 12:59 and 13:00, Saturday 22:00 (ends Sunday 07:00), and the DST mornings of March 14, 2027 and November 7, 2027.
- `payload`: every category and variant gives the fixed strings; a guard that the builder's input type has no string field except ids; same-origin `/portal` URLs only; topics at most 32 URL-safe characters.
- `detectPushContext`: every state in the table, including iPadOS desktop-mode user agents and iOS 16.3 versus 16.4.
- Zod schemas: endpoint hosts, key lengths, categories.
- `send.ts` result mapping for 201, 404, 410, 413, 429, 500, 400, 403 and a timeout.
- `drainPushOutbox`: idle when disabled; holds during quiet hours but still sends tests; budget stop.
- The route: 401 without the secret, 401 with `CRON_SECRET`, 405 on GET.
- `security-headers`: `worker-src 'self'` present; the `/portal-sw.js` rule and its exclusion from `PUBLIC_PATHS`.
- The worker, run in `node:vm` with stubs: shows a notification for good, malformed and empty pushes; caps the badge at 99; rejects `https://evil.com` and `//evil.com` deep links; has no `fetch` listener and no `caches` use.
- Components: the opt-in never calls `requestPermission` on mount; the click calls it and then `subscribe`; the guide renders for Safari-tab iPhones; the admin switch hides for non-super-admins; previews never call actions.
- `signOut` forgets the endpoint before signing out.
- A guard that nothing under `src/lib/portal/email/` or `src/lib/portal/digest/` changed behaviour (their existing suites pass untouched).

**Playwright**
- On the dev server, a portal preview page registers `/portal-sw.js` with scope `<origin>/portal`, logs no CSP violation, and `/portal-sw.js` is served with the no-store cache header and its own CSP.

## Review
- Code review and security review before merge. The security review must try the endpoint SSRF cases, the drain route without and with the wrong secret, and a suspended recipient.
- A Design Office round on the home opt-in card, the Account Alerts section (every state) and the Add to Home Screen guide, at 390 and 1440 px, plus the screen standards checklist. Notification wording gets the behuman pass.

## Open questions for Dwayne
These couldn't be settled from the inputs. The plan builds the default shown, and each is one constant or one line to change.
1. **Birthday switch eligibility.** "Only for people sharing their birthday" could also mean only people who shared their own birthday may turn the alert on. Default: anyone can turn it on, and only shared birthdays are announced.
2. **"Reset on open".** Default: on open the icon is set to the current count of what's new (it drops to zero as sections are read), not cleared to zero outright.
3. **Badge versus alerts.** Replies, event decisions and plan comments aren't in the "What's new" count, so an alert for one can arrive with a lower or unchanged number. Default: keep the badge exactly as decided.
4. **Shared-device mode.** Should alerts be offered at all when someone signs in with the shared-device setting? Default: yes; idle sign-out unsubscribes the device on the next visit to the sign-in page.
5. **Plan alerts recipients.** Default: every approved member of the ministry. The alternative is leads only.
6. **`VAPID_SUBJECT` mailbox.** Which monitored church mailbox push services should use to reach KCLC, written as a `mailto:` address. The research used Dwayne's church address as a placeholder; a shared office mailbox may be better.
7. **Admin alerts.** Default: super admins only, matching the sign-up email. Content admins (`admin`) can't approve, so they don't get it.
