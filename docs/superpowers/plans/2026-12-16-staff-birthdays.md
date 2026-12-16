# Staff Birthdays and Preferred Names Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every approved staff member answers a one-time "About you" screen (a preferred name, and a birthday month and day with an optional year, or "I'd rather not share"). Shared birthdays are celebrated on the portal home page and the staff calendar, and in phone feeds that opt in. The year is visible only to super admins.

**Architecture:**
- **Data:**
  - One migration adds five nullable `profiles` columns and `calendar_feeds.include_birthdays`.
  - Staff read month, day and preferred name through column grants.
  - `birth_year` is readable only through `can_manage_people()`-gated definer RPCs.
  - Writes go through `portal.set_my_details`.
  - A trigger clears all five fields when someone is suspended or declined.
- **Gate:** `portal.my_access()` gains `details_answered_at`. The proxy's pure `decidePortalAccess` redirects approved people who haven't answered to `/portal/about-you`. It's fail-soft when the key is missing.
- **Reading:** birthdays are never stored as events. A pure module turns profile rows into shout-outs, calendar chips and feed VEVENTs at read time.

**Tech Stack:** Next.js 16.4.6 (App Router, `src/proxy.ts`, server actions), Supabase Postgres with RLS, TypeScript strict, Zod 4, Vitest with PGlite (`src/test/pg`), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-staff-birthdays-design.md`

**Branch:** `feat/staff-birthdays` (worktree `kclc-website-birthdays`), rebased onto `main` after `fix/security-launch` merges.

## Global Constraints
- **Approved staff only.**
  - Every new RPC checks approval and `portal.mfa_satisfied()`.
  - Birthday reads filter `status = 'approved'` explicitly, because a super admin's RLS also returns suspended rows.
  - Pending, declined and suspended people never see the screen and never appear.
- **The year is super admins only.**
  - There's no column grant on `birth_year` or `details_answered_at`.
  - The year is read only through `portal.my_details()` (own row), `portal.birth_years()` and `portal.admin_profile_facts()`. Both of those are gated on `portal.can_manage_people()`.
  - In the app, `requireSuperAdmin()`, never `requireAdmin()`.
  - Service-role selects name their columns and never include `birth_year`.
- **Birthdays are never rows in `events`.** Nothing under `src/lib/events/` or `src/app/events/` imports `src/lib/portal/birthdays/`.
- **The phone feed includes birthdays only when `calendar_feeds.include_birthdays` is true.** It's off by default. The portal calendar always shows them.
- **Birthday reads are cosmetic.** On a failure, omit the birthdays and log. Never fail the home page or the calendar month, and never 503 the feed.
- **Feb 29 rule:** in a non-leap year a Feb 29 birthday is celebrated on Feb 28.
- **Dates are Toronto dates.** Use `torontoDate` (`src/lib/portal/access.ts`) or `torontoDateString` (`src/lib/portal/calendar/zone.ts`). `formatBirthday` uses a static month table.
- **Preferred name** appears only in the shout-out, the calendar chip, the home greeting and the directory card. Names render through `oneLine` (`src/lib/portal/names.ts`) with `\p{Cf}` stripped.
- **Regexes** use `\uXXXX` escapes, never literal invisible characters.
- **SQL:**
  - Refusals raise 42501, bad arguments 22023, failed checks 23514.
  - Definer functions use `set search_path = ''`. Revoke first, then grant explicitly.
  - Follow the comment-header style of `20261222000400_portal_retention.sql`.
- **Migrations are local only**, tested in PGlite, until the Task 9 rollout. Never use `--remote` before then. `database.types.ts` is hand-edited, with RPC Args typed `| null` where SQL accepts null.
- **Code:**
  - Zod at every boundary. No `console.log` (use `logPortalFailure`/`logPortalNotice`).
  - No `transition-all`, no default Tailwind blue.
  - Tap targets are 44 px or more.
  - Use the existing portal components (`src/components/portal/ui.tsx`, `AuthCard.tsx`) and KCLC colours: navy `#131430`, gold `#F1C22A`, burgundy `#692638`.
- **Copy:**
  - Canadian English, no em dashes.
  - Screen copy, verbatim: "Staff see the month and day on the home page, calendar and directory. Only super admins see the year."
- **Tests:** a test that passes before its implementation exists is labelled `guard:` in its name, so a reviewer knows it's a regression guard, not RED evidence.
- **Commits:** use `git -c user.email=dwayne@corexcreative.com`, a conventional message, and the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No push.

## Review Focus
1. **Year leak.** For staff, admins and leadership, `select birth_year` errors with 42501, and `birth_years()` returns nothing. Owner: Task 1.
2. **Gate ordering and fail-soft.** Two-step comes before About you. A missing `details_answered_at` key counts as answered (and is logged). A null value counts as not answered. Owner: Task 3.
3. **Open redirect.** `next` goes through `safePortalNext` both in the proxy and in the action. Owner: Tasks 3 and 4.
4. **Suspended people celebrated.** The clearing trigger plus `status = 'approved'` filters. Owner: Tasks 1, 5 and 6.
5. **Midnight.** At 11:30 p.m. Toronto time on March 3 (04:30 UTC on March 4), March 4 birthdays are not shown yet. Owner: Task 2.
6. **Public leak and feed opt-in.** `public_calendar()` and `/events` never show birthdays, and the feed carries none unless the switch is on. Owner: Task 6.
7. **Deploy order.** The migration ships before the app. Owner: Task 9.

