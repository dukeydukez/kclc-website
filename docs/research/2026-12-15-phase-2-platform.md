# Phase 2 platform research: Vercel Cron for the weekly digest

Written December 14, 2026 for Task 8 of the Phase 2 plan. **Hard gate: Dwayne approves this note before the route is built.**

Scope: `GET /api/portal/digest`, called by Vercel Cron and guarded by a bearer secret.

Sources:
- Vercel Cron Jobs overview: https://vercel.com/docs/cron-jobs
- Managing Cron Jobs: https://vercel.com/docs/cron-jobs/manage-cron-jobs
- Usage and pricing: https://vercel.com/docs/cron-jobs/usage-and-pricing
- Function duration: https://vercel.com/docs/functions/configuring-functions/duration
- The installed Next docs in `node_modules/next/dist/docs/` (next 16.4.6)

The repo has no `vercel.json` yet, and `next.config.ts` doesn't enable Cache Components.

## Headline findings

1. **On Hobby, a cron fires any time within its hour, not on the minute.** The digest only works if the code accepts any minute in Toronto's 7 o'clock hour. Task 7's `isDigestTime` already does this: it compares the Toronto weekday and hour only (`src/lib/portal/digest/week.ts:23-26`). So the plan holds on both Hobby and Pro.
2. **Vercel doesn't retry failed crons, and delivery is best effort.** A run can be missed, and occasionally it fires twice. `claim_digest_week` (Task 6) is the right defence against a double send. A missed Monday needs a recovery plan; see the open questions.
3. **`CRON_SECRET` isn't injected automatically.** We create it in the Production environment ourselves, then redeploy.

## 1. CRON_SECRET

- Vercel sends `Authorization: Bearer <CRON_SECRET>`.
- You add the environment variable yourself, and Vercel then sends its value. Use a random string of 16 or more letters and digits; a trailing space would cause a 401 on every run.
- The value is captured per deployment at build time, so a change only takes effect after a redeploy. See "Rotating CRON_SECRET" on the Managing page.
- Vercel's sample compares with `!==`. We use a constant-time compare (`crypto.timingSafeEqual` on equal-length buffers), and fail closed when the secret is unset. That hardening is our choice, not a Vercel requirement.
- Vercel also sends the user agent `vercel-cron/1.0` and an `x-vercel-cron-schedule` header. Neither is used for auth.

## 2. Schedules are UTC

- Five fields. Names like `MON` aren't allowed, and day-of-month and day-of-week can't both be set.
- `0 11 * * 1` and `0 12 * * 1` are valid.
- A 3xx response ends the invocation silently. `trailingSlash: true` breaks cron paths; we don't set it.
- The proxy must let `/api/portal/digest` through without a session (Task 8 adds `isDigestRoutePath`). A WAF challenge on the path would also block the cron.
- The Vercel overview now has a banner saying Cron Jobs will migrate to "Schedules", which include timezones. That page wasn't fetched, so this is unconfirmed. Cron Jobs still work, and the two-cron plan stands.

## 3. Hobby versus Pro

| | Cron jobs | Minimum interval | Precision |
|---|---|---|---|
| Hobby | 100 | once a day | within the hour (up to 59 minutes late) |
| Pro | 100 | once a minute | within the minute |

| Season | Cron that sends | Lands in Toronto | Cron skipped by the hour check |
|---|---|---|---|
| Winter (EST, UTC−5) | 12:00 UTC | 7:00 to 7:59 AM | 11:00 UTC (6 AM hour) |
| Summer (EDT, UTC−4) | 11:00 UTC | 7:00 to 7:59 AM | 12:00 UTC (8 AM hour) |

Every week, all year, exactly one fire lands in the 7 o'clock hour.

On Hobby, staff-facing copy should say "Monday morning", not "7:00 AM". The account toggle already reads "Weekly digest email (Monday mornings)".

The Hobby plan's non-commercial fair-use terms weren't verified this session. The project deploys under the `corex-creative` Vercel scope, so check which plan that team is on.

