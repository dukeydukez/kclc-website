# Staff birthdays and preferred names: design

December 16, 2026. Status: revised after critic review; Dwayne's answers folded in.

## Intent
KCLC wants to celebrate its staff. Today nobody in the portal knows when anyone's birthday is, and everyone is shown by their legal full name even when the church calls them "Sis. Monique" or "Deacon Ray". This feature asks every approved staff member, once, for their birthday and what they like to be called, then says "Happy Birthday" on the day, on the portal home page and on the staff calendar.

## Decisions
**By Dwayne, December 16, 2026**
- **What's collected:**
  - birthday month and day;
  - an optional year;
  - an optional preferred name.
- **The screen:**
  - Each approved staff member sees one screen at their next portal visit, and can't use the portal until they answer it.
  - "I'd rather not share" is a full answer for the birthday.
  - Nobody is signed out to make this happen.
  - Pending, declined and suspended people never see it.
  - People change their answers later on My account.
- **Who sees what:**
  - All approved staff see month and day.
  - **Only super admins see the year.** The database enforces this with `portal.can_manage_people()`.
- **On the day:**
  - The portal home shows "Happy Birthday, <preferred name>!", using the Toronto date.
  - No email and no pastor list.
  - It's computed when the page loads, with no cron.
- **Calendar:**
  - Birthdays show on the portal staff calendar, always.
  - The private phone feed includes them only when that person turns on **"Include birthdays"** in their calendar feed settings. It's off by default.
  - Birthdays never appear on the public `/events` page or any public feed.
- **February 29:** these birthdays show on February 28 in non-leap years.
- **Who never appears:** people who declined, and suspended people.
- **Preferred name** is used in four places only: the shout-out, the calendar entry, the home greeting and the directory card. Full names stay everywhere else.
- **Year range:** 1900 to the current year. No minimum age.
- **Screen copy, approved:** "Staff see the month and day on the home page, calendar and directory. Only super admins see the year."
- **Access:** approved staff only, never volunteers.

