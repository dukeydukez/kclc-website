# KCLC Staff Portal (Phase 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** add the forum, the 2027 plan tracker, the Monday weekly digest, the public website calendar and one-step offboarding to the staff portal at kclcministries.org/portal, built and tested locally, ready to switch on once Phase 1 is live.

**Architecture:** same shape as Phase 1.
- Five new SQL migrations in `supabase/migrations` (20261215000100 to 20261215000500), each tested against PGlite with the Phase 1 stubs (`src/test/pg/db.ts`). RLS stays the real guard; every new rule is a database rule first and an app check second.
- Pure logic lives in `src/lib/portal/{forum,plans,digest}/**` and `src/lib/events/**`, unit-tested. Server actions follow the Phase 1 pattern: the cookie-bound client as the caller (`calendarCaller()`), RLS decides, errors map to plain copy.
- The digest is a pure builder plus an orchestrator with injected dependencies, so tests never touch the network. A Vercel Cron call hits `/api/portal/digest`, which does nothing until `PORTAL_DIGEST_ENABLED=true`.
- The public calendar is read on the server with the service role through one SECURITY DEFINER function that returns only safe columns, cached with ISR. `anon` gets no new database access.

**Tech Stack:** Next.js 16, React 19, TypeScript strict, Tailwind v4, `@supabase/ssr` 0.12.7, `@supabase/supabase-js` 2.120.0, Resend 6, Zod 4, Vitest, `@electric-sql/pglite` 0.6.3, `@playwright/test` 1.66.0, Vercel Cron. No new npm dependencies.

**Spec:** `docs/superpowers/specs/2026-12-13-staff-portal-design.md`, sections 6.7 (forum), 6.8 (plan tracker), 6.9 (weekly digest), 7 item 5 and 11 decision 1 (public website calendar), 7 item 3 (offboarding checklist, added to Phase 2 by Dwayne on December 14, 2026). Phase 1 plan for conventions: `docs/superpowers/plans/2026-12-13-staff-portal.md`.

**Branch:** `feat/staff-portal-phase-2`, branched from `feat/staff-portal` at 2ad0e42. No pushes, no PR and no merge without Dwayne's go-ahead.

**Rebase point:** Phase 1 merges to `main` around December 26, 2026. At the first task boundary after that merge (and in any case before Task 13 starts), stop and run `git fetch origin && git rebase origin/main`, resolve, then `npm test && npm run build`. If `main` gained a migration whose filename sorts after `20261215000100`, rename this branch's five migrations so they sort after it (keep their order), and re-run the PGlite suite. Record the rebase in the Task 0 checklist.

**Live project rule:** the five Phase 2 migrations are tested locally with PGlite only. Nobody runs `supabase db push`, `supabase link` or `npm run gen:types` (it reads the live project) during the build. Pushing them to the live `kclc-portal` project is a separate step in Task 0, gated on Phase 1 being live and Dwayne's explicit OK.

## Global Constraints

Carried over from Phase 1 (verbatim where it still applies):

- **Location:** the portal lives at `/portal`. Every portal page is `noindex, nofollow` and stays out of the public nav. The footer links "Staff Portal" to `/portal`.
- **Brand tokens:** navy `#131537`, burgundy `#6B2640`, gold `#E8B820`, off-white `#F5F5F0` (already in `globals.css` as `--color-*`). No default Tailwind blue or indigo. Animate only `transform` and `opacity`, and never use `transition-all` in new code.
- **Timezone:** all dates display in `America/Toronto`. Store `timestamptz`.
- **Copy and dates:**
  - Dates read Month Day, Year (December 31, 2026).
  - Canadian spelling (-ize, colour, centre) in all copy **and comments**.
  - No em dashes anywhere: copy, comments, commit messages.
  - Curly apostrophes (’) in portal copy; `src/test/apostrophes.test.ts` must stay green.
- **Scripture:** any verse on screen or in email is KJV and labelled "(KJV)". KJV only.
- **2027 monthly themes (exact):** Jan Consecration, Feb Love & Missions, Mar Life Management, Apr Relationship, May Health, Jun Evangelism, Jul Faith, Aug Family, Sep Outreach, Oct Leadership, Nov Worship, Dec Prophetic.
- **Manifest priorities (exact labels):** Manifest Growth, Manifest Provision, Manifest Impact.
- **Roles:** church-wide `admin | leadership | staff | member`. Per ministry `lead | team`. "Leadership-or-above" means admin or leadership.
- **Uploads:** 50 MB maximum, the Phase 1 allowed list (`ALLOWED_MIME`, `validateUpload` in `src/lib/portal/files/rules.ts`). Downloads always go through short-lived signed URLs with `download: true`.
- **Secrets:** read only through `src/lib/portal/env.ts`, never hardcoded. Every new key goes into Vercel (Production and Preview), `.env.example` and the central env register.
- **Logging:** no `console.log`. Use `console.error` and `console.warn` only for real failures, logging a code, never a message that can hold a name or email (`src/lib/portal/log.ts`).
- **Tests:** `npm test` (Vitest) passes after every task; `npm run build` passes after every UI task; new pure logic gets unit tests first.

New for Phase 2 (binding decisions):

- **Audience:** the portal is for approved staff only, never volunteers. No screen, email or copy invites volunteers or the congregation.
- **Migrations:** new files use timestamps after `20261214000800`: `20261215000100_portal_forum.sql`, `20261215000200_portal_plans.sql`, `20261215000300_portal_digest.sql`, `20261215000400_portal_public_calendar.sql`, `20261215000500_portal_offboarding.sql`. Tested with PGlite only; never pushed during the build (see Live project rule).
- **Every new table:** RLS on; the restrictive `portal.mfa_satisfied()` policy exactly as Phase 1 (`as restrictive for all to authenticated using ((select portal.mfa_satisfied())) with check (...)`); explicit `revoke all ... from anon, authenticated` then column- or table-level grants. Tables in the `portal` schema (logs, runs) get RLS on and `service_role` grants only.
- **Every new function:** `security definer` (except guard triggers that must see `current_user`, which run as the caller like `portal.guard_event`), `set search_path = ''`, then `revoke all on function ... from public, anon, authenticated` followed by the narrowest `grant execute`.
- **Spam limits:** any user-writable action that can spam gets a durable limit in the Phase 1 pattern (log table in `portal`, `pg_advisory_xact_lock`, count in a rolling window, row written before the work) and its log is pruned by `portal.prune_logs()`. Any migration that redefines `prune_logs()` keeps every existing delete.
- **Types:** `src/lib/portal/database.types.ts` is hand-edited in Supabase's generated format for each new table, enum and function, and new aliases go in `database.aliases.ts`. It's regenerated with `npm run gen:types` only after the push step.
- **Email:** sent via Resend from the verified domain `send.kclcministries.org`; `PORTAL_EMAIL_FROM = "KCLC Staff Portal <portal@send.kclcministries.org>"`. No real email is sent during the build: tests inject the sender or mock `resend`, and no task runs a live send. The scheduled digest stays off until Dwayne sets `PORTAL_DIGEST_ENABLED=true`.
- **Opt-outs:** church-wide announcement emails keep respecting `profiles.email_announcements`; the digest has its own `profiles.email_digest` flag. Both are toggles on `/portal/account`.
- **Forum categories (exact, in this order):** General, Prayer & Needs, Ideas, Upcoming, Help & Questions. Guidance line on Prayer & Needs (exact): "Please don’t post anyone’s private details without their permission."
- **Plan tracker statuses (exact, in this order):** Not started, Initial, Revised, Final.
- **Planning form URL:** config, not code: `PORTAL_PLANNING_FORM_URL` (https only). While it's unset, every link to it is hidden.
- **Public calendar:** only events that are `confirmed` AND `visibility = 'public'`, exposing title, public summary, times, repeat rule, location name and ministry name. Never notes, owner, creator, approver, support teams or contact details.
- **Offboarded accounts stay suspended indefinitely** (Dwayne, December 14, 2026). Nothing deletes or purges an account, automatically or on a schedule, and no task adds a purge job. A suspended person's name stays on their past posts, threads, files, events and plan changes. Reinstate restores `approved` status only; an admin re-assigns memberships and roles.
- **Design Office:** every new screen (and the digest email and `/events`) goes through Design Office review before launch, with screenshots at 390 px and 1440 px. Unreviewed work is labelled "not yet reviewed", never final.
- **Commits:** author `dwayne@corexcreative.com` (check `git config user.email` before the first commit), conventional commits, each message ending with the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Orphan-delete on forum objects.** Phase 1's `portal_files_delete_own_orphan` lets an uploader delete their own object while `portal.file_row_exists(name)` is false, and that function only checks `public.files`. A forum attachment lives in the same bucket, so without a fix an author could delete an object a thread still links to. Expected: refused while a `forum_attachments` row points at it. *Test in Task 1.*
2. **Service-role digest leaks.** The digest reads with the service role, so RLS doesn't filter it. A staff recipient must never see a leadership-only event, a removed thread, a proposed or declined event, or the title of a Prayer & Needs thread. *Tests in Task 7.*
3. **Daylight saving and the digest clock.** Vercel Cron runs in UTC, so it fires at 11:00 and 12:00 UTC on Mondays and the route sends only when it's 7 AM in Toronto. On Monday, March 15, 2027 (first Monday after the spring change) and Monday, November 8, 2027 (after the fall change), exactly one call sends, and a second call for the same week never double-sends. *Tests in Tasks 7 and 8.*
4. **Public event edited after approval.** A ministry lead retitles a confirmed public event, or edits its public summary. The website must not show the change until leadership re-approves. Expected: the event goes back to Proposed and drops off `/events`. *Test in Task 9.*
5. **Locked and removed threads through the API.** A staff member inserts a reply straight through PostgREST into a locked or removed thread, or guesses the storage path of an attachment under a removed thread. Both are refused. A 21st post in an hour through a direct insert is refused too. *Tests in Task 1.*