## 4. Retries and duplicates

- "Vercel will not retry an invocation if a cron job fails." Delivery is best effort.
- "Cron delivery can also occasionally invoke the same scheduled run more than once."
- Vercel recommends idempotent, lock-based jobs. Our atomic `claim_digest_week` is exactly that pattern, so a duplicate or overlapping run loses the claim and returns `already-sent`.
- Promotions and rollbacks can skip a run, or repeat one.
- Skip outcomes return 200 with `{ status }`, so the Cron Jobs log reads cleanly.

## 5. Preview deployments

- Crons run on production deployments only. Previews never get scheduled calls; test them with curl.
- `CRON_SECRET` needs a Preview value if we want to curl-test previews. Without one, the route returns 401, which is the intended fail-closed behaviour.

## 6. Keeping the handler dynamic in Next 16

- Route Handlers aren't cached by default. GET became dynamic by default in Next 15. Reading `request.headers` also opts the route out of prerendering.
- Add `export const dynamic = "force-dynamic"` anyway, as Vercel's troubleshooting table advises, plus `Cache-Control: no-store` on the response.
- If `cacheComponents` is ever enabled, `dynamic` becomes an error and the route must move to `use cache` and `cacheLife`. The route file will carry a comment saying so.
- Don't export `runtime`. The default is Node, which Supabase's service role and Resend need, and `edge` is deprecated.
- `export const maxDuration = 60`.

## 7. Duration

| | Default | Maximum |
|---|---|---|
| Hobby | 300 s | 300 s |
| Pro | 300 s | 800 s |

These figures assume Fluid compute, which is on by default.

About 60 emails go out in one Resend batch call, which takes seconds. A 60 s `maxDuration` is generous.

Not verified this session: Resend's batch cap (believed to be 100 messages a call) and its idempotency-key support. Task 7 already sends the key `portal-digest/<weekStart>`. Check both before the first live send.

## 8. Local testing

Crons are plain API routes, so curl them with and without the bearer. Nothing fires on its own locally. Clock logic is unit-tested with an injected `now`. Task 7 already covers January 4, March 15 and November 8, 2027.

## Proposed approach

- `vercel.json` has both crons on `/api/portal/digest`. The route is GET-only, with `force-dynamic`, `maxDuration = 60`, no `runtime` export, and `no-store`.
- Guard order:
  1. A missing secret or a bad bearer returns 401 (constant-time compare).
  2. Digest not enabled returns 200 `disabled`.
  3. Not Monday in the Toronto 7 o'clock hour returns 200 `not-time`.
  4. The claim is lost returns 200 `already-sent`.
  5. Send, then finish.
- No minute check, which makes Hobby's precision safe.
- The admin page is preview-only, with no send button, as the plan says. Missed-run recovery is a question for Dwayne (open question 3).
- `CRON_SECRET` is created in Production, then we redeploy. It's never committed.
- `PORTAL_DIGEST_ENABLED` stays unset until Dwayne gives a separate written OK for live sends.

## Open questions for Dwayne

1. Which Vercel plan is the `corex-creative` team on? Hobby works if a digest landing between 7:00 and 7:59 AM is fine. Pro lands it at 7:00.
2. If a Monday is missed (Vercel never retries), should we (a) skip that week, (b) send it by hand, or (c) widen the window to 7 AM to noon? We recommend (b): a protected manual trigger that still respects the weekly claim.
3. Who hears about a failed digest? Vercel won't alert on its own. We suggest a short failure email to you.
4. Should the first live run go only to your address before staff get it? This is already gated behind `PORTAL_DIGEST_ENABLED` and your separate OK.

## Unconfirmed

- Vercel "Schedules" with timezones, and whether Hobby gets it.
- Function limits with Fluid compute switched off.
- The Hobby non-commercial wording.
- Resend's batch cap and idempotency support.
- The current plan of the `corex-creative` Vercel team.

## 9. Caching the public `/events` page in Next 16