**Decided by the coordinator (flagged for Dwayne's awareness)**
- **When someone is suspended or declined** (including through offboarding), their birthday, year, preferred name and answered stamp are cleared at once, not after 24 months. Birthdays are cosmetic, so there's no reason to keep them. If the person is reinstated, they see the About you screen again.
- **Super admins can clear someone's preferred name** from the person page. This guards against impersonation (for example, someone choosing "Pastor John"). The change is audited.

## Goals
- Every approved staff member has answered within their next visit.
- A shared birthday shows on the home shout-out on the day, on the staff calendar (month, agenda and day panel), on the directory card, and in the private feed of anyone who opted in.
- Changing or withdrawing a birthday takes effect everywhere on the next page load or feed refresh, because nothing is copied anywhere.

## Non-goals
- No birthday emails, digest lines or push notifications.
- No age shown anywhere, to anyone.
- No admin editing of someone's birthday. Super admins can only clear a preferred name.
- No preferred name in the forum, plans, admin lists or audit views.
- No new fields at sign-up.

## Anti-goals (a failure even if it works)
- A birth year reaching anyone other than the person and super admins, through any API call, not only the UI.
- A birthday on the public website, in the public calendar RPC, or in a search engine.
- Someone forced to give a birthday. Under PIPEDA a birthday isn't needed to run the portal, so declining must be as easy as sharing.
- A suspended person's birthday or name celebrated anywhere.
- Old birthdays lingering in the audit log after someone withdraws one.
- A deploy that locks staff out because the app shipped before the migration.

## The gate: proxy, not layout
**Chosen: `src/proxy.ts` and `src/lib/portal/access.ts`.**

| | Approach | Trade-off | Picked? |
|---|---|---|---|
| A | A proxy decision: `decidePortalAccess` gains a `details_required` redirect, fed by `details_answered_at` from `portal.my_access()` | The proxy already calls `my_access()` on every portal request, so there's no extra round trip. It runs on every page request, every client navigation, every server action posted to a `/portal` path and every `/api/portal` call. It's pure, unit-tested, and already holds the same kind of rule (the two-step setup gate) | **Yes** |
| B | A portal layout redirect | Next 16's guide warns against it: layouts don't re-render on client navigation (Partial Rendering), and a layout doesn't stop sibling segments or server actions from running (`node_modules/next/dist/docs/01-app/02-guides/authentication.md`, "Layouts and auth checks") | No |
| C | A restrictive RLS policy on every portal table | It would touch about 25 tables, and a bug locks every staff member out. The gate protects no data: an approved person may read the portal either way | No |

How it works:
- `approvedDecision` keeps its order: the pending page, then `/portal/security/*` (always allowed), then the two-step gate, then the new rule. Admins with two-step due finish two-step first, because `set_my_details` needs `mfa_satisfied()`.
- **Not answered:** every portal path except `/portal/about-you` and `/portal/security/*` redirects to `/portal/about-you?next=<page>` (built with `withNext` and `safePortalNext`). API paths get `403 { error: "forbidden", reason: "details_required" }`. The cron and feed routes stay exempt.
- **Answered:** `/portal/about-you` redirects to `/portal`.
- **Fail-soft on a schema mismatch.** If the `my_access()` row has no `details_answered_at` key at all (the app deployed before the migration), the proxy treats the person as answered and logs a notice. A key that's present but null means not answered. This keeps a deploy-order mistake from locking everyone out. The rollout order below prevents the mistake in the first place.
- **Pending people never reach the rule.** The proxy sends them to `/portal/pending` first, and `set_my_details` refuses anyone who isn't approved.
- **Existing staff** start with `details_answered_at` null, so each approved person sees the screen on their next request.

Server-side enforcement: the proxy is server code that runs on each request. The save path is enforced in the database: `portal.set_my_details` checks approval and two-step itself, and a trigger refuses direct writes to the new columns through the API.

Known limit, accepted: Next server actions can be posted to any route, and the proxy matcher covers only `/portal` and `/api/portal`. Someone who hasn't answered could call an existing portal action through a non-portal path. Every portal action checks its caller and RLS decides the data, so nothing is exposed. The gate is a completion step, not a data boundary.

## Data design
One migration, `supabase/migrations/20261223000100_portal_staff_birthdays.sql`.

**Columns on `public.profiles`** (all nullable):
| Column | Rule |
|---|---|
| `preferred_name text` | 1 to 60 characters, trimmed; no control, invisible-format or bidi characters (the same set `src/lib/portal/linkify.ts` rejects). Null means use the full name |
| `birthday_month smallint` | 1 to 12 |
| `birthday_day smallint` | A real day for that month, with Feb 29 allowed |
| `birth_year smallint` | 1900 to 2100 in the constraint; the RPC also refuses a year after the current Toronto year. Only with a month and day, and Feb 29 needs a leap year |
| `details_answered_at timestamptz` | Stamped by `set_my_details`. Null means the screen is still due |

The check constraints use plain arithmetic, not `make_date`, so a bad row raises 23514:
- month and day are both set or both null;
- the day is at most 29, 30 or 31 depending on the month;
- a year needs a month and day;
- Feb 29 with a year needs `year % 4 = 0 and (year % 100 <> 0 or year % 400 = 0)`.

**`calendar_feeds.include_birthdays boolean not null default false`.** The owner sets it through a new `grant update (include_birthdays) on public.calendar_feeds to authenticated` (the existing grant is column-scoped).

**Year-hiding, enforced in the database.** This follows the house pattern for email, phone and `show_online`:
- `grant select (preferred_name, birthday_month, birthday_day)` to `authenticated`. RLS already limits staff to approved rows.
- No column grant on `birth_year` or `details_answered_at`. A staff member who selects `birth_year` gets 42501.
- `portal.my_details()`: the caller's own five values.
- `portal.birth_years()` returns `(profile_id, birth_year)` for approved people with a year, only when `portal.can_manage_people()` is true. Anyone else gets zero rows. The directory calls it for everyone, and only super admins get anything back.
- `portal.admin_profile_facts()` (`20261215001500`, already `can_manage_people()`-gated) is dropped and recreated with `birthday_month`, `birthday_day`, `birth_year`, `preferred_name` and `details_answered_at`, then re-granted. The admin person page reads it.
- `portal.my_access()` is dropped and recreated with `details_answered_at` added, then re-granted, as `20261215000300_portal_digest.sql` did.

**Writes.**
- **The trigger.** A before-update trigger, `portal.guard_profile_details()`, has two jobs:
  - When `status` moves to `suspended` or `declined`, it nulls all five columns. This is the immediate clearing, and it covers `offboard_person` and any direct status change.
  - Otherwise it refuses changes to the five columns from `authenticated` or `anon` (42501).
- **`portal.set_my_details(p_preferred_name text, p_month int, p_day int, p_year int)`**, security definer:
  - refuses unless the caller is approved and `mfa_satisfied()`;
  - validates every rule above, including the character set (22023);
  - updates only the caller's row and stamps `details_answered_at`.
- **`portal.admin_clear_preferred_name(p_profile uuid)`**, security definer:
  - requires `can_manage_people()`;
  - refuses an unknown profile with 22023;
  - nulls the name and writes an audit row;
  - known limit: the person can set the same name again, and the `profile.details` audit row shows when they do.

**Audit.**
- `set_my_details` writes one `profile.details` row whose detail records what changed, never the values: `{ first_answer, preferred_name_changed, birthday: shared|not_shared, year: shared|not_shared }`. The audit log outlives a deleted profile, so it must never hold a birthday someone later withdrew.
- `admin_clear_preferred_name` writes `profile.preferred_name_cleared` with the super admin as actor and the person as target.
- The suspension clear isn't audited separately, because the status change is.
- Both actions get labels in `ACTION_LABELS` (`src/app/portal/admin/audit/page.tsx`).

**Retention.**
- Suspension or decline clears the fields immediately.
- Anything left goes with the profile through `portal.prune_stale_records()` (`20261222000400_portal_retention.sql`).
- Nothing else holds a copy, because the shout-out, calendar and feed are computed from the row.

## Reading birthdays
A pure module, `src/lib/portal/birthdays/`, holds the date rules so every surface agrees:
- `celebrationDate`: Feb 29 becomes Feb 28 in non-leap years;
- `birthdaysOn`: who to celebrate on a date;
- `birthdayOccurrences`: one all-day entry per person per year in a window;
- `displayName`: the preferred name, or the full name;
- `formatBirthday`: uses a static month table, never local time;
- `safeName`: renders names through `oneLine` (`src/lib/portal/names.ts`) and strips `\p{Cf}`.

Who appears: status `approved`, with month and day set. Every query filters `status = 'approved'` explicitly, because a super admin's RLS also returns suspended rows. A failed birthday read is cosmetic everywhere. The surface leaves birthdays out and logs the failure. It never fails the home page or the calendar month, and never 503s the feed.

| Place | Read as | What shows |
|---|---|---|
| Home shout-out | Signed-in user (RLS) | "Happy Birthday, <name>!" for each person whose celebration date is today in Toronto. The birthday person's own card adds a personal line. Nothing renders on days with no birthdays |
| Home greeting | Signed-in user | "Good morning, Sis. Monique": the whole preferred name, or else the first name from `firstName(fullName)` |
| Staff calendar | Signed-in user | All-day chips showing the name and a cake mark (screen readers hear "<name>, birthday"; Design Office round 1, Dec 16) in the month grid, the day panel and the agenda. They're kept apart from events: not links, and left out of priorities, clashes, the queue and "N events shown". The screen-reader day summary counts them, empty states account for them, and the month legend explains the chip |
| Private feed `/api/portal/calendar/[token]` | Service role (the token is the credential) | Only when the owner turned on "Include birthdays". One VEVENT per person per year: `DTSTART;VALUE=DATE`, an exclusive `DTEND` (the next day), UID `birthday-<profile id>-<yyyy>@kclcministries.org`, title only. The select list never names `birth_year` |
| Directory card | Signed-in user | "Birthday: March 4". When a preferred name is set it leads the card ("Sis. Monique") with the full name underneath, and search matches either (Dwayne, Dec 16). Super admins also see the year |
| Admin person page | Super admin | The birthday with the year, "Not shared" or "Not answered yet", the preferred name, and a "Clear preferred name" button |
| Public `/events` and `portal.public_calendar` | Never | Birthdays aren't rows in `events`. Tests prove it (below) |

## The "About you" screen
Route `/portal/about-you`. It's a bare page with no shell, like `/portal/pending`, and it uses the existing portal components and colours: navy `#131430`, gold `#F1C22A`, burgundy `#692638`.
- **Name:** "What should we call you?", pre-filled with their full name. Optional.
- **Birthday:**
  - month and day selects plus an optional year;
  - or a clearly equal choice, "I'd rather not share";
  - neither choice is pre-selected.
- **The approved copy:** "Staff see the month and day on the home page, calendar and directory. Only super admins see the year."
- **Save and exit:**
  - one Save button; either answer clears the gate and returns them to `next`;
  - a sign-out link, so nobody is trapped.
- **Page mechanics:**
  - the page awaits `searchParams`;
  - the success `redirect()` is called outside any try/catch;
  - its dev preview calls `notFound()` in production.
- **On My account:**
  - an "About you" section with the same fields;
  - the calendar feed section gains the "Include birthdays" switch, off by default, with the line "Adds staff birthdays (month and day only) to your phone calendar."

**Validation (Zod, `src/lib/portal/birthdays/schema.ts`)**, re-checked by the RPC and the constraints:
- `birthday` is either `{ share: false }`, or `{ share: true, month, day, year? }`;
- the date must exist;
- the year runs from 1900 to the current Toronto year;
- the name is trimmed, blank becomes null, and it's at most 60 characters;
- names refuse `/[\u0000-\u001f\u007f\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff]/`. Regexes are always written with `\uXXXX` escapes, never with literal invisible characters;
- `next` goes through `safePortalNext`.

## Data rules (Gate 1, corex-secure-build)
- **`docs/security/SECURITY-PLAN.md`, section 3**, gets two rows:
  - Birthday month, day and year (optional): to celebrate staff birthdays. Month and day are visible to approved staff on home, calendar and directory, and in opted-in feeds. The year is visible to the person and super admins only (`portal.birth_years()`, `admin_profile_facts`, no column grant). Cleared at once on suspension or decline, or when the person picks "I'd rather not share". Otherwise deleted with the profile.
  - Preferred name and `details_answered_at`: approved staff see the name; super admins can clear it; the same deletion rules apply.
- **Section 4:** the feed line below.
- **`scripts/types-header.txt`** documents that `birth_year` and `details_answered_at` have no column grant.
- **`src/app/privacy/page.tsx`:**
  - the staff portal paragraph adds "your birthday (month and day, and the year only if you choose to give it) and the name you like to be called, if you share them";
  - a retention line: "You can remove your birthday or preferred name at any time on My account, and we clear them when an account is suspended."

## The calendar feed and personal phones
A feed with "Include birthdays" on puts names and month-and-day birthdays into a personal phone calendar, outside the church's control. A calendar app may keep old copies after a birthday is withdrawn.

The feed URL is a bearer token and can be forwarded. These controls answer that:
- the switch is off by default, so only people who choose it carry the data;
- the token is random, 43 or more characters;
- it serves nothing unless its owner is approved right now (and has TOTP for leadership and above);
- the owner can rotate it, a super admin can revoke it, and offboarding removes it;
- responses are `private` and `noindex`;
- birthdays in it never carry the year.

## Rollout
1. Dwayne approves the migration push.
2. Push the migration.
3. Verify in the SQL editor:
   - `select * from portal.my_access() limit 0;` must list `details_answered_at`;
   - `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name in ('preferred_name','birthday_month','birthday_day','birth_year','details_answered_at');` must return 5 rows;
   - `select has_column_privilege('authenticated', 'public.profiles', 'birth_year', 'select');` must be `false`.
4. Only then merge and deploy the app. The migration must be applied and verified before the app is merged to main, because merging to main deploys.

Fail-soft is narrow. It covers only the proxy's About you gate (`detailsAnsweredFrom` counts a missing key as answered, and logs once) and the cosmetic birthday reads (home, calendar, and the feed's `include_birthdays` read, which falls back to no birthdays on 42703). The Directory and My account (including the feed's birthday switch) select the new columns directly and fail without the migration. Fail-soft is not a substitute for step 3.

## Tests that prove the rules
**PGlite**
- Staff `select birth_year` is refused with 42501.
- `birth_years()` returns nothing for staff, admins and leadership, and the years for a super admin at aal2.
- Direct writes to the five columns raise 42501.
- The constraints raise 23514 on Feb 30 and on Feb 29, 2023.
- `set_my_details`:
  - refuses pending and suspended callers;
  - refuses bad dates, a future year, long names and invisible characters;
  - stamps the answered time and writes a value-free audit row.
- Suspending or offboarding clears all five columns.
- `admin_clear_preferred_name` is super-admin-only and audited.
- `portal.public_calendar()` returns nothing new after birthdays are set.

**Unit**
- The Feb 28 rule.
- Toronto midnight edges.
- Every gate decision, including the fail-soft missing key.
- The feed only with the switch on: approved and shared only, no year, kept under a ministry filter, and omitted (not 503) on a read failure.
- A static test that nothing under `src/lib/events/` or `src/app/events/` imports the birthdays module.

## Review
- Code review and security review before merge.
- A Design Office round: the Idea and Campaign head with murray-lens on the shout-out and the calendar chip, and the screen standards checklist on the About you screen and the account sections, at 390 and 1440 px.

## Open questions for Dwayne
None open. Questions 1 to 5 from the first draft are answered above, with the coordinator's two additions flagged.
