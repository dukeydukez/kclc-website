# KCLC Staff Portal (Phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a private, approval-gated portal at kclcministries.org/portal, live on December 31, 2026. It gives staff and ministry leaders sign-in, ministry updates, a shared calendar with booking approval, a file library and an opt-in leader directory.

**Architecture:** the portal is a route tree inside the existing Next.js 16 app (`src/app/portal`).
- Supabase provides authentication, Postgres and private storage. Row-level security (RLS) in the database is the real access guard. The proxy (`src/proxy.ts`) refreshes sessions and routes people to sign-in, pending, or the two-factor screens.
- Pure logic (access decisions, calendar maths, themes) lives in `src/lib/portal/**` and is unit-tested.
- SQL migrations live in `supabase/migrations` and are tested against in-process Postgres (PGlite) with Supabase's `auth` and `storage` schemas stubbed.

**Tech Stack:** Next.js 16, React 19, TypeScript strict, Tailwind v4, `@supabase/ssr` 0.12.7, `@supabase/supabase-js` 2.120.0, Resend, Cloudflare Turnstile, Zod 4, Vitest, `@electric-sql/pglite` 0.6.3, `@playwright/test` 1.66.0, `supabase` CLI 3.6.0.

**Spec:** `docs/superpowers/specs/2026-12-13-staff-portal-design.md`. Research: `docs/research/2026-12-13-supabase-portal.md`.

**Branch:** `feat/staff-portal`. No pushes without Dwayne's go-ahead. Pushes to main follow the repo rules.

**Out of scope here (Phase 2 plan, January 4–8):** the forum, the 2027 plan tracker, the weekly digest and the public website calendar. Leave no stubs for them beyond the `visibility = 'public'` value the spec already requires.

## Global Constraints

- **Location:** the portal lives at `/portal`. Every portal page is `noindex, nofollow` and stays out of the public nav. The footer links "Staff Portal" to `/portal`.
- **Brand tokens:** navy `#131537`, burgundy `#6B2640`, gold `#E8B820`, off-white `#F5F5F0` (already in `globals.css` as `--color-*`). No default Tailwind blue or indigo. Animate only `transform` and `opacity`, and never use `transition-all` in new code.
- **Timezone:** all dates display in `America/Toronto`. Store `timestamptz`.
- **Copy and dates:**
  - Dates read Month Day, Year (December 31, 2026).
  - Canadian spelling (-ize, colour, centre).
  - No em dashes in user-facing copy.
- **Scripture:** any verse on screen is KJV and labelled "(KJV)".
- **2027 monthly themes (exact):** Jan Consecration, Feb Love & Missions, Mar Life Management, Apr Relationship, May Health, Jun Evangelism, Jul Faith, Aug Family, Sep Outreach, Oct Leadership, Nov Worship, Dec Prophetic.
- **Manifest priorities (exact labels):** Manifest Growth, Manifest Provision, Manifest Impact.
- **Support teams (exact):** Operations, Events, Media, Administration.
- **Locations seeded:** Main church area (bookable), Off-site, Online.
- **Quarterly all-staff dates seeded as key dates:** January 31, April 25, July 25 and October 31, 2027. Label them "All-staff meeting (proposed)".
- **Roles:** church-wide `admin | leadership | staff | member`. Per ministry `lead | team`. "Leadership-or-above" means admin or leadership.
- **Two-factor:** required for admin and leadership from `profiles.mfa_required_from` (a date). Optional for everyone else.
- **Idle sign-out:** 12 hours in shared mode, 30 days when "Keep me signed in on this device" is ticked.
- **Lead-time flag:** an event that needs Media or Events support and starts within 21 days.
- **Uploads:** 50 MB maximum. Allowed: PDF, Office (doc/docx/xls/xlsx/ppt/pptx), images (jpeg/png/webp/heic), audio (mp3/m4a/wav) and video (mp4/mov). Downloads always go through short-lived signed URLs with `download: true`.
- **Folders seeded:** Templates & Forms (all), Brand & Media (all), Policies (all), 2027 Vision (all), Meeting Notes (leadership), Board & Finance (leadership).
- **Secrets:** read only through `src/lib/portal/env.ts`, never hardcoded. Every new key goes into Vercel (Production and Preview), `.env.example` and the central env register.
- **Logging:** no `console.log`. Use `console.error` and `console.warn` only for real failures, matching the existing announcements code.
- **Tests:**
  - `npm test` (Vitest) must pass after every task.
  - `npm run build` must pass after every UI task.
  - New pure logic gets unit tests first.

## Review Focus

1. **Stale sessions.** A pending, declined or suspended person who still holds a valid session calls the database directly. RLS must return nothing. *Test in Task 2.*
2. **Guessed file paths.** A staff member requests a Leadership-only file by guessing its storage path. The storage policy must refuse. *Test in Task 3.*
3. **Repeating-event clashes.** A weekly event in the main church area clashes with a one-off booking months later. The warning must name it. *Test in Task 9.*
4. **Daylight saving and month edges.** An event at 7:00 PM on March 14, 2027 (the day Toronto springs forward) must show 7:00 PM in the portal and in the .ics feed. An event at 11:30 PM on January 31, 2027 must get January's theme, not February's. *Tests in Tasks 9 and 11.*
5. **Hostile uploads.** A `.html` or `.svg` upload, or a 60 MB file, must be rejected by the server action and by the bucket configuration. No file may ever be served inline. *Test in Task 12.*