---

### Task 0: Inputs, rebase and the push gate (needs Dwayne; not code)

Mark each item with the date it was done.

- [ ] Dwayne answers "Questions for Dwayne" (end of this plan). The build proceeds on the recommended answers; any different answer is applied in the task named next to the question.
- [ ] Rebase onto `main` after Phase 1 merges (see Rebase point). Date and resulting HEAD recorded here.
- [ ] Patrick's Microsoft Form URL arrives from KCLC. Set `PORTAL_PLANNING_FORM_URL` in Vercel (Production and Preview), `.env.local` and the central env register.
- [ ] `CRON_SECRET` (32 or more random bytes) in Vercel (Production and Preview) and the central env register. `PORTAL_DIGEST_ENABLED` is left unset.
- [ ] Confirm `PORTAL_EMAIL_FROM` in Vercel reads `KCLC Staff Portal <portal@send.kclcministries.org>`.
- [ ] Research notes from Tasks 8, 10 and 12 shown to Dwayne and approved before their integration steps run.
- [ ] **Push gate (after Task 14, only when Phase 1 is live on kclcministries.org and Dwayne says OK in writing):** `npx supabase db push` to `kclc-portal`; confirm the five Phase 2 migrations applied in order; `npm run gen:types`; diff against the hand-written types and fix drift; commit `chore(portal): regenerate types after Phase 2 push`. Migrations go live before the Phase 2 code deploys.
- [ ] **Digest switch (separate OK from Dwayne):** set `PORTAL_DIGEST_ENABLED=true` in Production only. On the first Monday, check the Vercel cron log and the Resend dashboard.

### Task 1: Forum schema, moderation, attachments and rate limit

**Files:**
- Create: `supabase/migrations/20261215000100_portal_forum.sql`, `src/test/pg/forum.test.ts`
- Modify: `src/lib/portal/database.types.ts`, `src/lib/portal/database.aliases.ts` (`ForumCategory`)

**Interfaces:**
- Consumes (Phase 1): `portal.is_approved()`, `portal.is_admin()`, `portal.mfa_satisfied()`, `portal.record_upload()`, `public.audit_log`, bucket `portal-files`.
- Produces (SQL):
  - enum `public.forum_category` (`general|prayer|ideas|upcoming|help`);
  - `public.forum_threads`: `id`, `category`, `title` (1–200), `body` (≤ 20,000), `author_id` (refs profiles, set null), `pinned`, `locked` (both default false), `removed_at`, `removed_by`, `created_at`, `edited_at`, `last_activity_at` (default now);
  - `public.forum_replies`: `id`, `thread_id` (cascade), `author_id`, `body` (1–10,000), `created_at`, `edited_at`, `removed_at`, `removed_by`;
  - `public.forum_attachments`: `id`, `thread_id` (cascade), `reply_id` null (cascade), `storage_path` unique with check `^forum/<thread_id>/[^/]+$`, `name` (1–255), `size_bytes` (0–52,428,800), `mime`, `uploaded_by`, `created_at`;
  - `portal.forum_log` + `portal.record_forum_post() returns boolean`: 20 threads plus replies per rolling hour per person;
  - `portal.can_start_thread(category public.forum_category) returns boolean`: approved (every category; see Question 5);
  - `portal.can_see_thread(thread uuid) returns boolean`: approved and (`removed_at is null` or admin);
  - `portal.can_reply(thread uuid) returns boolean`: can see, not removed, and (not locked or admin);
  - `portal.forum_path_thread(path text) returns uuid` (immutable; null on a malformed path);
  - invoker triggers `portal.guard_forum_thread()` and `portal.guard_forum_reply()`: API callers always own what they insert; `created_at`, `author_id` read-only; `pinned` and `locked` admin only; `removed_at` set by the author or an admin, cleared (restore) by an admin only; `edited_at` stamped on title or body change; each API insert calls `record_forum_post()` and raises errcode `54000` when it returns false;
  - definer trigger `portal.touch_forum_thread()` (reply insert bumps `last_activity_at`) and `portal.audit_forum_moderation()` (pin, lock, remove, restore write `audit_log` with `target_type` `forum_thread` or `forum_reply`);
  - trigger `portal.guard_forum_attachment()`: at most 5 attachments per thread body or reply; `uploaded_by` must be the author of that thread or reply;
  - `portal.file_row_exists(path)` replaced: also true while a `forum_attachments` row has that path (keeps the 0800 approved-caller gate);
  - `portal.prune_logs()` replaced: the three Phase 1 deletes plus `forum_log` older than 1 day;
  - storage policies `portal_forum_select` (read when `can_see_thread(forum_path_thread(name))`) and `portal_forum_insert` (write when `can_reply(forum_path_thread(name))` or the caller authored that thread), both with the MFA check;
  - grants: `select, insert, update` on threads and replies, `select, insert` on attachments, no `delete` for `authenticated`.

- [ ] **Step 1: Write the failing tests** in `forum.test.ts`:
  - `approved staff starts a thread in every category; pending user cannot`;
  - `pending and suspended users read no threads, replies or attachments`;
  - `staff insert with pinned or locked true is refused; staff update of pinned or locked is refused`;
  - `admin pins, locks, removes and restores; each writes one audit_log row with the action`;
  - `staff reply to a locked thread is refused; admin reply is allowed` (Review Focus 5);
  - `reply to a removed thread is refused, even by its author` (Review Focus 5);
  - `removed thread and its replies are invisible to staff and visible to an admin`;
  - `author edits own title and body and edited_at is set; cannot edit another person’s reply`;
  - `author removes own reply; author cannot restore it; admin can`;
  - `21st post in an hour through a direct insert fails with SQLSTATE 54000` (Review Focus 5);
  - `prune_logs deletes forum_log rows older than a day and keeps recent ones, and still prunes upload_log`;
  - `staff reads an attachment object on a visible thread; reads nothing by guessed path once the thread is removed` (Review Focus 5);
  - `author cannot delete an attached forum object through storage; can delete it once the row is gone` (Review Focus 1);
  - `sixth attachment on one post is refused; attachment by someone other than the post author is refused`;
  - `leadership past their two-factor date at aal1 reads no threads; at aal2 reads them`.