---

### Task 0: Rebase onto main after `fix/security-launch` merges

**Files:** none.

- [ ] **Step 1:** Confirm `fix/security-launch` is merged. Run `git fetch origin` and `git log origin/main --oneline | head`. Look for the retention and member-role commits. If it isn't merged, stop and tell the controller.
- [ ] **Step 2:** Commit the spec and this plan (`docs(portal): staff birthdays spec and plan`), then run `git rebase origin/main`.
- [ ] **Step 3:** Confirm the future state is present:
  - `ls supabase/migrations | tail` shows `20261222000100` through `20261222000900`;
  - `grep -n status_changed_at src/lib/portal/database.types.ts` matches;
  - `src/app/privacy/page.tsx` and `docs/security/SECURITY-PLAN.md` exist;
  - `src/proxy.ts` has `pageCsp`.
- [ ] **Step 4:** Run `npm ci`, `npx tsc --noEmit` and `npm test`. Expected: PASS before any change.

### Task 1: Migration: columns, guard, clearing, RPCs

**Files:**
- Create: `supabase/migrations/20261223000100_portal_staff_birthdays.sql`, `src/test/pg/birthdays.test.ts`

**Interfaces:**
- Produces:
  - **Columns** on `public.profiles`, all nullable:
    - `preferred_name text`;
    - `birthday_month smallint`;
    - `birthday_day smallint`;
    - `birth_year smallint`;
    - `details_answered_at timestamptz`.
  - **Column** `calendar_feeds.include_birthdays boolean not null default false`. The existing update grant (`20261214000300_portal_calendar.sql:302`) is column-scoped, so add `grant update (include_birthdays) on public.calendar_feeds to authenticated;`. The owner then sets it under the existing RLS.
  - **Constraints** (arithmetic only, so violations raise 23514):
    - `profiles_preferred_name_len`: `char_length(preferred_name) between 1 and 60`;
    - `profiles_birthday_pair`: `(birthday_month is null) = (birthday_day is null)`;
    - `profiles_birthday_valid`: `birthday_month between 1 and 12 and birthday_day between 1 and case when birthday_month = 2 then 29 when birthday_month in (4,6,9,11) then 30 else 31 end`;
    - `profiles_birth_year_valid`: `birth_year is null or (birthday_month is not null and birth_year between 1900 and 2100 and (not (birthday_month = 2 and birthday_day = 29) or (birth_year % 4 = 0 and (birth_year % 100 <> 0 or birth_year % 400 = 0))))`.
  - **Grants:** `grant select (preferred_name, birthday_month, birthday_day) on public.profiles to authenticated`. No grant on `birth_year` or `details_answered_at`.
  - **`portal.guard_profile_details()`**, a before-update trigger function (invoker):
    1. If `new.status in ('suspended','declined')` and `old.status` differs, set all five columns to null and return `new`, whoever the writer is.
    2. Else if `current_user` is `authenticated` or `anon` and any of the five changed, raise 42501 "set through portal.set_my_details".
  - **`portal.set_my_details(p_preferred_name text, p_month int, p_day int, p_year int) returns void`**, definer:
    - 42501 unless `is_approved()` and `mfa_satisfied()`;
    - trims the name, and stores a blank name as null;
    - 22023 for:
      - a name over 60 characters;
      - a name matching `[[:cntrl:]]`, or containing any code point in the `linkify.ts:13` set (U+00AD, U+061C, U+180E, U+200B to U+200F, U+202A to U+202E, U+2060 to U+2064, U+2066 to U+206F, U+FEFF). Write it in SQL as `p_preferred_name ~ '[\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff]'` (Postgres regex accepts `\uXXXX`), never with literal characters;
      - month without day, or an impossible date;
      - a year without a birthday;
      - a year outside 1900 to `extract(year from (now() at time zone 'America/Toronto'))`;
    - updates the caller's row and stamps `details_answered_at = now()`;
    - inserts audit `profile.details` with detail `{first_answer, preferred_name_changed, birthday: shared|not_shared, year: shared|not_shared}`, with no names or dates.
  - **`portal.my_details()`** returns `table (preferred_name text, birthday_month smallint, birthday_day smallint, birth_year smallint, details_answered_at timestamptz)` for the caller's row.
  - **`portal.birth_years()`** returns `table (profile_id uuid, birth_year smallint)` for approved people with a year, only when `portal.can_manage_people()`. Otherwise zero rows.
  - **`portal.admin_profile_facts(p_profile uuid default null)`** is dropped and recreated with its current columns plus `preferred_name, birthday_month, birthday_day, birth_year, details_answered_at`. Re-grant as in `20261215001500`.
  - **`portal.admin_clear_preferred_name(p_profile uuid) returns void`**, definer:
    - 42501 unless `can_manage_people()`;
    - 22023 for an unknown `p_profile`, matching `offboard_person`;
    - sets `preferred_name = null`;
    - audits `profile.preferred_name_cleared` (actor is the caller, target is the person);
    - known limit: the person can set the same name again through `set_my_details`. The `profile.details` audit row (`preferred_name_changed: true`) shows when they do.
  - **`portal.my_access()`** is dropped and recreated with its current columns plus `details_answered_at timestamptz`. Re-grant as in `20261215000300_portal_digest.sql`.
  - **Privileges:** revoke all on the new and recreated functions from `public, anon, authenticated`. Grant execute to `authenticated, service_role`. The trigger function gets no execute grant.