Installed: `next@16.4.6`. Sources are the bundled docs in `node_modules/next/dist/docs/01-app/`, cited by file.

### What the repo does today

- `next.config.ts` has no `cacheComponents` flag. The model is the previous one, so `export const revalidate` is supported.
- `createPortalAdminClient()` (`src/lib/portal/supabase/admin.ts`) calls `createClient(url, secretKey, { persistSession: false })` from `@supabase/supabase-js`. It reads no cookies and no headers. It throws if `SUPABASE_SECRET_KEY` is unset, and `portalEnv()` throws `PortalEnvError` if the URL or publishable key is missing.
- Four calendar actions in `src/lib/portal/calendar/actions.ts` call `revalidatePath("/events")` (the `PUBLIC_CALENDAR` constant) when a public event is created, edited or removed.
- `src/proxy.ts` matches only `/portal/:path*` and `/api/portal/:path*`, so it doesn't touch `/events`.

### The two options compared

| | Segment `revalidate = 900` | `"use cache"` + `cacheLife` + `cacheTag` |
|---|---|---|
| Needs `cacheComponents`? | No. It is the default model. | Yes. `use cache` only works with `cacheComponents: true` (`cacheComponents.md`). |
| Supported with the flag on? | Removed. "`dynamic`, `dynamicParams`, `revalidate`, and `fetchCache` removed when Cache Components is enabled" (`route-segment-config/index.md`, v16.0.0 row). Routes still exporting `revalidate` error (`migrating-to-cache-components.md`). | n/a |
| 15-minute refresh | `export const revalidate = 900`, a literal. `60 * 15` is invalid: "needs to be statically analyzable" (`caching-without-cache-components.md`). | `cacheLife({ revalidate: 900 })`, or the built-in `default` profile, which is already 15 minutes server-side. |
| `revalidatePath("/events")` | Works. This is the documented ISR path (`incremental-static-regeneration.md`, `caching-without-cache-components.md`, "revalidatePath"). | The docs call `revalidatePath` "unchanged" under Cache Components, but they only document tag-based invalidation for `use cache` data (`use-cache.md` "On-demand revalidation"). Nothing I found says `revalidatePath` expires a `use cache` function's entry. Treat it as unproven and add a tag. |
| Code change for the four actions | None. | Add `updateTag("events")` (Server Actions only) beside each `revalidatePath("/events")`. |
| Runtime and build risk | Low. | Turning the flag on is sitewide. Every route is validated, `runtime` exports are rejected, and `new Date()` in a prerender fails the build. The whole marketing site would need auditing for one page. |

### Gotchas

1. **A cookie or header read anywhere in the render makes the page dynamic.** `cookies()`, `headers()` and `searchParams` are the request-time APIs (`04-glossary.md`). The admin client reads none of them, so it is safe. Do not swap in `createPortalServerClient` (the SSR client from `supabase/server.ts`), which reads cookies. Also check that `src/app/layout.tsx` and anything under `/events` doesn't call `cookies()`, `headers()` or `connection()`. One call in the root layout would make every route dynamic and turn `revalidate` into a no-op.
2. **Supabase uses `fetch`, and the route's `revalidate` becomes its default.** The docs say a `fetch` with no `cache` option "is fetched once during `next build` if it is reachable before any Request-time API" (`caching-without-cache-components.md`), and the segment `revalidate` sets the default for the route. Confirm in `next build` output that `/events` shows as static with a 15m revalidate, not as `ƒ`.
3. **Missing env at build.** With no Supabase vars, `createPortalAdminClient()` throws and the build would fail. Catch only `PortalEnvError` (and the missing-secret error), render the empty state, and let every other error throw. The page is then prerendered empty at build, and the first request after 15 minutes regenerates it once the env exists at runtime.
4. **Do not swallow real query errors.** "If an error is thrown while attempting to revalidate data, the last successfully generated data will continue to be served" (`incremental-static-regeneration.md`). A catch-all that returns an empty list would cache an empty page for 15 minutes. Throw on a Supabase error so the old page stays up.
5. **Dev never caches.** "In Development, Pages are always rendered on-demand" (`caching-without-cache-components.md`). Test with `next build && next start`.
6. **`revalidatePath` is lazy.** From a Server Action it refreshes immediately for the person viewing that path. For everyone else the regeneration happens on the next visit (`revalidatePath.md`).
7. **Indexable.** Static rendering doesn't change `robots`. Keep `metadata.robots` unset (or `index: true`) on the page and keep `/events` out of any `Disallow`.
8. **Service role stays server-only.** The page runs on the server and returns plain rows. Select only the public columns, because the service role bypasses RLS. Filter on `visibility = 'public'` in the query itself.