---

### Task 0: Accounts and keys (needs Dwayne; runs alongside Tasks 1–3)

This is a checklist, not code. Mark each item with the date it was done.

- [ ] Dwayne signs in with a KCLC-owned account and creates the Supabase project "kclc-portal" in **Canada (Central)**. Put it on Pro before December 28.
- [ ] Auth settings:
  - email confirmations on;
  - site URL `https://kclcministries.org`;
  - redirect URLs `https://kclcministries.org/portal/auth/confirm`, the Vercel preview pattern and `http://localhost:3000/portal/auth/confirm`;
  - TOTP MFA enabled;
  - minimum password length 10;
  - leaked-password protection on (Pro).
- [ ] Resend under the KCLC account: verify the `kclcministries.org` sending domain. Dwayne adds the DNS records at stableserver.net. Then set it as Supabase's custom SMTP, sender `KCLC Staff Portal <portal@kclcministries.org>`.
- [ ] Brand the Supabase auth email templates (confirm sign-up, magic link, reset password) with the KCLC logo and Canadian copy.
- [ ] Environment variables in Vercel (Production and Preview) and in `.env.local`:
  - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`;
  - `PORTAL_EMAIL_FROM`, `PORTAL_RESEND_API_KEY` (from the KCLC Resend account), `PORTAL_SITE_URL`.

  File them in the central env register.
- [ ] Once Task 2's migrations exist: `npx supabase link --project-ref <ref>`, then `npx supabase db push`. Regenerate `src/lib/portal/database.types.ts` with `npx supabase gen types typescript --project-id <ref>`, and fix any drift from the hand-written version.
- [ ] Seed data from Dwayne:
  - the ministries and their leads;
  - the Leadership group (the pastors and Patrick);
  - extra admins.

  Load these with `supabase/seed/ministries.sql`, written when the list arrives.

### Task 1: Foundations

**Files:**
- Create: `src/lib/portal/env.ts`, `src/lib/portal/env.test.ts`
- Create: `src/lib/portal/supabase/server.ts`, `src/lib/portal/supabase/browser.ts`, `src/lib/portal/supabase/admin.ts`
- Create: `src/components/SiteChrome.tsx`, `src/components/SiteChrome.test.tsx`
- Create: `src/app/portal/layout.tsx` (noindex metadata, minimal shell for now)
- Modify: `src/app/layout.tsx` (wrap `<Navigation/>` and `<Footer/>` in `SiteChrome`), `package.json`, `.env.example`

**Interfaces:**
- Produces:
  - `portalEnv(): PortalEnv`, with fields `{ supabaseUrl, publishableKey, secretKey?, emailFrom, resendKey?, siteUrl }`. It throws a named error listing the missing keys.
  - `createPortalServerClient(): Promise<SupabaseClient<Database>>`
  - `createPortalBrowserClient(): SupabaseClient<Database>`
  - `createPortalAdminClient(): SupabaseClient<Database>`: server-only, uses the secret key, and imports `server-only`.
  - `SiteChrome({ children }): ReactNode`: renders nothing when the pathname starts with `/portal`.

- [ ] **Step 1:** `npm i @supabase/ssr@0.12.7 @supabase/supabase-js@2.120.0 server-only`, then `npm i -D @electric-sql/pglite@0.6.3 supabase@3.6.0 @playwright/test@1.66.0`.
- [ ] **Step 2: Write the failing tests.**
  - `env.test.ts`, test `throws listing every missing key`: with no Supabase vars set, `portalEnv()` throws a message containing both `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
  - `env.test.ts`, test `returns values when present`.
  - `SiteChrome.test.tsx`, test `hides children on /portal/calendar and shows them on /about`. Mock `next/navigation`'s `usePathname`.
- [ ] **Step 3:** run `npx vitest run src/lib/portal/env.test.ts src/components/SiteChrome.test.tsx`. Expected: FAIL (modules missing).
- [ ] **Step 4:** implement.
  - The server and browser clients follow the research doc patterns exactly (`getAll`/`setAll`, try/catch in the server `setAll`).
  - `Database` comes from a hand-written `src/lib/portal/database.types.ts` in Supabase's generated format. Task 2 fills it in. Start it with `public: { Tables: {} ... }`.
- [ ] **Step 5:** `npm test && npm run build`. Expected: PASS. The public pages still render the nav and footer.
- [ ] **Step 6:** commit `feat(portal): foundations, Supabase clients and portal chrome`.

### Task 2: Identity schema and RLS (profiles, ministries, membership, audit)

**Files:**
- Create: `supabase/migrations/20261214000100_portal_identity.sql`
- Create: `src/test/pg/stubs.sql`: stubs for the `auth` schema (`users`, `mfa_factors`, `uid()`, `jwt()`), the roles `anon`/`authenticated`/`service_role`, and the `storage` schema (`buckets`, `objects`, `foldername()`)
- Create: `src/test/pg/db.ts`, `src/test/pg/identity.test.ts`
- Modify: `src/lib/portal/database.types.ts`