- [ ] **Step 1: Write the failing PGlite tests** in `src/test/pg/birthdays.test.ts` (`createTestDb`, `asUser`, `asService`):
  - **Reads:**
    - `approved staff read another approved person's preferred name, month and day`;
    - `staff selecting birth_year is refused with 42501`;
    - `birth_years returns no rows for staff, leadership and a content admin at aal2`;
    - `birth_years returns approved people's years for a super admin at aal2, never suspended people`;
    - `admin_profile_facts returns birthday, year, preferred name and details_answered_at to a super admin only`;
    - `my_details returns only the caller's own row`.
  - **Constraints and direct writes:**
    - `direct update of any of the five columns by authenticated raises 42501`;
    - `a super admin's direct update of someone else's birthday raises 42501`;
    - `the migration role inserting Feb 30, or Feb 29 with 2023, raises 23514; Feb 29 with 2000 succeeds`.
  - **`set_my_details`:**
    - `shares month and day, stamps details_answered_at, and my_access returns it`;
    - `with nulls (rather not share) clears an earlier birthday and stamps details_answered_at`;
    - `refuses pending and suspended callers with 42501`;
    - `refuses Feb 30, month 13, a month without a day, Feb 29 with 2023, a year after this Toronto year and 1899 with 22023`;
    - `refuses a 61-character name, U+0007, U+202E and U+200B with 22023, and accepts "Sis. Monique"`;
    - `writes one profile.details audit row with no name or date in detail`.
  - **Clearing and feed opt-in:**
    - `suspending a person through offboard_person clears all five columns`;
    - `declining clears all five; reinstating leaves details_answered_at null`;
    - `admin_clear_preferred_name: 42501 for an admin, 22023 for an unknown profile, clears and audits for a super admin at aal2`;
    - `calendar_feeds.include_birthdays defaults to false and the owner can set it`.
- [ ] **Step 2:** Run `npx vitest run src/test/pg/birthdays.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Write the migration.
- [ ] **Step 4:** Run `npx vitest run src/test/pg`. Expected: every suite PASSES, including `retention`, `offboarding`, `super-admin` and `final-hardening` with the recreated functions.
- [ ] **Step 5:** Commit `feat(portal): birthday and preferred name columns, super-admin-only year`.

### Task 2: Types, date rules and validation

**Files:**
- Create:
  - `src/lib/portal/birthdays/dates.ts` + `dates.test.ts`;
  - `src/lib/portal/birthdays/schema.ts` + `schema.test.ts`.
- Modify:
  - `src/lib/portal/database.types.ts`:
    - the five `profiles` columns and `calendar_feeds.include_birthdays`;
    - the `my_access` and `admin_profile_facts` return shapes;
    - `set_my_details` with Args `p_preferred_name: string | null`, `p_month: number | null`, `p_day: number | null`, `p_year: number | null`;
    - `my_details`, `birth_years` and `admin_clear_preferred_name`.
  - `scripts/types-header.txt`: a note that `birth_year` and `details_answered_at` appear in the types but have no column grant, so read them through the RPCs.

**Interfaces:**
- Produces in `dates.ts`:
  - `type BirthdayPerson = { id: string; fullName: string; preferredName: string | null; month: number; day: number }`;
  - `isLeapYear(year)`;
  - `isValidMonthDay(month, day, year?)`;
  - `celebrationDate(month, day, year): string` (`YYYY-MM-DD`; Feb 29 becomes Feb 28 in non-leap years);
  - `birthdaysOn(todayYmd, people)`, sorted by display name with `localeCompare(..., "en-CA")`;
  - `birthdayOccurrences(people, fromYmd, toYmd): { key: string; profileId: string; date: string; title: string }[]`, where `key` is `birthday-<id>-<yyyy>` and `title` is `Happy Birthday, <displayName>`;
  - `safeName(value: string): string` (`oneLine`, then strip `/\p{Cf}/gu`);
  - `displayName(preferred, full)`, which applies `safeName`;
  - `formatBirthday(month, day, year?)`, from a static `MONTHS` array ("March 4", "March 4, 1980");
  - `toBirthdayPeople(rows)`, which keeps approved rows with a month and day only.
- Produces in `schema.ts`:
  - `PREFERRED_NAME_MAX = 60`;
  - `INVISIBLE = /[\u0000-\u001f\u007f\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff]/` (escapes only);
  - `detailsSchemaFor(currentYear: number)`: a discriminated union on `birthday.share`, with a `superRefine` using `isValidMonthDay` and the year range 1900 to `currentYear`;
  - `detailsInputFromForm(formData)`.

- [ ] **Step 1: Write the failing tests:**
  - `celebrationDate(2, 29, 2027)` is `2027-02-28`, and `celebrationDate(2, 29, 2028)` is `2028-02-29`;
  - `birthdaysOn("2027-02-28", [feb28, feb29])` returns both, and `birthdaysOn("2028-02-28", ...)` returns only feb28;
  - `birthdayOccurrences` from Dec 15 to Jan 15 gives the Dec 31 and Jan 1 people once each, with the right years in their keys;
  - `torontoDate(Date.parse("2027-03-04T04:30:00Z"))` is `2027-03-03`, and `birthdaysOn` with that date excludes March 4;
  - `displayName(null, "Monique Brown")` and `displayName("Sis. Monique", ...)`; `safeName` strips U+202E and folds a newline;
  - `formatBirthday(3, 4)` and `formatBirthday(3, 4, 1980)`, with the same output under `TZ=Pacific/Kiritimati`;
  - `toBirthdayPeople` drops suspended, pending, declined and month-null rows;
  - schema:
    - accepts `{ share: false }` with a blank name;
    - refuses Feb 30, Feb 29 with 2023, 1899 and `currentYear + 1`;
    - refuses 61 characters, U+0007 and U+202E;
    - accepts "Sis. Monique".
- [ ] **Step 2:** Run `npx vitest run src/lib/portal/birthdays`. Expected: FAIL.
- [ ] **Step 3:** Implement. Pure modules, no I/O.
- [ ] **Step 4:** Run `npx vitest run src/lib/portal/birthdays` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(portal): birthday date rules and validation`.