- [ ] **Step 2:** `npx vitest run src/test/pg/forum.test.ts`. Expected: FAIL (tables missing).
- [ ] **Step 3:** write the migration. Header comment states the access model in the Phase 1 style.
- [ ] **Step 4:** run the file, then `npm test`. Expected: PASS, including every Phase 1 PGlite test.
- [ ] **Step 5:** update the types and commit `feat(portal): forum schema, moderation and rate limit`.

### Task 2: Forum logic and server actions

**Files:**
- Create: `src/lib/portal/forum/categories.ts`, `schema.ts`, `view.ts`, `errors.ts`, `actions.ts`, `attachments.ts`, `load.ts`, each with a `.test.ts` (none for `load.ts` beyond a select-shape test)

**Interfaces:**
- Consumes: Task 1 tables and functions; `calendarCaller()` (`src/lib/portal/calendar/session.ts`); `validateUpload`, `safeNameOf` (`files/rules.ts`); `renderPostMarkdown` (`updates/markdown.ts`); `fieldErrorsOf` (`auth/schema.ts`).
- Produces:
  - `FORUM_CATEGORIES: readonly { key: ForumCategory; label: string; slug: string; guidance: string | null }[]` with slugs `general`, `prayer-and-needs`, `ideas`, `upcoming`, `help-and-questions`; `PRAYER_GUIDANCE` (the exact line); `categoryBySlug(slug: string): ForumCategory | null`;
  - `threadSchema` (category, title 3–120, body 1–10,000), `replySchema` (body 1–10,000);
  - `type ForumResult = { ok: true; id: string; message?: string } | { ok: false; error: string; fieldErrors?: Record<string, string> }`;
  - actions: `createThread(input)`, `createReply(threadId, input)`, `editThread(id, input)`, `editReply(id, input)`, `moderateThread(id, action: 'pin'|'unpin'|'lock'|'unlock'|'remove'|'restore')`, `removeReply(id)`, `restoreReply(id)`, all `Promise<ForumResult>`; each revalidates `/portal/forum`;
  - `mapForumError(err): string`: `54000` → "You’re posting quickly. Try again in a little while."; a locked-thread refusal → "This thread is locked."; `42501` → "You can’t do that here."; else the Phase 1 generic;
  - attachments: `forumPathFor(threadId, safeName): string` (`forum/<threadId>/<uuid>-<safeName>`), `beginForumAttachment({ threadId, replyId?, name, size, mime }): Promise<BeginResult>` (validate, then `record_upload`, then `createSignedUploadUrl`), `finishForumAttachment(...)`, `abandonForumAttachment(...)`, `forumAttachmentUrl(id): Promise<DownloadResult>` (60 s, `download: true`); `BeginResult`/`DownloadResult` as in `files/actions.ts`;
  - `sortThreads(threads)`: pinned first, then `last_activity_at` newest first; `type ForumViewer = { uid; admin }`; `canModerate(v)`, `canEditPost(v, authorId)`;
  - `loadForumList({ category: ForumCategory | null; page: number }): Promise<ForumListPage>` (30 a page, reply counts from an embedded count), `loadThread(id): Promise<ThreadDetail | null>`.

- [ ] **Step 1: Write the failing tests:**
  - `categories are exactly General, Prayer & Needs, Ideas, Upcoming, Help & Questions in order`;
  - `only Prayer & Needs carries the guidance line, and it has no em dash`;
  - `threadSchema rejects a 2-char title and an empty body; replySchema trims`;
  - `mapForumError maps 54000 to the posting-quickly message`;
  - `sortThreads puts pinned first, then newest activity`;
  - `forumPathFor starts with forum/<threadId>/ and isUploadPathFor-style check rejects another thread`;
  - `beginForumAttachment rejects logo.svg and a 60 MB pdf before any Supabase call` (mocked client asserts no calls);
  - `createThread returns the rate-limit message when the insert fails with 54000` (mocked caller);
  - `createReply returns "Your session has ended. Sign in again to continue." with no caller`.
- [ ] **Step 2:** run them. Expected: FAIL.
- [ ] **Step 3:** implement. Actions write as the caller only; the admin client is never used in forum code.
- [ ] **Step 4:** `npm test`. Expected: PASS.
- [ ] **Step 5:** commit `feat(portal): forum rules and actions`.

### Task 3: Forum screens and navigation

**Files:**
- Create: `src/app/portal/forum/page.tsx` (category tabs, list), `src/app/portal/forum/new/page.tsx`, `src/app/portal/forum/[id]/page.tsx` (thread, replies oldest first, attachments, reply box, inline edit, moderation bar)
- Create: `src/components/portal/forum/{ForumScreen,CategoryTabs,ThreadView,ThreadForm,ReplyForm,ModerationBar,ForumAttachments}.tsx` with tests for `ThreadView` and `ForumScreen`
- Create preview routes: `src/app/portal/preview/forum/{page.tsx,fixtures.ts}`, `preview/forum/thread/page.tsx` (`?state=locked|removed|limit|attachments`), `preview/forum/new/page.tsx`
- Modify: `src/lib/portal/shell/nav.ts` (+ test), `src/lib/portal/shell/load.ts`, `src/components/portal/PortalShell.tsx` (+ test), `NavIcon.tsx`

**Interfaces:**
- Consumes: everything Task 2 produces; `FileUpload` pattern from Phase 1.
- Produces:
  - `NavKey` gains `forum` and `plans`; `navItems({ admin, plans }: { admin: boolean; plans: boolean }): readonly NavItem[]` in the order Home, Updates, Calendar, Files, Forum, Plans (when `plans`), Directory, Admin (when `admin`);
  - `mobileTabs(items): { tabs: NavItem[]; more: NavItem[] }`: the first four in the tab bar plus a "More" sheet holding the rest;
  - `shellViewer` gains `plans: boolean` (leadership-or-above, or lead of any ministry).
- **Copy:** empty list "No threads here yet. Start the first one."; locked banner "This thread is locked."; removed placeholder for admins "Removed by an admin"; the Prayer & Needs guidance line sits above both the list and the new-thread form for that category.

- [ ] **Step 1: Write the failing tests:**
  - `Prayer & Needs list and form show the guidance line; General shows none`;
  - `locked thread hides the reply box for staff and shows "This thread is locked."; admin still sees the reply box`;
  - `admin sees Pin, Lock and Remove; staff sees only Edit and Remove on their own posts`;
  - `navItems({ admin: false, plans: false }) includes Forum and excludes Plans and Admin`;
  - `mobileTabs keeps Home, Updates, Calendar, Files in the bar and puts the rest under More`.
- [ ] **Step 2:** run them. Expected: FAIL.
- [ ] **Step 3:** implement with the Phase 1 kit (`ui.tsx`, `PortalFrame`). No new colours.
- [ ] **Step 4:** `npm test && npm run build`. Expected: PASS. Screenshot the preview routes at 390 and 1440 for a quick self-check (the review pack is Task 14).
- [ ] **Step 5:** commit `feat(portal): forum screens and navigation`.

### Task 4: Plan tracker schema and RLS

**Files:**
- Create: `supabase/migrations/20261215000200_portal_plans.sql`, `src/test/pg/plans.test.ts`
- Modify: `database.types.ts`, `database.aliases.ts` (`PlanStatus`)