**Interfaces:**
- Produces (SQL):
  - enums `church_role`, `account_status` (`pending|approved|declined|suspended`), `ministry_role`;
  - table `profiles`:
    - `id` (refs `auth.users`), `full_name`, `email`, `phone`, `role_title`, `requested_ministries`;
    - `status`, `church_role` (default `staff`), `email_confirmed bool`;
    - `mfa_required_from date`, `keep_signed_in_default bool`;
    - `directory_show_email bool` and `directory_show_phone bool`, both default false;
    - `email_announcements bool` (default true);
    - `approved_by`, `approved_at`, `created_at`;
  - tables `ministries` (`id`, `slug` unique, `name`, `description`, `sort_order`, `archived`) and `ministry_members` (`ministry_id`, `profile_id`, `role`, primary key on both);
  - table `audit_log` (`actor_id`, `action`, `target_type`, `target_id`, `detail jsonb`, `created_at`);
  - `security definer` helpers: `portal.is_approved()`, `portal.is_leadership()` (approved and admin or leadership), `portal.is_admin()`, `portal.is_member(ministry uuid)`, `portal.is_lead(ministry uuid)`;
  - trigger on `auth.users` insert: creates a `pending` profile from `raw_user_meta_data` (`full_name`, `phone`, `role_title`, `requested_ministries`);
  - trigger on `auth.users` update: copies `email_confirmed_at is not null` into `profiles.email_confirmed`;
  - trigger on `profiles` update of `status` or `church_role`: writes `audit_log`;
  - a restrictive policy on every portal table: when `portal.is_leadership()` and `mfa_required_from <= current_date`, require `auth.jwt()->>'aal' = 'aal2'`.
- Produces (TS): `createTestDb(): Promise<PGlite>` (stubs plus every migration in filename order), `asUser(db, userId, opts?: { aal?: 'aal1'|'aal2' }): Promise<Query>` (sets the `authenticated` role and the JWT claims for one transaction), and `asService(db)`.

- [ ] **Step 1: Write the failing tests** in `identity.test.ts`:
  - `new auth user gets a pending profile with metadata`;
  - `pending user reads no ministries and no profiles but their own` (Review Focus 1);
  - `suspended user reads nothing`;
  - `approved staff reads all approved profiles but cannot update another profile`;
  - `staff cannot raise their own church_role or status`;
  - `admin can approve a pending profile and an audit_log row records actor and change`;
  - `leadership with mfa_required_from in the past reads nothing at aal1 and reads normally at aal2`;
  - `lead of Youth is team in Worship: is_lead(youth)=true, is_lead(worship)=false`.
- [ ] **Step 2:** `npx vitest run src/test/pg/identity.test.ts`. Expected: FAIL.
- [ ] **Step 3:** write the migration and stubs.
  - Profile self-update is limited to contact and directory fields by a `before update` trigger that rejects changes to `status`, `church_role`, `mfa_required_from` and `approved_*` unless `portal.is_admin()`.
  - The migration also seeds nothing personal. Ministries come from Task 0.
- [ ] **Step 4:** run the tests. Expected: PASS. Then run `npm test`.
- [ ] **Step 5:** update `database.types.ts` for these tables and commit `feat(portal): identity schema with RLS and PGlite tests`.

### Task 3: Content schema and RLS (posts, folders, files, storage)

**Files:**
- Create: `supabase/migrations/20261214000200_portal_content.sql`, `src/test/pg/content.test.ts`
- Modify: `src/lib/portal/database.types.ts`

**Interfaces:**
- Produces:
  - enum `manifest_priority` (`growth|provision|impact`) and enum `folder_visibility` (`all|leadership|ministry`);
  - table `posts`:
    - `id`, `ministry_id` (null means church-wide), `author_id`, `title`, `body` (Markdown);
    - `priority manifest_priority null`, `pinned`, `created_at`, `edited_at`;
  - table `folders` (`id`, `name`, `ministry_id null`, `visibility`, `sort_order`);
  - table `files`:
    - `id`, `folder_id`, `storage_path` unique, `name`, `size_bytes`, `mime`;
    - `uploaded_by`, `post_id null`, `created_at`;
  - helper `portal.can_see_folder(folder uuid)` and helper `portal.can_upload_to(folder uuid)`:
    - leadership folders: leadership and above only;
    - ministry folders: members of that ministry plus leadership;
    - all-staff folders: every approved person;
    - uploads into a church-wide folder (`ministry_id` null): leadership and above only;
  - private bucket `portal-files` inserted into `storage.buckets`, with `file_size_limit = 52428800` and the allowed MIME list from Global Constraints;
  - storage path convention: `<folder_id>/<uuid>-<safe-name>`;
  - storage policies on `storage.objects`: read when `portal.can_see_folder((storage.foldername(name))[1]::uuid)`, insert when `portal.can_upload_to(...)`;
  - seed the six folders from Global Constraints.
- **Permissions:**
  - Posts: insert by a lead of the post's ministry, or by leadership or above for church-wide posts. Update and pin by the author, a lead of that ministry, or an admin. Delete by an admin.
  - Files: delete by a lead of the folder's ministry or an admin. A delete writes `audit_log`.

- [ ] **Step 1: Write the failing tests**:
  - `staff cannot read objects in the Board & Finance folder by guessed path` (Review Focus 2);
  - `staff can read All-staff folder objects`;
  - `team member uploads to own ministry folder, not to another ministry`;
  - `staff cannot upload to a church-wide folder; leadership can`;
  - `team member cannot post church-wide; lead can post in own ministry only`;
  - `file delete by lead writes audit_log`;
  - `pending user reads zero posts`.