### Task 3: The gate in the proxy

**Files:**
- Modify:
  - `src/lib/portal/access.ts` + `access.test.ts`;
  - `src/proxy.ts` + `src/proxy.test.ts`;
  - `src/lib/portal/shell/nav.ts` + `nav.test.ts` (add `/portal/about-you` to `BARE_PREFIXES`).

**Interfaces:**
- Consumes: `my_access().details_answered_at` (Task 1).
- Produces:
  - `export const ABOUT_YOU = "/portal/about-you"`;
  - `AccessInput.detailsAnswered?: boolean` (undefined or false means not answered);
  - `DenyReason` gains `"details_required"` and `"details_done"`;
  - in `approvedDecision`, after the two-step check:
    - if not answered, then `under(path, ABOUT_YOU)` is allowed and anything else gets `redirect(withNext(ABOUT_YOU, i), "details_required")`;
    - if answered and on About you, `redirect(PORTAL_HOME, "details_done")`;
  - `apiDenial` maps `details_required` to 403;
  - `proxy.ts` exports a pure helper, `detailsAnsweredFrom(row)`:
    - a row without the `details_answered_at` key returns `true` and calls `logPortalNotice("my_access has no details_answered_at; migration not applied")`;
    - a present key returns `Boolean(value)`;
    - an undefined or null row (no profile row) returns `false`. The pending rule already decides that case.
- Next 16 check before editing: read `node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md` and `node_modules/next/dist/docs/01-app/02-guides/authentication.md` ("Optimistic checks with Proxy", "Layouts and auth checks"). Add no layout redirect.

- [ ] **Step 1: Update the test builders, then write the failing tests.**
  - In `access.test.ts`, the `staff()` builder gets `detailsAnswered: true`, so existing tests keep their meaning.
  - In `proxy.test.ts`, the `signedIn()` my_access row gets `details_answered_at: "2026-12-20T00:00:00Z"`.
  - New tests:
    - `unanswered on /portal/calendar redirects to /portal/about-you?next=%2Fportal%2Fcalendar`;
    - `detailsAnswered undefined is not answered` and `detailsAnswered false is not answered`;
    - `unanswered on /portal/about-you and /portal/security/setup is allowed`;
    - `an admin with two-step due and unanswered goes to MFA setup first`;
    - `answered on /portal/about-you redirects to /portal`;
    - `pending and unanswered goes to /portal/pending`;
    - `suspended and unanswered is signed out`;
    - `unanswered on /api/portal/search gives 403 details_required`;
    - `guard: the digest, storage sweep, word draft and calendar feed routes stay exempt`;
    - `a next of //evil.com is reduced to /portal`;
    - proxy: `a row with details_answered_at null redirects to about-you`;
    - proxy: `a row without the key allows /portal and logs a notice`;
    - proxy: `detailsAnsweredFrom(undefined) and detailsAnsweredFrom(null) return false`;
    - nav: `showsPortalShell("/portal/about-you")` is false.
- [ ] **Step 2:** Run `npx vitest run src/lib/portal/access.test.ts src/proxy.test.ts src/lib/portal/shell/nav.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the same command and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(portal): one-time About you gate in the proxy`.

### Task 4: About you screen, save action, My account sections

**Files:**
- Create:
  - `src/app/portal/about-you/page.tsx`;
  - `src/components/portal/birthdays/AboutYouForm.tsx` + test;
  - `src/lib/portal/birthdays/actions.ts` + test;
  - `src/lib/portal/birthdays/load.ts` + test;
  - `src/app/portal/preview/about-you/page.tsx`.