### Recommendation

Use the segment config. It needs no flag, no change to the four actions, and `revalidatePath("/events")` is documented to work with it. Moving to `use cache` would mean enabling `cacheComponents` for the whole site to solve a problem we don't have.

```tsx
// src/app/events/page.tsx (server component, no "use client")
import type { Metadata } from "next";
import { createPortalAdminClient } from "@/lib/portal/supabase/admin";
import { PortalEnvError } from "@/lib/portal/env";

export const revalidate = 900; // literal; 60 * 15 is rejected

export const metadata: Metadata = { title: "Events" }; // no robots key: indexable

async function loadPublicEvents() {
  let client;
  try {
    client = createPortalAdminClient();
  } catch (err) {
    if (err instanceof PortalEnvError || (err instanceof Error && err.message.startsWith("SUPABASE_SECRET_KEY"))) {
      return []; // env missing (build, preview): render the empty state
    }
    throw err;
  }
  const { data, error } = await client
    .from("events") // use the real table and public-columns list
    .select("id, title, starts_at, ends_at, location")
    .eq("visibility", "public")
    .gte("ends_at", new Date().toISOString())
    .order("starts_at");
  if (error) throw error; // keeps the last good page instead of caching a blank one
  return data;
}

export default async function EventsPage() {
  const events = await loadPublicEvents();
  return events.length === 0 ? <EmptyState /> : <EventList events={events} />;
}
```

The `gte(... new Date())` filter is evaluated at regeneration time, so a finished event can show for up to 15 minutes. That fits the requirement. The four actions already call `revalidatePath("/events")`, so edits show on the next visit.

Verify after building: `next build` lists `/events` as static with `Revalidate 15m`, then `curl -sI` against `next start` shows `x-nextjs-cache: HIT` on the second request. Run it once with the Supabase env vars unset to prove the empty state builds.

### Questions for Dwayne

1. Should an event that ended earlier today still show until midnight, or drop off at its end time? The filter above drops it at its end time, within 15 minutes.

## 10. Ending a suspended person's Supabase sessions

Installed: `@supabase/auth-js@2.120.0`. Sources: Context7 `/supabase/supabase` (Supabase docs), the Supabase sessions guide, and the installed `GoTrueAdminApi.ts`.

### Findings