**Interfaces:**
- Produces (SQL):
  - enum `public.plan_status` (`not_started|initial|revised|final`);
  - `public.ministry_plans`: `ministry_id` primary key (refs ministries, cascade), `status` default `not_started`, `file_id` null (refs files, set null), `updated_by`, `updated_at` null (null means never changed), `created_at`;
  - definer trigger `portal.ensure_ministry_plan()` after insert on `ministries`, plus a backfill for existing ministries;
  - `portal.can_set_plan_status(ministry uuid, status public.plan_status) returns boolean`: leadership-or-above, or lead of that ministry (any status, per Question 2);
  - invoker trigger `portal.guard_ministry_plan()`: API callers change only `status` and `file_id`; stamps `updated_by`/`updated_at`; refuses a status that `can_set_plan_status` rejects; refuses a `file_id` whose folder's `ministry_id` isn't this row's ministry;
  - definer audit trigger: `plan.status` (from, to) and `plan.file` rows in `audit_log`, `target_type` `ministry`;
  - policies: select and update when `is_leadership()` or `is_lead(ministry_id)`; no insert or delete for `authenticated`.

- [ ] **Step 1: Write the failing tests:**
  - `a new ministry gets a Not started row; existing ministries are backfilled`;
  - `lead updates own ministry’s status; updated_by and updated_at are stamped; audit_log records from and to`;
  - `lead can set Final` (flip to refused if Question 2 is answered "Leadership only");
  - `lead cannot update another ministry’s row; team member and pending user read no rows`;
  - `leadership reads every row and sets any status`;
  - `file from another ministry’s folder or a church-wide folder is refused`;
  - `API cannot change ministry_id, updated_by or updated_at`.
- [ ] **Step 2:** `npx vitest run src/test/pg/plans.test.ts`. Expected: FAIL.
- [ ] **Step 3:** write the migration.
- [ ] **Step 4:** run it, then `npm test`. Expected: PASS.
- [ ] **Step 5:** update types and commit `feat(portal): plan tracker schema and rules`.

### Task 5: Plan tracker board, actions and the planning form link

**Files:**
- Create: `src/lib/portal/plans/{statuses,schema,actions,load,view}.ts` with tests for `statuses`, `schema`, `actions`, `view`
- Create: `src/app/portal/plans/page.tsx`, `src/components/portal/plans/{PlanBoard,PlanRowEditor}.tsx` (+ `PlanBoard.test.tsx`), preview `src/app/portal/preview/plans/{page.tsx,fixtures.ts}` (`?as=lead|leadership&form=none`)
- Modify: `src/lib/portal/env.ts` (+ test), `src/lib/portal/home/links.ts` (drop the `PLANNING_FORM_URL` constant) and its callers, `.env.example`

**Interfaces:**
- Consumes: Task 4 table; `downloadUrl(fileId)` (Phase 1 files actions); `calendarCaller()`.
- Produces:
  - `PLAN_STATUSES: readonly { key: PlanStatus; label: 'Not started'|'Initial'|'Revised'|'Final' }[]`;
  - `planningFormUrl(): string | null` in `env.ts`: `PORTAL_PLANNING_FORM_URL` trimmed, returned only when it parses as an `https:` URL, else null (warns once when set but invalid);
  - `planUpdateSchema` (`ministryId` uuid, `status` enum, `fileId` uuid or null);
  - `updatePlan(input): Promise<ActionResult>`; a `42501` maps to "Only this ministry’s lead or leadership can update this plan.";
  - `loadPlanBoard(): Promise<PlanBoard | null>` with `PlanBoard = { rows: PlanRow[]; canSeeAll: boolean; formUrl: string | null }` and `PlanRow = { ministryId; ministryName; status; updatedAt: string | null; updatedByName: string | null; file: { id; name } | null; editable: boolean; fileChoices: { id; name }[] }` (active ministries only, in `sort_order`);
  - `planSummary(rows): Record<PlanStatus, number>`.
- **Screen:** leadership sees the whole board with the status counts; a lead sees only the ministries they lead, each with a status select and a file picker limited to that ministry’s files. "Last change" reads Month Day, Year or "No changes yet". A ministry with no folder shows "Ask an admin to add a folder for this ministry." The "Open the 2027 planning form" button opens in a new tab and is hidden when `formUrl` is null. Home’s quick link uses `planningFormUrl()`.

- [ ] **Step 1: Write the failing tests:**
  - `statuses are exactly Not started, Initial, Revised, Final in order`;
  - `planningFormUrl returns null for blank, http:, and javascript: values and returns a valid https URL unchanged`;
  - `quickLinks shows the planning form only when the URL is set` (update the existing home test);
  - `planSummary counts each status and includes zeros`;
  - `updatePlan rejects an unknown status before calling Supabase`;
  - `updatePlan maps 42501 to the lead-or-leadership message`;
  - `PlanBoard hides the form button when formUrl is null and shows "No changes yet" for a null updatedAt`.
- [ ] **Step 2:** run them. Expected: FAIL.
- [ ] **Step 3:** implement. The nav item "Plans" appears when `shellViewer.plans` is true (Task 3).
- [ ] **Step 4:** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5:** commit `feat(portal): 2027 plan tracker board`.

### Task 6: Digest data layer and the opt-out

**Files:**
- Create: `supabase/migrations/20261215000300_portal_digest.sql`, `src/test/pg/digest.test.ts`
- Modify: `database.types.ts`; `src/lib/portal/account/{schema,actions,load}.ts` (+ `schema.test.ts`); `src/components/portal/account/ProfileForm.tsx`; every caller of `portal.my_access()` whose row type changes

**Interfaces:**
- Produces (SQL):
  - `profiles.email_digest boolean not null default true` (people may change their own; the Phase 1 guard already allows it; no column select grant to `authenticated`);
  - `portal.my_access()` dropped and recreated with `email_digest` added after `email_announcements`;
  - `portal.digest_runs` (`week_start date` primary key, `claimed_at`, `finished_at`, `sent int`, `failed int`, `skipped int`), service role only;
  - `portal.claim_digest_week(p_week date) returns boolean`: true when no row exists, or the row is unfinished and claimed more than 30 minutes ago; service role only;
  - `portal.finish_digest_week(p_week date, p_sent int, p_failed int, p_skipped int) returns void`: service role only.
- Produces (TS): `profileSchema` gains `emailDigest: z.boolean()`; the account page shows a "Weekly digest email (Monday mornings)" toggle next to announcement emails.

- [ ] **Step 1: Write the failing tests:**
  - `email_digest defaults to true and the owner turns it off`;
  - `my_access returns the caller’s own email_digest`;
  - `staff cannot select another profile’s email_digest`;
  - `claim_digest_week is true once, false for the same week, and true again for an unfinished claim older than 30 minutes`;
  - `authenticated and anon cannot execute claim_digest_week or finish_digest_week`;
  - `profileSchema rejects a non-boolean emailDigest and profileInputFromForm reads the checkbox`.
- [ ] **Step 2:** run them. Expected: FAIL.
- [ ] **Step 3:** implement the migration and the account changes.
- [ ] **Step 4:** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5:** commit `feat(portal): digest opt-out and run ledger`.

### Task 7: Digest builder and sender (no network)

**Files:**
- Create: `src/lib/portal/digest/{week,build,template,run}.ts` with tests, and `src/lib/portal/digest/live.ts` (server-only service-role loaders; no unit test beyond a mocked-client query-shape test)