- Modify:
  - `src/components/portal/account/AccountScreen.tsx` (an "About you" section);
  - `src/components/portal/account/CalendarFeedSection.tsx` + test (the "Include birthdays" switch);
  - `src/lib/portal/account/load.ts` + test (`details`, `feed.includeBirthdays`);
  - `src/lib/portal/account/actions.ts` + test (`setFeedBirthdays`);
  - `src/app/portal/preview/account`;
  - `src/components/portal/preview-forms.test.tsx`.

**Interfaces:**
- Consumes: `detailsSchemaFor`, `detailsInputFromForm`, `displayName` (Task 2); `set_my_details` and `my_details` (Task 1); `safePortalNext`; the `ActionResult` and `fieldErrorsOf` pattern from `src/lib/portal/account/actions.ts`.
- Produces:
  - `loadMyDetails()` returns `{ kind: "ok"; details: MyDetails; fullName: string } | { kind: "signed_out" } | { kind: "error" }`, where `MyDetails = { preferredName; month; day; year; answered }`;
  - `saveMyDetails(formData): Promise<ActionResult>`:
    - validates with Zod, then calls the RPC on the user-session client;
    - maps 22023 to "Check the highlighted fields." and anything else to the generic copy;
    - with a `next` field, calls `redirect(safePortalNext(next))` after the try/catch, never inside it;
    - otherwise `revalidatePath("/portal/account")` and "Saved.";
  - `setFeedBirthdays(on: boolean): Promise<ActionResult>`:
    - `z.boolean()`;
    - updates the caller's own `calendar_feeds` row;
    - with no feed row, returns "Create your calendar link first.";
  - `AboutYouForm`, with props `{ mode: "gate" | "account"; fullName; initial: MyDetails; next?; preview? }`:
    - the name field is pre-filled with `initial.preferredName ?? fullName`;
    - month and day selects (day options follow the month; Feb shows 29) and an optional year (`inputMode="numeric"`);
    - a "Share my birthday" / "I'd rather not share" radio pair with no default. Save is blocked until one is chosen;
    - the approved copy, verbatim;
    - field errors with `role="alert"`;
    - in preview it never calls an action;
  - the page `/portal/about-you`:
    - `await connection()`, then `const { next } = await searchParams`;
    - an AuthCard-style frame;
    - a sign-out link using the existing `SignOutButton`;
    - `Alert` on `signed_out` or `error`;
  - the preview page calls `notFound()` when `process.env.NODE_ENV === "production"`, as the other preview routes do;
  - the "Include birthdays" switch is off by default, with the line "Adds staff birthdays (month and day only) to your phone calendar.", and is disabled until a feed exists.

- [ ] **Step 1: Write the failing tests:**
  - `saveMyDetails` with `share: false` calls the RPC with null month, day and year;
  - a shared birthday passes numbers;
  - 22023 maps to the field copy, and database text is never returned;
  - the redirect uses `safePortalNext`, so `https://evil.com` becomes `/portal`;
  - signed out returns the session-ended copy;
  - `loadMyDetails` maps `details_answered_at` to `answered`;
  - `setFeedBirthdays(true)` updates only `include_birthdays` on the caller's row, and refuses a non-boolean;
  - the form:
    - Feb 29 is offered for February;
    - the date fields hide on "I'd rather not share";
    - Save is blocked without a choice;
    - the name is pre-filled;
    - the copy is present;
    - the sign-out link is present on the gate;
    - the preview never calls an action (add it to the `preview-forms` table);
  - `CalendarFeedSection` shows the switch off by default;
  - the preview page calls `notFound()` in production.