1. **`auth.admin.signOut(jwt, scope)` can't take a user id.** The installed signature is `signOut(jwt: string, scope = 'global')`, and scopes are `'global' | 'local' | 'others'`. Supabase's reference says it "takes the target user's access token (JWT), not a user ID." `global` revokes every session for that user. Our server doesn't hold the suspended person's JWT, so this call isn't usable for a suspension. Sources: `node_modules/@supabase/auth-js/src/GoTrueAdminApi.ts` line 140, `lib/types.ts` line 2411, and the Supabase reference for `auth.admin.signOut`.
2. **Deleting `auth.sessions` rows works, but we can't do it from the app.** The `auth` schema isn't exposed through the Data API, and the service-role client in `src/lib/portal/supabase/admin.ts` talks to PostgREST, not raw SQL. It would need a `security definer` function in the `supabase/` migrations that runs `delete from auth.sessions where user_id = $1`, callable by the service role only. The Supabase docs say "when a user signs out, the sessions affected by the sign-out are removed from the database entirely" (sessions guide), and that deleting a user "cascades to `auth.sessions` and invalidates the user's refresh tokens" (managing-user-data guide). I could not confirm in the official docs that `auth.refresh_tokens.session_id` cascades on a direct session delete. From memory of the GoTrue migrations it does, but check it before relying on it: `select confdeltype from pg_constraint where conrelid = 'auth.refresh_tokens'::regclass and contype = 'f';` (`c` means cascade).
3. **A ban blocks refresh, and it does not revoke sessions.** The `user_banned` error is returned "when a request (such as `auth.refreshSession()` with a refresh token) is made for a user whose `banned_until` property is still active" (auth error codes). The docs also say a ban "only blocks sign-in for its duration and does not revoke existing sessions" (managing-user-data guide). So with `BAN_FOREVER` (`876000h`, already in `src/lib/portal/admin/auth-admin.ts`), the person can't refresh or sign in again. The existing session rows stay, and they're harmless because each refresh fails.
4. **An issued access token stays valid until `exp`.** "Access Tokens of revoked sessions remain valid until their expiry time, encoded in the `exp` claim" (signing-out guide). The default is one hour, and the docs say values over an hour are discouraged and under five minutes should be avoided (sessions guide). So the worst case is up to 60 minutes unless the project's JWT expiry was changed. Check it under Auth, Sessions in the dashboard.
5. **What closes that window is a live status check, not the JWT.** `getClaims()` only verifies signature and expiry, so "an unexpired token stays valid even when the session behind it was revoked" (server-side advanced guide). Our RLS helper `portal.is_approved()` reads `public.profiles.status` on every query (`supabase/migrations/20261214000100_portal_identity.sql`, line 78), and `src/proxy.ts` calls `portal.my_access()` on each portal request and signs the person out when status is `suspended` or `declined` (`src/lib/portal/access.ts`, line 190). A suspended person holding a valid JWT therefore gets redirected by the proxy and gets no rows from approved-only tables.

### Is ban + proxy sign-out + RLS already enough?

Yes for the portal's own data, with one gap to name. Within the one-hour token window:

- Proxy pages: blocked, because `my_access()` returns the suspended status.
- Portal tables behind `is_approved()`: no rows.
- The gap is any table, storage bucket or RPC whose policy checks only `auth.uid()` or the `authenticated` role and not `is_approved()`. Those would still answer until `exp`. This needs a grep of the policies by the agent working in `supabase/`, and I did not touch that folder.
- After the window: refresh fails with `user_banned`.

### Recommendation

Keep the current approach: set the profile to `suspended`, apply `BAN_FOREVER`, and let the proxy sign the person out. Don't add a session-deleting function. It would tidy up dead rows but close no real hole, and it adds a `security definer` function that touches the `auth` schema. Two small steps are worth doing instead: confirm every policy and storage rule goes through `is_approved()`, and confirm JWT expiry is 3600 seconds or less. If the policy audit finds a gap you want closed instantly, add the `session_id` check against `auth.sessions` on those specific operations, which the Supabase docs recommend for sensitive paths.

### Questions for Dwayne

1. Is an hour of residual token life acceptable for a suspended person, given that approved-only data is already blocked? If not, we can set the JWT expiry to 15 minutes in the dashboard. It costs a few more refreshes and needs no code.

## Dwayne's answers (December 14, 2026): note APPROVED for Task 8
1. The `corex-creative` team is on **Pro**: the digest lands at 7:00 AM Toronto (within the minute).
2. Missed Monday: **(b)**, a protected manual "send this week's digest" for admins (aal2), still bound by the weekly claim.
3. Failure alerts go to **Dwayne** by a short email.
4. The first live run goes **only to Dwayne** before staff get it.

### Dwayne's answers (December 14, 2026): section 9 APPROVED for Task 10
- Approach approved: segment `export const revalidate = 900`, no `cacheComponents`, `revalidatePath("/events")` unchanged.
- A finished event stays up until **midnight Toronto time** on the day it ends (option b), not until its end time.