**Interfaces:**
- Consumes: `expandOccurrences`, `themeFor`, `formatTorontoRange`, `torontoDateString`, `torontoMidnight`; `sendPortalBatch`, `BatchOutcome`; email `layout`/`button`/`escapeHtml` helpers from `email/templates.ts` (export what's needed); Task 6 functions.
- Produces:
  - `DIGEST_WEEKDAY = 1`, `DIGEST_HOUR = 7` (Monday, 7 AM Toronto; Question 4);
  - `digestWeek(now: Date): { weekStart: string; from: Date; to: Date }` (Toronto Monday 00:00 to the next Monday 00:00);
  - `isDigestTime(now: Date): boolean`;
  - `type DigestData = { weekStart: string; from: Date; to: Date; events: (Occurrence & { ministryName: string | null })[]; keyDates: KeyDate[]; updates: { id; title; ministryName: string | null; createdAt: Date }[]; threads: { id; title; category: ForumCategory; createdAt: Date }[]; pendingApprovals: number }`;
  - `type DigestRecipient = { email: string; name: string; leadership: boolean }`;
  - `buildDigest(data, recipient, siteUrl): PortalEmail | null`:
    - week ahead: confirmed only; `leadership` visibility only for leadership recipients; up to 15, then "and N more on the calendar";
    - key dates in the week;
    - updates from the last 7 days, church-wide first, up to 8;
    - new threads from the last 7 days, up to 6; Prayer & Needs only as a count ("2 new prayer requests in the forum"), never a title;
    - leadership only: "N events waiting for approval" when N > 0;
    - the month’s theme line;
    - null when there are no events, key dates, updates or threads (and, for leadership, no waiting events);
    - subject "This week at Kingsway: <Month Day>"; footer "You get this because the weekly digest is on for your account." with a link to `/portal/account`;
  - `type DigestDeps = { enabled(): boolean; loadData(week): Promise<DigestData>; recipients(): Promise<DigestRecipient[]>; claim(weekStart: string): Promise<boolean>; finish(weekStart: string, o: { sent: number; failed: number; skipped: number }): Promise<void>; sendBatch(messages: PortalBatchMessage[], key: string): Promise<BatchOutcome>; siteUrl: string }`;
  - `type DigestRunOutcome = { status: 'disabled' } | { status: 'not-time' } | { status: 'already-sent' } | { status: 'sent'; sent: number; failed: number; skipped: number } | { status: 'failed' }`;
  - `runWeeklyDigest(now: Date, deps: DigestDeps, opts?: { force?: boolean }): Promise<DigestRunOutcome>`: order is enabled, then time (skipped by `force`), then claim, then build per recipient, then one batch with idempotency key `portal-digest/<weekStart>`, then finish. Never throws;
  - `liveDigestDeps(): DigestDeps` in `live.ts`: service-role reads that already exclude removed threads and declined events; recipients are approved, `email_confirmed`, `email_digest` true.

- [ ] **Step 1: Write the failing tests** (every file stubs deps; `run.test.ts` also `vi.mock("resend")` and asserts the constructor is never called):
  - `digestWeek at 7:30 AM Toronto on Monday, March 15, 2027 starts 2027-03-15 and ends 2027-03-22 at Toronto midnight`;
  - `isDigestTime: Monday, January 4, 2027 is true at 12:05 UTC and false at 11:05 UTC; Monday, March 15, 2027 is true at 11:05 UTC and false at 12:05 UTC; Monday, November 8, 2027 is true at 12:05 UTC` (Review Focus 3);
  - `staff recipient never sees a leadership-visibility event; a leadership recipient does` (Review Focus 2);
  - `proposed and declined events are left out even if loadData returns them` (Review Focus 2);
  - `Prayer & Needs threads show only as a count; the title never appears in html or text` (Review Focus 2);
  - `returns null for an empty week; leadership with 1 waiting event still gets one`;
  - `escapes HTML in event, update and thread titles`;
  - `text part carries the /portal/account link and no em dash`;
  - `runWeeklyDigest returns disabled and calls neither claim nor sendBatch when not enabled`;
  - `returns not-time outside Monday 7 AM Toronto unless force`;
  - `second run for the same week returns already-sent and sends nothing` (Review Focus 3);
  - `sends one message per non-empty recipient with key portal-digest/2027-03-15 and finishes with sent, failed and skipped`;
  - `a loadData failure returns failed and still never throws`.
- [ ] **Step 2:** run them. Expected: FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** `npm test`. Expected: PASS.
- [ ] **Step 5:** commit `feat(portal): weekly digest builder and sender`.

### Task 8: Digest schedule route and admin preview

**Files:**
- Create: `docs/research/2026-12-15-phase-2-platform.md` (Vercel Cron section), `src/app/api/portal/digest/route.ts` (+ `route.test.ts`), `vercel.json`, `src/app/portal/admin/digest/page.tsx`, `src/components/portal/admin/DigestPreview.tsx`
- Modify: `src/lib/portal/env.ts` (+ test), `src/lib/portal/access.ts` (+ test), `src/proxy.ts`, `src/lib/portal/shell/nav.ts` or the admin frame’s sub-nav, `.env.example`

**Interfaces:**
- Consumes: `runWeeklyDigest`, `liveDigestDeps`, `buildDigest`, `digestWeek` (Task 7); `can_administer` guard (Phase 1 `admin/guard.ts`).
- Produces:
  - `digestEnabled(): boolean` (`PORTAL_DIGEST_ENABLED === "true"` exactly), `cronSecret(): string | null` (`CRON_SECRET`, at least 32 chars, else null);
  - `isDigestRoutePath(path): boolean` in `access.ts`; the proxy skips it like the calendar feed;
  - `GET(request: Request): Promise<Response>` on `/api/portal/digest`: 401 unless `Authorization: Bearer <CRON_SECRET>` matches (constant-time compare, 401 also when the secret is unset); otherwise `runWeeklyDigest(new Date(), liveDigestDeps())` and JSON `{ status }` with `Cache-Control: no-store`; Node runtime, never cached;
  - `vercel.json` `crons`: `{ "path": "/api/portal/digest", "schedule": "0 11 * * 1" }` and `{ ..., "schedule": "0 12 * * 1" }`;
  - `/portal/admin/digest`: admin-only, renders `buildDigest` for this week with live data as the admin would get it, with a "View as staff" toggle (`?as=staff`). No send button.

- [ ] **Step 1: Research (hard gate).** Read Vercel’s Cron docs through Context7 and `node_modules/next/dist/docs/` for route handlers in Next 16. Record in the research note: the `CRON_SECRET` header, UTC schedules, Hobby versus Pro timing precision, retry behaviour, how to keep the handler dynamic. Show Dwayne the note and wait for his OK before Step 3.
- [ ] **Step 2: Write the failing tests:**
  - `401 without a bearer, with a wrong secret of the same length, and when CRON_SECRET is unset`;
  - `200 {"status":"disabled"} when PORTAL_DIGEST_ENABLED is unset, and the batch sender is never called`;
  - `digestEnabled is false for "TRUE", "1" and blank`;
  - `decidePortalAccess lets /api/portal/digest through with no session; /api/portal/other still needs one`;
  - `vercel.json schedules /api/portal/digest at 0 11 * * 1 and 0 12 * * 1` (reads the file).
- [ ] **Step 3:** run them. Expected: FAIL. Then implement.
- [ ] **Step 4:** `npm test && npm run build`. Expected: PASS. Locally, `curl -s -o /dev/null -w "%{http_code}" localhost:3000/api/portal/digest` returns 401 (check the port is free first).
- [ ] **Step 5:** commit `feat(portal): digest schedule route, kept off by default`.

### Task 9: Public calendar data and the Public option on events

**Files:**
- Create: `supabase/migrations/20261215000400_portal_public_calendar.sql`, `src/test/pg/public-calendar.test.ts`
- Modify: `database.types.ts`; `src/lib/portal/calendar/schema.ts` (+ test), `actions.ts`; `src/components/portal/calendar/{EventFormFields,EventBadges,EventDetailView}.tsx` (+ the form test)

**Interfaces:**
- Produces (SQL):
  - `events.public_summary text` (≤ 500);
  - `portal.guard_event()` replaced: the 0800 body plus one rule: when a caller below leadership changes `title` or `public_summary` on an event whose visibility is `public` and status is `confirmed`, it goes back to `proposed` and the approval stamps clear;
  - `portal.public_calendar(p_from timestamptz, p_to timestamptz)` returns table `(id uuid, title text, public_summary text, starts_at timestamptz, ends_at timestamptz, all_day boolean, recurrence public.event_recurrence, recurrence_until date, location_name text, ministry_name text)`: confirmed and public only; one-off events overlapping the window, repeating series that started before `p_to` and run to or past `p_from`; window capped at 400 days; archived ministries give a null name; `grant execute` to `service_role` only.
- Produces (TS):
  - `eventSchemaFor({ canPublish }: { canPublish: boolean })` replaces the single `eventSchema` export (keep `eventSchema = eventSchemaFor({ canPublish: false })` for existing callers); adds `publicSummary` (optional, ≤ 500, only kept when visibility is public);
  - the form offers "Public (on kclcministries.org once confirmed)" to leadership only, with the summary field shown when it's chosen; event detail shows an "On the website" badge for confirmed public events;
  - `saveEvent`, `approveEvent`, `declineEvent` and `deleteEvent` call `revalidatePath("/events")` when the event is or was public.

- [ ] **Step 1: Write the failing tests:**
  - `public_calendar returns only confirmed public events` (proposed public, confirmed staff and leadership events left out);
  - `public_calendar’s columns are exactly the ten above` (no notes, owner, creator, approver, support teams);
  - `anon and authenticated cannot execute public_calendar; anon still reads no events`;
  - `a weekly public series that started before p_from is returned`;
  - `a lead retitling a confirmed public event sends it back to proposed; leadership retitling keeps it confirmed` (Review Focus 4);
  - `a lead editing public_summary of a confirmed public event sends it back to proposed` (Review Focus 4);
  - `eventSchemaFor({ canPublish: false }) rejects public; canPublish: true accepts it with a 500-char summary and rejects 501`.
- [ ] **Step 2:** run them. Expected: FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5:** commit `feat(portal): public flag on events and the public calendar source`.

### Task 10: Public `/events` page on kclcministries.org

**Files:**
- Modify: `docs/research/2026-12-15-phase-2-platform.md` (Next 16 caching section)
- Create: `src/lib/events/public.ts` (server-only loader), `src/lib/events/view.ts` (+ tests for both), `src/app/events/page.tsx`, `src/components/events/EventsList.tsx` (+ test)
- Modify: `src/components/Navigation.tsx`, `src/components/Footer.tsx` (+ `Footer.test.tsx`)

**Interfaces:**
- Consumes: `portal.public_calendar` (Task 9) through `createPortalAdminClient()`; `expandOccurrences`, `formatTorontoRange`.
- Produces:
  - `type PublicCalendarRow` (the function’s ten columns, camel-cased);
  - `type PublicOccurrence = { id: string; title: string; summary: string | null; startsAt: Date; endsAt: Date; allDay: boolean; location: string | null; ministry: string | null }`;
  - `publicOccurrences(rows: PublicCalendarRow[], from: Date, to: Date): PublicOccurrence[]` (sorted by start);
  - `groupByMonth(items: PublicOccurrence[]): { month: string; items: PublicOccurrence[] }[]` (month label like "January 2027", Toronto time);
  - `PUBLIC_EVENTS_DAYS = 90`; `loadPublicEvents(now?: Date): Promise<PublicOccurrence[]>`: returns `[]` and logs a code when env is missing or the call fails, so the page always builds;
  - dev-only fixtures when `NODE_ENV === "development"` and `PORTAL_PREVIEW_FIXTURES === "1"`, for screenshots;
  - `/events`: indexable, uses `PageHero`, lists by month (date and time range, title, location, ministry, summary); empty state "No public events are on the calendar right now. Join us on Sunday." linking to `/visit`; refreshed at most every 15 minutes, plus the on-demand revalidation from Task 9.

- [ ] **Step 1: Research (hard gate).** Read `node_modules/next/dist/docs/` on caching and revalidation in Next 16 (`revalidate` segment config versus `"use cache"`/`cacheLife`, and `revalidatePath`). Add the chosen mechanism to the research note, show Dwayne, and wait for his OK before Step 3.
- [ ] **Step 2: Write the failing tests:**
  - `a weekly public series expands to every Sunday in a 90-day window`;
  - `an 11:30 PM January 31, 2027 event groups under January 2027`;
  - `PublicOccurrence keys are exactly id, title, summary, startsAt, endsAt, allDay, location, ministry`;
  - `loadPublicEvents returns [] when SUPABASE_SECRET_KEY is missing and never throws`;
  - `fixtures are ignored when NODE_ENV is production`;
  - `EventsList renders the empty state copy with a link to /visit`;
  - `Navigation and Footer link to /events` (per Question 3).
- [ ] **Step 3:** run them. Expected: FAIL. Then implement.
- [ ] **Step 4:** `npm test && npm run build` with no Supabase variables set. Expected: PASS, and `/events` renders the empty state on `next start`.
- [ ] **Step 5:** commit `feat(site): public events page fed by the staff calendar`.

### Task 11: Offboarding in the database

What Phase 1 already does, and this task doesn't rebuild: `suspendPerson` (status `suspended`, a permanent Auth ban, retried on a second run, last-admin guard, aal2 required), `reinstatePerson` (lifts the ban, status back to `approved`), the proxy signing out declined and suspended people, and RLS refusing every read to anyone not `approved`. Suspension never touches memberships today. The gap is one transactional offboard step that also clears memberships, hands over future events, ends sessions and leaves an audit record a checklist screen can read back.

**Files:**
- Create: `supabase/migrations/20261215000500_portal_offboarding.sql`, `src/test/pg/offboarding.test.ts`
- Modify: `src/test/pg/stubs.sql` (stub `auth.sessions (id uuid, user_id uuid)` and `auth.refresh_tokens (id bigint, user_id text, session_id uuid)`), `database.types.ts`, plus the suspended-access tests in `src/test/pg/forum.test.ts`, `plans.test.ts`, `digest.test.ts`

**Interfaces:**
- Consumes: `portal.can_administer()`, `portal.session_aal2()`, `portal.guard_last_admin` (Phase 1); `public.events`, `public.ministry_members`, `public.ministry_plans`, `public.audit_log`.
- Produces (SQL):
  - `portal.offboard_person(p_profile uuid, p_successor uuid default null) returns jsonb`, security definer, granted to `authenticated` and `service_role`. It raises `42501` unless `can_administer()` and `session_aal2()`, and when `p_profile` is the caller. It runs in one transaction and, in order:
    1. sets `status = 'suspended'` when it isn't already (the last-admin guard still applies);
    2. deletes every `ministry_members` row for the person (the Phase 1 membership audit trigger records each one);
    3. moves `owner_id` on events the person owns that start (or, for a series, still repeat) after `now()` to `p_successor`, or to null when no successor is given. A successor must be approved and either leadership-or-above or a member of that event's ministry; otherwise that event goes to null too. Proposed events stay proposed, so leadership's approval queue is unchanged;
    4. writes one `audit_log` row, action `profile.offboard`, with `detail` `{ successor, memberships_removed: [{ ministry_id, role }], ministries_without_lead: [ministry_id], events_reassigned: [event_id], events_unowned: [event_id], already_suspended: bool }`;
    5. returns that same `detail`.
    Past posts, threads, replies, files, past events and plan stamps keep their author and owner. A second run finds nothing left to move, still writes a row, and returns empty lists with `already_suspended: true`.
  - `portal.end_sessions(p_profile uuid) returns integer`, security definer, `service_role` only: deletes the person's rows in `auth.sessions` (refresh tokens go with them) and returns the count. It's built only if the Task 12 research step confirms the approach; otherwise this item is dropped and the research note says why.
  - No delete or purge function for profiles, and no scheduled job.

- [ ] **Step 1: Write the failing tests** in `offboarding.test.ts`:
  - `staff, leadership and an admin at aal1 cannot run offboard_person; an admin at aal2 can`;
  - `an admin cannot offboard themselves; offboarding the last admin is refused`;
  - `offboard suspends, removes every membership and audits each removal plus one profile.offboard row`;
  - `a ministry whose only lead was offboarded is listed in ministries_without_lead`;
  - `future events move to an eligible successor; past events keep the original owner`;
  - `with no successor, or an ineligible one, future events end up with no owner and are listed in events_unowned`;
  - `posts, threads, files and plan stamps still name the offboarded person`;
  - `running it twice is safe: the second run changes nothing else and reports already_suspended`;
  - `reinstating (status back to approved, as an admin) restores status only: memberships stay empty and events stay with the successor`;
  - `end_sessions deletes only that person’s sessions and authenticated cannot execute it` (only if kept);
  - `no function in the portal schema deletes from public.profiles or auth.users` (query `pg_proc` source for `delete from public.profiles` and `delete from auth.users`).
  In `forum.test.ts`, `plans.test.ts` and `digest.test.ts`: `a suspended person at aal2 reads no threads, replies, attachments, plan rows or digest flags, and every write is refused`.
- [ ] **Step 2:** run them. Expected: FAIL.
- [ ] **Step 3:** write the migration and stubs.
- [ ] **Step 4:** `npm test`. Expected: PASS, Phase 1 suites included.
- [ ] **Step 5:** commit `feat(portal): offboarding in one step, kept suspended`.

### Task 12: Offboard action and checklist screen

**Files:**
- Create: `src/lib/portal/admin/offboard.ts` (+ test), `src/lib/portal/admin/offboard-checklist.ts` (+ test), `src/app/portal/admin/people/[id]/offboard/page.tsx`, `src/components/portal/admin/{OffboardForm,OffboardChecklist}.tsx` (+ `OffboardChecklist.test.tsx`), preview `src/app/portal/preview/admin/offboard/{page.tsx,fixtures.ts}`
- Modify: `docs/research/2026-12-15-phase-2-platform.md` (Supabase sessions section), `src/lib/portal/admin/auth-admin.ts` (`endSessions`), `src/components/portal/admin/PersonRow.tsx` (an "Offboard" link beside Suspend for approved people), `src/app/portal/admin/ministries/page.tsx` (a "No lead" badge), `src/lib/portal/access.test.ts`, `src/app/api/portal/calendar/[token]/route.test.ts`, `docs/portal/ACCESS-POLICY-DRAFT.md`

**Interfaces:**
- Consumes: `portal.offboard_person` (Task 11); Phase 1 `begin`/`requireAdmin`/`requireAal2`, `setBan`, `BAN_FOREVER`, `logAdminAction`.
- Produces:
  - `type OffboardSummary = { successorId: string | null; membershipsRemoved: { ministryId: string; role: MinistryRole }[]; ministriesWithoutLead: string[]; eventsReassigned: string[]; eventsUnowned: string[]; alreadySuspended: boolean }` and `parseOffboardSummary(json: unknown): OffboardSummary | null` (Zod);
  - `offboardPerson({ profileId, successorId }: { profileId: string; successorId: string | null }): Promise<{ ok: true; summary: OffboardSummary; banned: boolean; sessionsEnded: number | null } | { ok: false; error: string }>`: admin and aal2 checked in the action **and** in SQL; calls the RPC as the admin, then `setBan(id, BAN_FOREVER)`, then `endSessions(id)`, logging `auth.ban` and `auth.sessions_ended` with `logAdminAction`. Any failure before the RPC returns an error and changes nothing; a ban or session failure after it returns ok with `banned: false` or `sessionsEnded: null`, and the checklist says to select Offboard again;
  - `endSessions(userId): Promise<number | null>` in `auth-admin.ts`, per the research step; never throws;
  - `checklistItems(summary, names): { done: string[]; toDo: { text: string; href?: string }[] }`, with the fixed by-hand items, in this wording:
    - "Collect any church keys, fobs or access cards."
    - "Change any shared passwords they knew, and remove them from shared accounts."
    - "Remove them from staff group chats and email lists."
    - "Pass on anything they were working on to their ministry’s team."
    plus one item per ministry left without a lead ("Choose a new lead for Youth", linking to the ministry) and one per event left without an owner ("Give an owner to Easter rehearsal", linking to the event);
  - the confirm step: `/portal/admin/people/[id]/offboard` shows the person, their memberships, their future events and an optional successor picker, with "Offboard <name>" behind a confirm dialog ("Offboard <name>? They’ll be signed out, removed from their ministries and blocked from signing in. Their past posts and files stay."). After it runs, the same page shows the checklist, read back from the latest `profile.offboard` audit row, so it can be reopened later.
- **Reinstate:** unchanged from Phase 1. Its success message becomes "<name> is reinstated. Add them back to their ministries from People." so the admin knows memberships don't come back.

- [ ] **Step 1: Research (hard gate).** Check the Supabase Auth Admin API in Context7: whether any call ends every session for a user id with the secret key (`auth.admin.signOut` takes the user's JWT, not an id, so it likely doesn't). If none does, record whether deleting `auth.sessions` rows from a service-role SQL function is supported on hosted Supabase, and what an existing access token can still do until it expires (RLS already refuses a suspended person). Add it to the research note, show Dwayne, and wait for his OK before Step 3. If neither route is safe, drop `end_sessions` from Task 11 and say so in the note.
- [ ] **Step 2: Write the failing tests:**
  - `offboardPerson refuses a non-admin, an admin at aal1, and the admin’s own id, and never calls the RPC`;
  - `offboardPerson returns ok with banned false when the ban fails after the RPC, and the checklist asks to run it again`;
  - `parseOffboardSummary rejects malformed audit detail`;
  - `checklistItems lists the four by-hand items, one item per ministry without a lead and one per unowned event, with no em dash`;
  - `OffboardChecklist shows "Nothing left to hand over" when there are no ministries or events to fix`;
  - `decidePortalAccess signs a suspended person out from /portal/forum, /portal/plans and /portal/admin, and denies /api/portal/* with the API denial`;
  - `the calendar feed returns 404 for a suspended owner’s token`;
  - `reinstatePerson’s message tells the admin to add memberships back`.
- [ ] **Step 3:** run them. Expected: FAIL. Then implement, and add one line to `ACCESS-POLICY-DRAFT.md` under "When someone steps down or leaves": "We keep a suspended account rather than deleting it, so the record of who did what stays intact. An admin can reinstate it if the person returns." (The draft says suspension happens within a week and that history stays; it doesn't contradict keeping accounts indefinitely.)
- [ ] **Step 4:** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5:** commit `feat(portal): offboard action and handover checklist`.

### Task 13: End-to-end flows, reviews and launch docs

**Files:**
- Modify: `e2e/portal.spec.ts`, `docs/portal/LAUNCH-CHECKLIST.md`, `docs/portal/ACCESS-POLICY-DRAFT.md`, `.env.example`

- [ ] **Step 1:** confirm the Rebase point has been handled (Task 0 line dated). If Phase 1 hasn't merged yet, note that here, and rebase before Task 14 if it merges in the meantime.
- [ ] **Step 2:** extend `e2e/portal.spec.ts` (skips without staging, as Phase 1): a staff member starts a thread in Prayer & Needs and sees the guidance line; an admin locks it and the reply box disappears; a lead sets their ministry plan to Initial; leadership sees the change on the board; a leadership user marks an event Public and, once confirmed, it appears on `/events`; an admin offboards a test lead, who is then refused at `/portal` and sees no data, and reinstating them brings back sign-in but not their ministries. Run `npm run e2e`; record PASS or SKIPPED in the launch checklist, never claim a skipped run passed.
- [ ] **Step 3:** run a fresh `security-reviewer` agent over the four new migrations, `src/app/api/portal/digest`, `src/lib/portal/{forum,plans,digest}`, `src/lib/portal/admin/offboard*.ts`, `src/lib/events`. Fix every CRITICAL and HIGH, then `npm test`.
- [ ] **Step 4:** run a fresh `code-reviewer` over `git diff main...HEAD` (or `feat/staff-portal...HEAD` before the rebase). Fix the findings.
- [ ] **Step 5:** add a "Phase 2" section to `LAUNCH-CHECKLIST.md`: the push gate and digest switch from Task 0; `PORTAL_PLANNING_FORM_URL`, `CRON_SECRET`, `PORTAL_DIGEST_ENABLED`; `prune_logs` now also clears `forum_log`; on the preview, `curl` returns 401 for `/api/portal/digest` without the secret and 200 for `/events`. Add one line to the access policy under "What never goes in the portal": prayer requests about someone else need their permission first.
- [ ] **Step 6:** `npm test && npm run build`. Commit `test(portal): phase 2 end-to-end flows and launch docs`.

### Task 14: Design Office evidence pack and review

**Files:**
- Create: `docs/design-office/portal-phase-2.md`; screenshots in `docs/screenshots/portal/phase-2/` (gitignored)
- Modify: `../LEDGER.md` (only on SHIP)

- [ ] **Step 1:** check the port is free, start `next dev` with `PORTAL_PREVIEW_FIXTURES=1`, and prove it with `curl` (200 on `/portal/preview/forum`).
- [ ] **Step 2:** capture each route at 390 and 1440, full page and fold (`<slug>-390.png`, `-390-fold.png`, `-1440.png`, `-1440-fold.png`), the same way as `docs/design-office/portal-launch.md`: the forum list for all five categories, new thread (Prayer & Needs), thread (normal, locked, removed as admin, with attachments, rate-limited error), plans (leadership board, lead editor, no form URL), account (digest toggle), admin digest preview (leadership and `?as=staff`), the digest email rendered at 600 px and 390 px, `/events` (filled and empty), the event form with Public chosen, the offboard confirm step and its checklist (with and without items left to do), the "No lead" badge on Ministries, and the mobile "More" sheet.
- [ ] **Step 3:** run the Phase 1 measurement script on every capture (overflow, clipped text, widows, tap targets under 44 px, worst contrast) and fill the measurements table.
- [ ] **Step 4:** write `portal-phase-2.md` in the `portal-launch.md` structure: piece, one-page brief, tokens, route table, state captures, measurements, defects found (listed, not fixed). Status line: "Not yet reviewed by the Design Office." The maker doesn't judge.
- [ ] **Step 5:** run the Design Office review (`corex-creative-council`, fresh reviewer agents, the heads and standards for screens and email). Apply fixes, re-capture, repeat until SHIP. Stamp `../LEDGER.md` with the `Design Office: SHIP` line. If it can't finish before launch, everything stays labelled "not yet reviewed".
- [ ] **Step 6:** commit `docs(portal): phase 2 Design Office evidence pack`.

---

## Decisions from Dwayne

- **December 14, 2026: offboarding joins Phase 2** (spec section 7, item 3), as Tasks 11 and 12.
- **December 14, 2026: offboarded accounts stay suspended indefinitely.** They're never deleted, automatically or on a schedule, and no task adds a purge job. A suspended person's data stays as it is, including their name on past posts, threads, files, events and plan changes. Reinstate restores `approved` status only; an admin re-assigns memberships and roles by hand. Tested in Task 11 and stated in the access policy draft in Task 12.

## Questions for Dwayne

Most important first. The build follows the recommended answer until Dwayne says otherwise.

1. **Does the forum send email?** Recommended: no forum emails; new threads show up in the Monday digest only. Per-post email would turn a 50-person forum into inbox noise and duplicate the announcements channel. If Dwayne wants "email me when someone replies to my thread", it's added to Task 2 with its own opt-out and a send limit.
2. **Can a ministry lead mark their own plan Final, or only Leadership?** Recommended: leads can set any status, including Final. Final is a stage of the ministry’s own submission in Patrick’s form, and Leadership can change any row. If the answer is "Leadership only", `portal.can_set_plan_status` changes in Task 4 and one test flips.
3. **Where does the public calendar appear on kclcministries.org?** Recommended: a new `/events` page linked from the main navigation and the footer. A home page "Coming up" strip can follow once there are public events to show. Changes Task 10.
4. **Digest send time.** Recommended: Monday at 7:00 AM, America/Toronto. Changes the constants in Task 7.
5. **Who can start threads in Upcoming?** Recommended: any approved staff member, the same as every other category. The calendar stays the record of what’s actually booked. If it should be leads and leadership only, `portal.can_start_thread` changes in Task 1.
6. **Must Offboard name a successor?** Recommended: optional. With no successor, the person's future events lose their owner and show on the checklist for Leadership to assign. Making it required changes the form and `offboardPerson` in Task 12.
7. **Does offboarding email the person?** Recommended: no, the same as Phase 1's Suspend; a pastor or lead tells them in person. If yes, Task 12 adds a short, neutral email with no reason given.

## Calls made by Claude

- **Forum removal is soft.** Removed threads and replies stay in the database, disappear for everyone but admins, and are audited. Authors may remove their own posts; only admins restore. Authors may edit their own posts, marked "edited".
- **Admins can still reply in a locked thread,** so they can explain why it's locked.
- **No "report" button.** The access policy already says to tell an admin; the Prayer & Needs line repeats the permission rule.
- **Forum rate limit:** 20 threads plus replies per person per rolling hour, enforced by an insert trigger so a direct API call can't skip it. Attachments share the Phase 1 limit of 50 uploads an hour, with at most 5 per post.
- **Forum attachments live in the existing private `portal-files` bucket** under `forum/<thread_id>/`, with their own table and storage policies. `portal.file_row_exists` is extended so the orphan-delete rule covers them.
- **Forum bodies use the Phase 1 safe Markdown** (`renderPostMarkdown`).
- **Guidance line wording:** "Please don’t post anyone’s private details without their permission."
- **Plan tracker visibility:** leads see and edit only the ministries they lead; Leadership and Admin see the whole board. Team members don't see the tracker.
- **The plan file must sit in a folder that belongs to that ministry.** A ministry with no folder sees a prompt to ask an admin.
- **The planning form URL is the env var `PORTAL_PLANNING_FORM_URL`** (https only), replacing the empty constant in `home/links.ts`. Home and the tracker read the same value.
- **Digest content:** confirmed events only; leadership also gets the count of events waiting for approval; Prayer & Needs threads appear only as a count, never by title; a recipient with nothing to read gets no email that week.
- **Digest opt-out defaults to on** (`email_digest` true) for everyone, with the toggle on My account. Unsubscribe links to `/portal/account`, the same as announcements.
- **Digest scheduling:** Vercel Cron calls at 11:00 and 12:00 UTC every Monday, and the route sends only at 7 AM Toronto, which handles daylight saving on any Vercel plan. The cron entries ship in `vercel.json` but the route does nothing until `PORTAL_DIGEST_ENABLED=true`. A `digest_runs` ledger and the Resend idempotency key stop double sends.
- **Admin digest preview** at `/portal/admin/digest`, with no send button.
- **Public calendar read path: server-side with the service role, cached (ISR), not an `anon` RLS policy.** The spec’s rule that the database refuses anyone not signed in stays true; `anon` gains no grants and the anon key gains no new reach. The one function the page calls is SECURITY DEFINER, granted to `service_role` only, and returns ten safe columns, so even a bug in the page’s query can't select notes or contacts. Every visitor sees the same list, so caching costs nothing, and the page still builds when Supabase is unreachable.
- **Events get an optional public summary** (500 characters), shown only on the website. When someone below Leadership edits the title or summary of a confirmed public event, it goes back to Proposed and drops off the site until re-approved.
- **The public page shows the next 90 days.**
- **Navigation:** Forum for everyone, Plans for leads and Leadership. On mobile the tab bar keeps four tabs plus a "More" sheet. The Design Office reviews this.
- **Offboarding is one SQL function in one transaction,** so a half-finished run can't leave someone suspended but still in their ministries, and a second run is a safe no-op that retries the sign-in block.
- **Events with no successor get no owner** rather than defaulting to the admin who ran the offboard; the checklist lists each one for Leadership to assign. Only future events move; past events keep the original owner.
- **The checklist is read back from the `profile.offboard` audit row,** so an admin can reopen it later without a new table.
- **The by-hand checklist items:** church keys and fobs, shared passwords and accounts, staff group chats and email lists, handing over work in progress.
- **Ending sessions depends on the research step in Task 12.** If Supabase gives no safe server-side way to end a user's sessions, the Auth ban plus RLS (which already refuses a suspended person) are the controls, and the note records how long an existing access token lives.
- **Types are hand-edited during the build** because `npm run gen:types` reads the live project; they're regenerated after the push gate.