- [ ] **Step 2:** Run the new tests. Expected: FAIL.
- [ ] **Step 3:** Implement with `ui.tsx` primitives and brand colours only.
- [ ] **Step 4:** Run `npm test` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(portal): About you screen, account section and feed birthday switch`.

### Task 5: Home shout-out and greeting, directory, admin person page

**Files:**
- Create:
  - `src/lib/portal/birthdays/people.ts` (server-only reader) + test;
  - `src/components/portal/home/BirthdayShoutout.tsx` + test.
- Modify:
  - home: `src/lib/portal/home/select.ts` + `select.test.ts` (`greetingFor`, `HomeData.birthdays`), `src/lib/portal/home/load.ts` + `load.test.ts`, `src/components/portal/home/HomeView.tsx` + test;
  - directory: `src/lib/portal/directory/load.ts`, `view.ts` + tests, `src/components/portal/directory/DirectoryScreen.tsx` + test;
  - admin: `src/lib/portal/admin/person-load.ts` (`loadPerson`) + test, the person page under `src/app/portal/admin/people/[id]` and its screen component, `src/lib/portal/admin/actions.ts` + test (`clearPreferredName`);
  - `src/app/portal/preview/fixtures.ts` and the home and directory previews.

**Interfaces:**
- Consumes: `toBirthdayPeople`, `birthdaysOn`, `displayName`, `formatBirthday` (Task 2); `birth_years`, `admin_profile_facts` and `admin_clear_preferred_name` (Task 1); `requireSuperAdmin` (`src/lib/portal/admin/guard.ts`); `firstName` (`src/lib/portal/names.ts`).
- Produces:
  - **Birthday reader:**
    - `BIRTHDAY_COLUMNS = "id, full_name, preferred_name, birthday_month, birthday_day, status"`;
    - `readBirthdayPeople(supabase): Promise<BirthdayPerson[]>` queries `.eq("status", "approved").not("birthday_month", "is", null).limit(1000)`. It's cosmetic: an error logs and returns `[]`.
  - **Greeting:** `greetingFor(now: Date, fullName: string | null | undefined, preferredName: string | null | undefined): string` uses the whole preferred name, else `firstName(fullName)`, else no name. There's no `greetingName` field. `readOwnName` selects `full_name, preferred_name`.
  - **Shout-out data:** `HomeData.birthdays: { id: string; name: string; isViewer: boolean }[]` for `birthdaysOn(torontoDate(now), people)`.
  - **`BirthdayShoutout`:**
    - renders nothing for `[]`;
    - otherwise "Happy Birthday, <name>!" per person;
    - the viewer's own card adds "Happy birthday from all of us at Kingsway.";
    - `role="status"`;
    - motion only on `transform` and `opacity`, respecting `prefers-reduced-motion`.
  - **Directory:**
    - cards gain `birthday: string | null` ("March 4"), `preferredName: string | null` (shown as "Goes by …"; since Dec 16 it leads the card instead, full name underneath), and `birthYear: number | null`;
    - `loadDirectory` adds the three columns to its select and calls `db.schema("portal").rpc("birth_years")` unconditionally inside its existing `Promise.all`. Only super admins get rows, so there's no `requireAdmin` round trip;
    - a failed `birth_years` read leaves the years null and logs. It doesn't fail the directory.
  - **Admin person page:**
    - `loadPerson` reads the new `admin_profile_facts` columns and shows "Birthday: March 4, 1980", "Not shared" or "Not answered yet", plus the preferred name;
    - `clearPreferredName(profileId)`, a server action with `requireSuperAdmin()`, a Zod uuid, and a call to the RPC, which audits. A button shows only when a preferred name is set.

- [ ] **Step 1: Write the failing tests:**
  - `greetingFor(morning, "Monique Brown", "Sis. Monique")` is "Good morning, Sis. Monique";
  - `greetingFor(morning, "Monique Brown", null)` is "Good morning, Monique";
  - home on `2027-02-28T15:00:00Z` with a Feb 29 person and a suspended Feb 28 row lists only the Feb 29 person;
  - at `2027-03-04T04:30:00Z` a March 4 person isn't listed;
  - a declined person is never listed;
  - `isViewer` is set;
  - a birthday read failure still renders Home without the card;
  - `BirthdayShoutout` handles empty, two people, and the viewer's own card;
  - the directory card shows "Birthday: March 4" and "Goes by Sis. Monique" (now: "Sis. Monique" as the heading, full name underneath) for staff, and "March 4, 1980" when `birth_years` returns a row;
  - `loadDirectory` makes exactly one `birth_years` call and no `requireAdmin` call;
  - `BIRTHDAY_COLUMNS` excludes `birth_year`;
  - `loadPerson` maps "Not answered yet";
  - `clearPreferredName` refuses without a super admin and calls the RPC with one.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(portal): birthday shout-out, preferred greeting, directory and person page`.

### Task 6: Staff calendar, opt-in feed, public leak tests

**Files:**
- Modify:
  - calendar data: `src/lib/portal/calendar/screen.ts` + `screen.test.ts` (`MonthScreen.birthdays`), `src/lib/portal/calendar/load.ts` (`loadMonth`);
  - calendar UI:
    - `src/components/portal/calendar/MonthGrid.tsx` (chip and legend entry near line 170);
    - `src/components/portal/calendar/CalendarView.tsx` (the DayPanel near line 24 and the Agenda near line 46: birthdays rendered, empty state, the screen-reader `daySummary`, "N events shown" counting events only);
    - `CalendarView.test.tsx`;
  - feed:
    - `src/lib/portal/calendar/feed.ts` + `feed.test.ts`;
    - `src/lib/portal/calendar/ics.ts` + `ics.test.ts`;
    - `src/app/api/portal/calendar/[token]/route.ts` + `route.test.ts`;
  - `src/app/portal/preview/calendar` fixtures.
- Create: `src/test/pg/birthdays-public.test.ts`, `src/lib/events/no-birthdays.test.ts`.