- [ ] **Step 2:** run the tests. Expected: FAIL.
- [ ] **Step 3:** implement the migration.
- [ ] **Step 4:** run the tests. Expected: PASS.
- [ ] **Step 5:** commit `feat(portal): posts, folders, files and storage rules`.

### Task 4: Calendar schema and RLS

**Files:**
- Create: `supabase/migrations/20261214000300_portal_calendar.sql`, `src/test/pg/calendar.test.ts`
- Modify: `src/lib/portal/database.types.ts`

**Interfaces:**
- Produces:
  - enums `event_status` (`proposed|confirmed|declined`), `event_visibility` (`staff|leadership|public`), `event_recurrence` (`none|weekly|monthly`) and `support_team` (`operations|events|media|administration`);
  - table `locations` (`id`, `name`, `bookable`), seeded per Global Constraints;
  - table `events`:
    - `id`, `title`, `notes`, `starts_at`, `ends_at`, `all_day`;
    - `recurrence`, `recurrence_until date null`;
    - `location_id`, `ministry_id`, `owner_id`, `created_by`;
    - `priority manifest_priority null`, `support_teams support_team[]`;
    - `status`, `visibility`;
    - `approved_by`, `approved_at`, `created_at`, `updated_at`;
    - check constraint `ends_at > starts_at`;
  - table `key_dates` (`id`, `date`, `label`, `is_blackout`), seeded with the four quarterly dates as blackouts;
  - table `calendar_feeds` (`profile_id` primary key, `token` unique, at least 32 bytes and URL-safe, `ministry_ids uuid[] null`).
- **Triggers on `events`:**
  - insert: `status` is forced to `proposed` unless the actor is leadership or above;
  - status change to `confirmed` or `declined`: only leadership or above (otherwise raise), and set `approved_by`/`approved_at`;
  - update of `starts_at`, `ends_at` or `location_id` on a confirmed event by someone below leadership: the event goes back to `proposed`;
  - insert or update landing on a blackout date: raise "This date is reserved: <label>" unless the actor is leadership or above.
- **Policies:**
  - read when approved, and the visibility isn't `leadership` or the reader is leadership or above;
  - insert when the actor is a member of `ministry_id`;
  - update by a lead of the ministry, the creator, or leadership or above;
  - delete by a lead or an admin.