**Interfaces:**
- Consumes: `birthdayOccurrences`, `toBirthdayPeople` (Task 2); `readBirthdayPeople`, `BIRTHDAY_COLUMNS` (Task 5); `calendar_feeds.include_birthdays` (Task 1).
- Produces:
  - **`MonthScreen.birthdays`:**
    - shape: `{ key: string; date: string; title: string }[]` for the grid window, never inside `items`;
    - `loadMonth` reads birthday people alongside the events. A failure gives `birthdays: []` plus a log; the month still loads.
  - **Display:**
    - a non-link chip (a gold cake or gift mark on navy) in the grid, the day panel and the agenda;
    - an empty day with only birthdays doesn't show the "nothing on" empty state;
    - `daySummary` says, for example, "2 events, 1 birthday";
    - "N events shown" counts events only;
    - the legend explains the chip.
  - **Feed reads:**
    - `FeedDeps.findFeed` returns `includeBirthdays: boolean`;
    - `FeedDeps.loadBirthdays: () => Promise<BirthdayPerson[]>`. The route implements it with the service role as `.from("profiles").select(FEED_BIRTHDAY_COLUMNS).eq("status", "approved").not("birthday_month", "is", null)`, where `FEED_BIRTHDAY_COLUMNS` equals `BIRTHDAY_COLUMNS`.
  - **Feed output:**
    - `feedResponse` calls `loadBirthdays` only after the owner checks pass and only when `includeBirthdays` is true;
    - a throw gives no birthdays plus a log, never a 503;
    - entries go to `buildIcs` as a separate `allDay` list.
  - **`buildIcs(events, calName, now, allDay: AllDayEntry[] = [])`:**
    - `AllDayEntry = { uid: string; date: string; title: string }`;
    - each becomes `DTSTART;VALUE=DATE:<yyyymmdd>`, `DTEND;VALUE=DATE:<next day>` (exclusive), `UID:<uid>@kclcministries.org` and an escaped `SUMMARY`;
    - no DESCRIPTION, LOCATION or URL, and never "(Proposed)";
    - added regardless of the ministry filter.
  - **No RRULE.** One VEVENT per year keeps the Feb 28 rule exact.

- [ ] **Step 1: Write the failing tests:**
  - **Month screen and UI:**
    - `buildMonthScreen` for February 2027 puts a Feb 29 person on `2027-02-28`, and for February 2028 on `2028-02-29`;
    - birthdays aren't in `items` or `countPriorities`;
    - `loadMonth` with a failing birthday read still returns `ok` with `birthdays: []`;
    - CalendarView:
      - the day panel and agenda list the chip;
      - a birthday-only day has no empty-state text;
      - `daySummary` includes "1 birthday";
      - "N events shown" ignores birthdays;
      - the legend entry is present;
      - the chip has no link.
  - **Feed:**
    - with `includeBirthdays: false`, no birthday is in the output and `loadBirthdays` isn't called;
    - with it true:
      - `SUMMARY:Happy Birthday, Sis. Monique` appears, with `DTSTART;VALUE=DATE` and `DTEND;VALUE=DATE` on the next day;
      - the output contains no four-digit birth year from the fixtures;
      - birthdays are kept under a ministry filter;
      - a suspended row passed through `toBirthdayPeople` is excluded;
    - an unknown token gives 404 without calling `loadBirthdays`;
    - a `loadBirthdays` throw still gives 200 with the events;
    - `FEED_BIRTHDAY_COLUMNS` excludes `birth_year`.
  - **ics:** an all-day entry spanning Dec 31 to Jan 1 gets `DTEND` `20280101`.
  - **PGlite `birthdays-public.test.ts`:** after three approved people share birthdays, one of them today, `portal.public_calendar(now, now + 400 days)` as the service role returns the same rows as before, and none whose title contains "Birthday".
  - **`no-birthdays.test.ts`:** reads every `.ts`/`.tsx` under `src/lib/events/` and `src/app/events/` and asserts none references `portal/birthdays` or `birthday_month`.
- [ ] **Step 2:** Run `npx vitest run src/lib/portal/calendar src/components/portal/calendar src/app/api/portal/calendar src/test/pg/birthdays-public.test.ts src/lib/events`. Expected: FAIL.
- [ ] **Step 3:** Implement. Never write birthdays into `events`.
- [ ] **Step 4:** Run `npm test` and `npx tsc --noEmit`, then check the calendar preview at 390 px wide with the e2e overflow suite. Expected: PASS, 0 overflow.
- [ ] **Step 5:** Commit `feat(portal): birthdays on the staff calendar and opt-in feed`.

### Task 7: Data rules, privacy, audit labels and e2e

**Files:**
- Modify:
  - `docs/security/SECURITY-PLAN.md` (section 3: two rows; section 4: the feed line; section 2: the super admin row notes the year and the preferred-name clear);
  - `src/app/privacy/page.tsx` + `page.test.tsx`;
  - `docs/portal/ACCESS-POLICY-DRAFT.md`;
  - `src/app/portal/admin/audit/page.tsx` + test (`ACTION_LABELS`);
  - `e2e/portal.spec.ts` (gate).

**Interfaces:**
- Produces:
  - **Data table rows** with the spec's "Data rules" text. Each states:
    - why it's needed;
    - who sees it (naming `portal.birth_years()` and `admin_profile_facts`);
    - when it's deleted: at once on suspension or decline, on "I'd rather not share", or else with the profile through `portal.prune_stale_records()`.
  - **Threat map:** the feed carries names and month-and-day birthdays only for people who opted in. The token is forwardable; the controls are listed in the spec.
  - **Privacy page:**
    - the staff portal paragraph adds "your birthday (month and day, and the year only if you choose to give it) and the name you like to be called, if you share them";
    - the retention list gains "You can remove your birthday or preferred name at any time on My account, and we clear them when an account is suspended.".
  - **Access policy line:** "Birthdays are optional. Staff see the month and day; only super admins see the year. A super admin can clear a preferred name that could mislead, for example a title the person doesn't hold."
  - **`ACTION_LABELS`:**
    - `"profile.details": "Birthday or name updated"`;
    - `"profile.preferred_name_cleared": "Preferred name cleared"`.
  - **e2e:** sign-in fixtures in `e2e/portal.spec.ts` are answered accounts. One new test signs in as an unanswered approved account, lands on `/portal/about-you`, chooses "I'd rather not share", and reaches `/portal`.
    - The test skips without the staging env vars, as the suite does today.
    - Staging needs the birthdays migration applied first.
    - Its test person must answer About you straight after approval, or every later step lands on the gate.
- [ ] **Step 1:** Add the failing assertions: the two privacy lines, and both audit labels.
- [ ] **Step 2:** Run `npx vitest run src/app/privacy src/app/portal/admin/audit`. Expected: FAIL.
- [ ] **Step 3:** Edit the pages, docs and e2e spec.
- [ ] **Step 4:** Run `npm test`, then the e2e portal suite on a free port (`lsof -i :3100` first). Expected: PASS.
- [ ] **Step 5:** Commit `docs(portal): birthday data rules, privacy notice, audit labels and e2e gate`.

### Task 8: Reviews, Design Office and verification (controller)

- [ ] **Step 1: Full checks.**
  - Run `npx tsc --noEmit`, `npm test`, `npm run lint` (report only; 28 errors already exist) and `npm run build`.
  - Run the e2e overflow and portal suites on a free port, with the About you, home, calendar and directory preview routes added to `e2e/overflow.spec.ts`.
  - Expected: PASS, 0 overflow, every tap target 44 px or more.
- [ ] **Step 2: Code review.** Dispatch `code-reviewer` on `git diff origin/main...HEAD`. Fix every CRITICAL and HIGH finding, and MEDIUM where cheap. Re-run Step 1.
- [ ] **Step 3: Security review.** Dispatch `security-reviewer` with Review Focus items 1 to 7, the migration, the feed route and the proxy change. It must try the year leak as staff, leadership and a content admin in PGlite. Fix findings, then re-run Step 1.
- [ ] **Step 4: Design Office round** (`corex-creative-council`, "The Design Office"). Capture from the dev previews (`PORTAL_PREVIEW_FIXTURES=1`), at 390 and 1440 px:
  - About you: empty, with "rather not share" chosen, and with an error;
  - the My account About you section and the feed switch;
  - home with one shout-out, with two, and with the viewer's own;
  - the calendar month, day panel and agenda with chips and the legend;
  - a directory card with a birthday and a preferred name;
  - the person page.

  Then:
  - run the stranded-word and overflow machine check first;
  - run the Idea and Campaign head with murray-lens on the shout-out and the chip, and the screen standards checklist on About you and the account sections;
  - fix to SHIP;
  - stamp `kclc/LEDGER.md` with `Design Office: SHIP`.
- [ ] **Step 5: Verifier pass.** Dispatch `verifier` to check each spec goal against the code and the evidence, including a walk-through on `next dev`:
  - an unanswered staff fixture lands on About you;
  - "I'd rather not share" returns to `next`;
  - a birthday set on My account shows on the calendar;
  - the feed has no birthdays until the switch is on.

  Prove the server with `curl -s -o /dev/null -w "%{http_code}"`.
- [ ] **Step 6:** Commit the fixes. Don't push or merge. Report to Dwayne.

### Task 9: Rollout (only after Dwayne approves)

**Files:** none (operations). Each step waits for Dwayne's explicit go-ahead; no agent message counts as approval.

- [ ] **Step 1:** Confirm `fix/security-launch` and its migrations (`20261222000100` to `000900`) are live in the Canada Central project: `npx supabase migration list`.
- [ ] **Step 2:** With Dwayne's approval, push `20261223000100_portal_staff_birthdays.sql` (`npx supabase db push`).
- [ ] **Step 3 (hard pre-merge gate):** Verify the schema before any app deploy. Merging to `main` deploys, so Step 4 doesn't start until all three checks below pass and the result is recorded. Fail-soft covers only the proxy gate and the cosmetic birthday reads; the Directory and My account (including the feed's birthday switch) break without the migration. In the SQL editor:
  - `select * from portal.my_access() limit 0;` must list `details_answered_at`;
  - `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name in ('preferred_name','birthday_month','birthday_day','birth_year','details_answered_at');` must return 5 rows;
  - `select has_column_privilege('authenticated', 'public.profiles', 'birth_year', 'select');` must be `false`.
- [ ] **Step 4:** Gate: Step 3 passed (migration applied and verified with the Step 3 SQL). Only then merge `feat/staff-birthdays` to `main` (`git remote -v` first) and let Vercel deploy. Check the deployment is Ready.
- [ ] **Step 5:** Smoke test production as a staff account:
  - `/portal` redirects to `/portal/about-you`;
  - answering returns to the portal;
  - `curl -s -o /dev/null -w "%{http_code}" https://kclcministries.org/events` returns 200, and the page has no "Birthday" text.

  Record the result in `kclc/LEDGER.md`. If the proxy logs "migration not applied", stop and re-check Step 3.