- [ ] **Step 1: Write the failing tests**:
  - `team member proposes event; status stays proposed even if they send confirmed`;
  - `staff cannot confirm; leadership can and approved_by is set`;
  - `lead moving a confirmed event's time resets it to proposed`;
  - `leadership moving a confirmed event keeps it confirmed` (my call: approvers don't need to re-approve themselves);
  - `proposal on January 31, 2027 is refused with the label`;
  - `staff cannot read leadership-visibility events`;
  - `user cannot read another user's calendar_feeds token`.
- [ ] **Step 2:** run the tests. Expected: FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run the tests. Expected: PASS.
- [ ] **Step 5:** commit `feat(portal): calendar schema, approval and blackout rules`.

### Task 5: Access decisions and the proxy

**Files:**
- Create: `src/lib/portal/access.ts`, `src/lib/portal/access.test.ts`, `src/proxy.ts`

**Interfaces:**
- Produces:
  - `type AccessInput = { path: string; signedIn: boolean; status?: AccountStatus; churchRole?: ChurchRole; mfaRequiredFrom?: string | null; today: string; aal?: { current: 'aal1'|'aal2'|null; next: 'aal1'|'aal2'|null }; sessionMode?: 'shared'|'trusted'; lastActivityMs?: number; nowMs: number }`
  - `decidePortalAccess(i: AccessInput): { kind: 'allow' } | { kind: 'redirect'; to: string } | { kind: 'signout'; to: string }`
  - `PUBLIC_PORTAL_PATHS = ['/portal/sign-in','/portal/sign-up','/portal/forgot','/portal/reset','/portal/auth']`
  - the cookie names `portal_mode` and `portal_seen`.

- [ ] **Step 1: Write the failing tests**, a table-driven `decidePortalAccess`:
  - signed out on `/portal/calendar` redirects to `/portal/sign-in?next=%2Fportal%2Fcalendar`;
  - signed out on `/portal/sign-up` is allowed;
  - `pending` redirects to `/portal/pending`;
  - `declined` and `suspended` sign out and go to `/portal/sign-in?blocked=1`;
  - leadership with MFA required and `aal.next === 'aal1'` (no factor) redirects to `/portal/security/setup`;
  - leadership at `aal1` with `next === 'aal2'` redirects to `/portal/security/verify`;
  - leadership whose `mfaRequiredFrom` is in the future is allowed;
  - shared mode with the last activity 12h + 1s ago signs out to `/portal/sign-in?idle=1`;
  - trusted mode at 29 days is allowed, and at 30 days + 1s signs out;
  - an approved staff member is allowed.
- [ ] **Step 2:** run the tests. Expected: FAIL.
- [ ] **Step 3:** implement `access.ts`. Then implement `src/proxy.ts`:
  - matcher `['/portal/:path*', '/api/portal/:path*']`;
  - the research-doc session refresh first;
  - for signed-in users, read `profiles` (status, church_role, mfa_required_from) and the AAL;
  - apply the decision, copying cookies onto any redirect;
  - refresh `portal_seen` on allowed requests;
  - skip `/api/portal/calendar/` feed routes, which use token auth.
- [ ] **Step 4:** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5:** commit `feat(portal): access rules and session proxy`.

### Task 6: Sign-up, sign-in, confirmation, reset, pending

**Files:**
- Create: `src/lib/portal/auth/schema.ts` (+ `.test.ts`), `src/lib/portal/auth/actions.ts`, `src/lib/portal/email/send.ts`, `src/lib/portal/email/templates.ts` (+ `.test.ts`)
- Create pages: `src/app/portal/sign-up/page.tsx`, `src/app/portal/sign-in/page.tsx`, `src/app/portal/forgot/page.tsx`, `src/app/portal/reset/page.tsx`, `src/app/portal/pending/page.tsx`
- Create route: `src/app/portal/auth/confirm/route.ts`
- Reuse: `verifyTurnstile` (action `portal-signup`), `allowRequest`, `clientIp`, `escapeHtml` from `src/lib/announcements/*`

**Interfaces:**
- Produces:
  - `signUpSchema` (Zod): `fullName` 2–80, `email`, `phone` optional (10–20 chars, digits `+()- .`), `roleTitle` up to 80, `ministries` up to 300, `password` 10–128, `turnstileToken`;
  - `signUp(formData): Promise<ActionResult>`, `signIn(formData)`, `sendMagicLink(formData)` (`shouldCreateUser: false`), `requestReset(formData)`, `updatePassword(formData)`;
  - `type ActionResult = { ok: true; message?: string } | { ok: false; error: string; fieldErrors?: Record<string,string> }`;
  - `sendPortalEmail({ to, subject, html, text, replyTo? }): Promise<boolean>` (Resend with `PORTAL_EMAIL_FROM`; returns false and logs on failure);
  - `pendingSignupEmail(profile)`, `approvedEmail(name)` and `declinedEmail(name)`, each returning `{ subject, html, text }`.
- **Behaviour:**
  - Sign-up passes the metadata through `options.data`, with `emailRedirectTo` set to `${siteUrl}/portal/auth/confirm`.
  - `/portal/auth/confirm` calls `verifyOtp({ type, token_hash })`. On sign-up it emails every admin (using the admin client) with the pending summary, then redirects to `/portal/pending`.
  - Sign-in sets `portal_mode` from the "Keep me signed in on this device" checkbox.
  - The same email signing up twice gets the same neutral "Check your email" message, so the form never reveals whether an account exists.
  - Rate limits: 5 sign-ups an hour per IP, and 10 sign-in attempts an hour per IP plus email.

- [ ] **Step 1: Write the failing tests**:
  - `signUpSchema rejects 9-char password, accepts 10`;
  - `rejects phone with letters`;
  - `trims and caps fields`;
  - `pendingSignupEmail escapes HTML in name and ministries`;
  - `approvedEmail links to /portal/sign-in on siteUrl`.
- [ ] **Step 2:** run the tests. Expected: FAIL.
- [ ] **Step 3:** implement the schema, templates, actions and pages.
  - The pages use the portal auth layout: a centred card, the KCLC logo and navy/gold.
  - Error copy is plain: "That email and password don't match." and "Too many attempts. Try again in an hour."
- [ ] **Step 4:** `npm test && npm run build`. Expected: PASS. Then run a manual pass on `localhost` against the Task 0 project, if it's ready: sign up, receive the email, confirm, land on `/portal/pending`, and receive the admin email.
- [ ] **Step 5:** commit `feat(portal): sign-up, sign-in and email confirmation`.

### Task 7: Two-factor setup and verify, account settings

**Files:**
- Create: `src/app/portal/security/setup/page.tsx`, `src/app/portal/security/verify/page.tsx`, `src/components/portal/TotpSetup.tsx`, `src/components/portal/TotpVerify.tsx`
- Create: `src/app/portal/account/page.tsx`, `src/lib/portal/account/actions.ts`, `src/lib/portal/account/schema.ts` (+ `.test.ts`)

**Interfaces:**
- Produces:
  - `updateProfile(formData)`: name, phone, role title, `directory_show_email`, `directory_show_phone`, `email_announcements`;
  - `rotateCalendarFeedToken(): Promise<{ url: string }>`: 32 random bytes, base64url, upserts `calendar_feeds`;
  - `setFeedMinistries(ids: string[])`.
- **Behaviour:**
  - The setup page uses the browser client: `mfa.enroll({ factorType: 'totp' })`, shows the QR code and the secret, then runs challenge and verify. On success it redirects to `next` or `/portal`.
  - The verify page runs challenge and verify against the existing factor.
  - The account page shows the 2FA status, with "Set up" for optional users.

- [ ] **Step 1: Write the failing tests**:
  - `profile schema rejects directory flags that aren't booleans`;
  - `feed token is 43 chars base64url and differs per call`.
- [ ] **Step 2:** run the tests. Expected: FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5:** commit `feat(portal): two-factor sign-in and account settings`.

### Task 8: Admin area

**Files:**
- Create: `src/app/portal/admin/page.tsx` (approval queue), `src/app/portal/admin/people/page.tsx`, `src/app/portal/admin/ministries/page.tsx`, `src/app/portal/admin/folders/page.tsx`, `src/app/portal/admin/key-dates/page.tsx`, `src/app/portal/admin/audit/page.tsx`
- Create: `src/lib/portal/admin/actions.ts`, `src/lib/portal/admin/schema.ts` (+ `.test.ts`)

**Interfaces:**
- Produces:
  - `approvePerson({ profileId, churchRole, memberships: { ministryId, role }[] })`;
  - `declinePerson(profileId)`;
  - `suspendPerson(profileId)`: sets the status, bans the auth user through the admin client (`ban_duration`; confirm in docs first), and writes the audit log;
  - `reinstatePerson(profileId)`;
  - `setChurchRole(profileId, role)`;
  - `setMfaRequiredFrom(profileId, date | null)`, defaulting to today + 7 days for new leadership (Planning Center's notice period);
  - CRUD for ministries, folders and key dates.
- **Behaviour:**
  - Every action checks `is_admin` in the server action **and** relies on RLS.
  - The queue lists only `pending` profiles with `email_confirmed = true`, oldest first.
  - Approve and decline send the Task 6 emails.
  - An admin can't suspend or demote themselves if they're the last admin.

- [ ] **Step 1: Write the failing tests**:
  - `approve input requires at least one membership for staff`;
  - `rejects unknown church_role`;
  - `last-admin guard: canRemoveAdmin(adminCount=1, targetIsSelf=true) === false`.
- [ ] **Step 2:** run the tests. Expected: FAIL.
- [ ] **Step 3:** implement. Then add the PGlite test `admin approves → person reads ministries` to `identity.test.ts` if it isn't covered already.
- [ ] **Step 4:** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5:** commit `feat(portal): approval queue and admin tools`.

### Task 9: Calendar logic (pure)

**Files:**
- Create: `src/lib/portal/calendar/themes.ts`, `occurrences.ts`, `clashes.ts`, `lead-time.ts`, `format.ts`, each with a `.test.ts`

**Interfaces:**
- Produces:
  - types `EventSeries = { id: string; title: string; startsAt: Date; endsAt: Date; allDay: boolean; recurrence: 'none'|'weekly'|'monthly'; recurrenceUntil: string | null; locationBookable: boolean; status: EventStatus; visibility: EventVisibility; ministryId: string; supportTeams: SupportTeam[] }` and `Occurrence = { eventId: string; title: string; startsAt: Date; endsAt: Date; allDay: boolean; status: EventStatus; visibility: EventVisibility; ministryId: string }`, exported from `src/lib/portal/calendar/types.ts`. `EventStatus`, `EventVisibility` and `SupportTeam` mirror the Task 4 enums;
  - `themeFor(date: Date): { month: string; theme: string } | null`: computed in `America/Toronto`, null outside 2027;
  - `expandOccurrences(e: EventSeries, from: Date, to: Date): Occurrence[]`:
    - weekly repeats keep the Toronto wall-clock time across daylight saving;
    - monthly repeats keep the same day of the month, and skip months without that day;
    - occurrences stop at `recurrence_until`;
  - `findClashes(candidate: EventSeries, existing: EventSeries[], window: { from: Date; to: Date }): Clash[]`:
    - only where both are at a bookable location and the status isn't declined;
    - `Clash = { eventId, title, startsAt }`;
    - the window defaults to 12 months from the candidate's start;
  - `needsLeadTimeFlag(e: { startsAt: Date; supportTeams: SupportTeam[] }, now: Date): boolean` (Media or Events, and under 21 days);
  - `formatTorontoRange(start, end, allDay): string`, for example "Sunday, March 14, 2027, 7:00 PM – 8:30 PM".

- [ ] **Step 1: Write the failing tests**:
  - `themeFor 2027-02-01T04:30Z (Jan 31 11:30 PM Toronto) is January Consecration` (Review Focus 4);
  - `themeFor a 2026 date is null`;
  - `weekly 7 PM series shows 7 PM Toronto on March 7 and March 14, 2027` (daylight saving);
  - `monthly on the 31st skips April`;
  - `weekly Sunday 2–4 PM main-hall series clashes with a one-off on Sunday, May 16, 2027, 3 PM, and names it` (Review Focus 3);
  - `no clash when the other event is Online or declined`;
  - `lead-time: Media event 20 days out flags, 22 days out doesn't, Operations-only never flags`.
- [ ] **Step 2:** run the tests. Expected: FAIL.
- [ ] **Step 3:** implement with `Intl.DateTimeFormat` and the `America/Toronto` zone. No new date library.
- [ ] **Step 4:** run the tests. Expected: PASS.
- [ ] **Step 5:** commit `feat(portal): calendar themes, repeats, clashes and lead-time logic`.

### Task 10: Portal shell, home, and the Design Office checkpoint

**Files:**
- Create: `src/components/portal/PortalShell.tsx` (sidebar on desktop, bottom tab bar on mobile: Home, Updates, Calendar, Files, Directory, plus Admin for admins), `src/components/portal/ui.tsx` (Button, Card, Badge, Field, EmptyState)
- Create: `src/app/portal/page.tsx` (home)
- Modify: `src/app/portal/layout.tsx`, `src/components/Footer.tsx` (add the "Staff Portal" link)

**Interfaces:**
- Consumes: `themeFor`, `expandOccurrences`, `formatTorontoRange` (Task 9).
- **Home shows:**
  - this month's theme card (null outside 2027 shows "2027 themes begin in January");
  - this week's events (the next 7 days, approved first, with proposed ones labelled);
  - the latest 3 church-wide posts and 5 ministry posts;
  - the next key dates;
  - quick links: `/announcements`, `/signature`, the 2027 planning form URL (constant `PLANNING_FORM_URL`, which Dwayne supplies; hide the link while it's empty), and the Brand & Media folder.

- [ ] **Step 1:** build the shell and home, and seed local data.
- [ ] **Step 2:** screenshot at 390 px and 1440 px (`node screenshot.mjs` pattern, or Playwright).
- [ ] **Step 3: Design Office checkpoint.** Run the `corex-creative-council` Design Office review on the shell, home and sign-in screens before Tasks 11–14 build more screens on this kit. Apply the fixes, and record the round in the repo's `LEDGER.md`.
- [ ] **Step 4:** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5:** commit `feat(portal): portal shell and home`.

### Task 11: Calendar screens, actions and .ics feed

**Files:**
- Create: `src/app/portal/calendar/page.tsx` (month grid and agenda tabs, filters for ministry, location, support team and status; a "Waiting for approval" tab for leadership), `src/app/portal/calendar/new/page.tsx`, `src/app/portal/calendar/[id]/page.tsx`
- Create: `src/lib/portal/calendar/schema.ts` (+ `.test.ts`), `src/lib/portal/calendar/actions.ts`, `src/lib/portal/calendar/ics.ts` (+ `.test.ts`)
- Create route: `src/app/api/portal/calendar/[token]/route.ts`

**Interfaces:**
- Consumes: Task 9 (all of it), Task 4's tables.
- Produces:
  - `eventSchema`: title 3–120, start and end in the Toronto local datetime parsed to UTC, `allDay`, `recurrence`, `recurrenceUntil` (needed when repeating; at most 18 months out), `locationId`, `ministryId`, `priority?`, `supportTeams` (subset), `visibility` (`staff|leadership`; `public` isn't offered in Phase 1), `notes` up to 2000;
  - `checkEvent(input): Promise<{ clashes: Clash[]; leadTime: boolean }>`, called before saving and shown as a warning that still lets the person submit;
  - `saveEvent`, `approveEvent(id)`, `declineEvent(id, reason?)`, `deleteEvent(id)`;
  - `filterFeedEvents(events: Occurrence[], viewerIsLeadership: boolean, ministryIds: string[] | null): Occurrence[]` (drops declined events, drops leadership events for non-leadership viewers, applies the ministry filter when it's set);
  - `buildIcs(events: Occurrence[], calName: string): string` (RFC 5545, `TZID=America/Toronto` with a VTIMEZONE, CRLF line endings, lines folded at 75 octets, text escaped).
- **Feed route behaviour:**
  - looks up the token with the admin client; an unknown token returns 404;
  - includes staff-visibility events that are confirmed or proposed (proposed get a "(Proposed)" title prefix);
  - includes leadership events only when the token's owner is leadership or above;
  - applies the ministry filter;
  - covers 30 days back to 12 months forward;
  - sets `Cache-Control: private, max-age=900`.
- **Approval and blackout behaviour:** approve and decline email the event owner. Blackout refusals from Task 4's trigger show as a field error.

- [ ] **Step 1: Write the failing tests**:
  - `eventSchema rejects end before start`;
  - `rejects public visibility`;
  - `buildIcs emits 7:00 PM DTSTART;TZID=America/Toronto for March 14, 2027` (Review Focus 4);
  - `escapes commas and semicolons`;
  - `folds a 200-char description`;
  - `feed excludes leadership events for a staff token` (test the pure filter `filterFeedEvents(events, viewerIsLeadership, ministryIds)`).
- [ ] **Step 2:** run the tests. Expected: FAIL.
- [ ] **Step 3:** implement the screens, actions and route.
  - The month grid is server-rendered with client filters.
  - Badges for Proposed, Confirmed and Declined, plus a gold flag for lead time.
- [ ] **Step 4:** `npm test && npm run build`. Expected: PASS. Then subscribe the local feed in Apple Calendar to sanity-check it.
- [ ] **Step 5:** commit `feat(portal): calendar screens, approvals and calendar feed`.

### Task 12: Files library

**Files:**
- Create: `src/app/portal/files/page.tsx` (folders the viewer can see, search by name), `src/app/portal/files/[folderId]/page.tsx`
- Create: `src/lib/portal/files/rules.ts` (+ `.test.ts`), `src/lib/portal/files/actions.ts`, `src/components/portal/FileUpload.tsx`

**Interfaces:**
- Produces:
  - `ALLOWED_MIME: readonly string[]` and `MAX_BYTES = 52_428_800`;
  - `validateUpload({ name, size, mime }): { ok: true; safeName: string } | { ok: false; error: string }`: checks the extension and the MIME type together, and rejects `.html`, `.htm`, `.svg`, `.js` and `.exe` whatever the MIME type says;
  - `storagePathFor(folderId, safeName): string` (`<folderId>/<uuid>-<safeName>`);
  - `beginUpload({ folderId, name, size, mime }): Promise<{ path: string; token: string } | ActionResult>`: checks rights, then calls `createSignedUploadUrl`;
  - `finishUpload({ folderId, path, name, size, mime, postId? })`: inserts the `files` row;
  - `downloadUrl(fileId): Promise<string>`: `createSignedUrl(path, 60, { download: true })`;
  - `deleteFile(fileId)`.
- **Behaviour:** the client uploads with `uploadToSignedUrl`. Confirm both APIs against the docs first.

- [ ] **Step 1: Write the failing tests**:
  - `rejects 60 MB pdf` (Review Focus 5);
  - `rejects page.html even as application/pdf`;
  - `rejects logo.svg`;
  - `accepts plan.docx with the Word MIME`;
  - `safeName strips paths and odd characters ("../Board Mins (Dec).pdf" → "Board-Mins-Dec.pdf")`;
  - `storagePathFor starts with the folder id`.
- [ ] **Step 2:** run the tests. Expected: FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5:** commit `feat(portal): private file library`.

### Task 13: Ministry updates

**Files:**
- Create: `src/app/portal/updates/page.tsx` (all posts, filtered by ministry and church-wide), `src/app/portal/updates/new/page.tsx`, `src/app/portal/ministries/[slug]/page.tsx` (feed, files and upcoming events for that ministry)
- Create: `src/lib/portal/updates/schema.ts` (+ `.test.ts`), `src/lib/portal/updates/actions.ts`, `src/lib/portal/updates/markdown.ts` (+ `.test.ts`)

**Interfaces:**
- Consumes: Task 12 `beginUpload`/`finishUpload` with `postId`, Task 6 `sendPortalEmail`.
- Produces:
  - `postSchema`: title 3–120, body 1–10,000, `ministryId | null`, `priority?`;
  - `createPost`, `editPost` (sets `edited_at`), `togglePin`;
  - `renderPostMarkdown(md: string): string`, a safe subset: paragraphs, bold, italic, lists and links (`https:` and `mailto:` only, `rel="noopener noreferrer"`). Raw HTML is escaped.
- **Attachments:** they go into the posting ministry's first folder (or Templates & Forms for church-wide posts).
- **Church-wide emails:** a church-wide post emails every approved profile with `email_announcements = true`, in batches of 50 through Resend. The email has a link to the post and an unsubscribe link to `/portal/account`.

- [ ] **Step 1: Write the failing tests**:
  - `renderPostMarkdown escapes <script>`;
  - `drops javascript: links`;
  - `renders **bold** and lists`;
  - `postSchema rejects empty body`.
- [ ] **Step 2:** run the tests. Expected: FAIL.
- [ ] **Step 3:** implement. Choose one small, maintained Markdown library with sanitizing, or a hand-rolled subset. Check the library in Context7 first. A hand-rolled subset is fine if it passes the tests.
- [ ] **Step 4:** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5:** commit `feat(portal): ministry updates and church-wide announcements`.

### Task 14: Leader directory and "Contact me"

**Files:**
- Create: `src/app/portal/directory/page.tsx`, `src/lib/portal/directory/view.ts` (+ `.test.ts`), `src/lib/portal/directory/actions.ts`

**Interfaces:**
- Produces:
  - `directoryCard(profile, memberships): { name, roleTitle, ministries: { name, role }[], email?: string, phone?: string, canContact: true }`: email and phone appear only when that person's directory flag is true;
  - `contactPerson({ toProfileId, message })`: 10–1,000 characters, 5 an hour per sender. It emails the recipient with the sender's name, and sets the reply-to to the sender's email, so the recipient's own address is never shown to the sender.

- [ ] **Step 1: Write the failing tests**:
  - `hides phone when directory_show_phone is false`;
  - `lists Lead before Team memberships`;
  - `message over 1,000 chars rejected`.
- [ ] **Step 2:** run the tests. Expected: FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5:** commit `feat(portal): leader directory with contact relay`.

### Task 15: Hardening, end-to-end tests, launch checks

**Files:**
- Create: `playwright.config.ts`, `e2e/portal.spec.ts`, `docs/portal/LAUNCH-CHECKLIST.md`, `docs/portal/ACCESS-POLICY-DRAFT.md`
- Modify: `package.json` (`"e2e": "playwright test"`)

- [ ] **Step 1:** write `e2e/portal.spec.ts` against the staging Supabase project. It needs `E2E_ADMIN_EMAIL` and `E2E_ADMIN_PASSWORD`, and skips when they're absent. It covers:
  - sign up, then the pending page;
  - an admin approving the person;
  - the person signing in and posting an update in their ministry;
  - proposing an event that shows the clash warning;
  - uploading a PDF and downloading it;
  - staff being refused the Board & Finance folder.
- [ ] **Step 2:** `npm run e2e`. Expected: PASS. If the Task 0 project isn't ready, record SKIPPED in the launch checklist and don't claim it passed.
- [ ] **Step 3:** run `security-reviewer` (fresh agent) over `supabase/migrations`, `src/proxy.ts`, `src/lib/portal/**` and the API route. Fix every CRITICAL and HIGH finding, then re-run `npm test`.
- [ ] **Step 4:** run a fresh `code-reviewer` over the whole branch diff against `main` and fix the findings.
- [ ] **Step 5:** write `ACCESS-POLICY-DRAFT.md`. It's one page for the pastors to approve, covering:
  - who gets access;
  - what never to store (children's details, pastoral or counselling notes, banking details);
  - suspension when someone steps down;
  - a yearly access review every January.
- [ ] **Step 6:** run the Design Office final review on every portal screen at 390 px and 1440 px. The gate is SHIP before launch. Stamp `LEDGER.md`.
- [ ] **Step 7:** with Dwayne's go-ahead, push `feat/staff-portal`, check the Vercel preview (`curl -s -o /dev/null -w "%{http_code}"` returns 200 for `/portal/sign-in`, and `/portal` returns a 307 to sign-in), have 3–5 test leaders try it from December 28 to 30, then merge on December 31.
- [ ] **Step 8:** commit `test(portal): end-to-end flow, launch checklist and access policy draft`.
