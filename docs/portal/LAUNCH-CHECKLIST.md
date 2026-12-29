# KCLC Staff Portal: launch checklist

Phase 1 merges to the live site around December 26, 2026, for an unannounced pilot on kclcministries.org (decided by Dwayne, December 14). The public launch is December 31. Work top to bottom. Tick a line only when it's done and checked, not when it's started.

## 1. Task 0 accounts (with Dwayne)

- [ ] KCLC Supabase project on the Pro plan. Dwayne, December 14, 2026: upgrade after the staff pilot, before the public launch on December 31. During the pilot (Free plan): no backups, no session timeout. So pilot staff sign out on shared computers, and no data that can't be re-entered goes in. Export a copy of the pilot data before the upgrade.
- [ ] Push migrations 20261214000100 to 20261214000800 in order. 0800 backfills any admin or leadership row with no two-step date to today and then refuses new ones.
- [ ] Expose the `portal` schema in the Data API. This is intended: the helper functions in it check the caller themselves (0800 gates `blackout_label` and `file_row_exists` on an approved caller).
- [ ] Session inactivity timeout 12 hours, and a time-box of 30 days (Auth, Sessions).
- [ ] Email templates (Auth, Email Templates): all four use the token_hash confirm link, `{{ .SiteURL }}/portal/auth/confirm?token_hash={{ .TokenHash }}&type=<type>`, with:
  - Confirm signup: `type=signup` (mandatory: it triggers the admin notice and the pending page);
  - Magic link: `type=magiclink`;
  - Reset password: `type=recovery`;
  - Invite: `type=invite`.
- [ ] The Supabase Site URL equals `PORTAL_SITE_URL`. Until the merge that's the preview alias; switch both to `https://kclcministries.org` (and add `https://kclcministries.org/portal/auth/confirm**` to the redirect allow-list) at the merge, before the pilot starts.
- [ ] Magic links land on `/portal`: the template carries no `next`, so the sign-in page's return path isn't kept.
- [ ] Redirect allow-list: `/portal/auth/confirm**`.
- [ ] Regenerate `database.types.ts`.
- [ ] Confirm `storage.objects.owner_id` is stamped on signed uploads.
- [ ] Schedule `portal.prune_logs()` daily with pg_cron. It clears the contact log, the announcement email log and, since 0800, the upload log.
- [ ] Leave Supabase Auth CAPTCHA off. The portal's own Turnstile on sign-up and the Supabase Auth rate limits are the controls. Set the rate limits (sign-ups, sign-ins, OTP and verify) to the lowest values that still let a pilot group through. Turning CAPTCHA on needs a code change first: Turnstile on every auth form and `captchaToken` passed to each auth call (Phase 2).
- [x] (Superseded December 19, 2026: the portal's own KCLC "authenticator added" alert tells the person instead; Supabase's built-in notice is off, see the authenticator alerts section.) Turn on the "MFA factor enrolled" security notification email, so a person hears about a second factor they didn't add.
- [ ] Bootstrap the first admin by hand in the SQL editor: approved, `church_role = 'admin'`, `mfa_required_from = current_date`. Sign in as them and enrol the authenticator app straight away, before inviting anyone else.
- [ ] Resend domain and keys.
- [ ] Google Workspace SPF, DKIM and DMARC plus the Resend records in the TMDHosting cPanel DNS Zone Editor (the domain currently has no TXT records).
- [ ] Vercel environment variables.

## 2. Inputs from KCLC

- [ ] The 12 monthly theme scriptures (KJV, labelled "(KJV)").
- [ ] The ministries list with leads.
- [ ] Leadership names and emails.
- [ ] Other admins.
- [ ] ~~The planning form URL.~~ Retired: 2027 plans live in the portal (see "One-time: 2027 ministry plans release" below).

## 3. Verification

- [ ] e2e `portal.spec.ts` against staging. Status: **SKIPPED** until a staging project exists. Last run December 13, 2026: all 6 tests skipped with "Staging portal not configured: set E2E_BASE_URL, E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD." Staging also needs "Confirm email" off and Turnstile test keys (see the top of `e2e/portal.spec.ts`).
- [ ] Vercel preview: `curl` returns 200 for `/portal/sign-in`, and `/portal` returns a 307 to sign-in.
- [ ] `curl -I` on a portal page shows `Cache-Control: private, no-store`.
- [ ] Lighthouse mobile on sign-in. Local baseline below; rerun on the Vercel preview.
- [ ] Apple Calendar and Google Calendar subscribe to the .ics feed.
- [ ] A real-phone check of every screen (Design Office).
- [ ] Signed-in Core Web Vitals on /portal, /portal/search and /portal/changes after deploy (Dwayne).
- [ ] Real-phone daylight check of the What’s new nav dot and page (Dwayne).
- [ ] On the Vercel preview, check the portal CSP in the browser console: sign-in with Turnstile, authenticator setup and a file upload all work with no blocked requests. Church Center's script is blocked on portal pages by design.

### Known residual risk: session cookies readable by JavaScript

The portal still uses the Supabase browser client for authenticator setup and verify and for direct-to-storage uploads, so the `sb-*` session cookies aren't HttpOnly. Moving those flows server-side was tried in the final fix wave and stopped: the aal2 cookie refresh after a server-side verify can't be proven without a live project, and uploads need the browser client. The CSP on `/portal` (no third-party scripts, `connect-src` limited to the site and Supabase) is the compensating control. Revisit in Phase 2 with a staging project.

### Lighthouse baseline (December 13, 2026, Lighthouse 13.8.0, mobile)

| Route | Build | Performance | Accessibility | Best practices | SEO |
|---|---|---|---|---|---|
| `/portal/sign-in` | local production (`next start`) | 99 | 100 | 96 | 63 |
| `/portal/preview` | `next dev` | 97 | 100 | 96 | 63 |
| `/portal/preview/calendar` | `next dev` | 99 | 99 | 96 | 63 |

Notes on these numbers:

- The preview routes redirect (proxy) or 404 (page) in a production build by design, so they were scored on the dev server. Treat their performance as a rough guide only.
- SEO is 63 everywhere because the portal is `noindex` on purpose. That's correct for a staff portal.
- Best practices loses points for one console 404: `/_vercel/insights/script.js` only exists on Vercel. It should clear on the preview deploy.
- Accessibility on the calendar preview flagged `heading-order` (an `h3` day panel with no `h2` above it). Fixed in the final fix wave: day headings are now `h2`. Rerun to confirm.
- The local build had no Supabase variables, so `/portal` redirected to `/portal/sign-in?error=1`. On the preview, with variables set, it should redirect to plain sign-in.

## 4. Gates

- [ ] Security review.
- [ ] Whole-branch code review.
- [ ] Design Office launch SHIP stamped in `../LEDGER.md`.

## 5. Rollout

- [ ] Merge to main around December 26 with Dwayne's go-ahead, only once every gate in section 4 has passed. Vercel instant rollback is the way back if the public site misbehaves.
- [ ] Switch the Supabase Site URL and `PORTAL_SITE_URL` (Production) to `https://kclcministries.org`, then run one sign-up on the live site end to end.
- [ ] 3 to 5 test leaders, December 28 to 30, at kclcministries.org/portal. Don't announce the portal publicly yet. Each leader enrols the authenticator app during the pilot, not on launch day.
- [ ] Public launch December 31: announce to all approved staff.
- [ ] Fallback if a gate isn't passed by December 26: run the pilot on the preview instead, with Vercel preview protection switched off for the pilot window only.

## 6. After launch

- [ ] The yearly access review every January.
- [ ] Monthly orphan sweep: storage objects in the `portal-files` bucket older than a day with no row in `portal.files` (an upload that was signed and never recorded). List them in the SQL editor and check them, then delete them in the Storage dashboard (or with the Storage API). Hosted Supabase blocks `delete from storage.objects` in SQL. The hourly storage-sweep route covers forum uploads and avatars, not this library.

## One-time: Online now release (`feat/portal-online-now`)

Do these once, in this order. Not part of every release.

- [ ] Re-stamp the `at` of the "Choose whether you show as online" entry in `src/lib/portal/changes/entries.ts` to the real push time (America/Toronto offset) at merge.
- [ ] `supabase db push` first: migrations `20261219000100_portal_online_presence.sql` (adds `show_online` and the presence policies) and `20261219000200_portal_show_online_private.sql` (drops the column grant, adds `portal.my_show_online()`). The account page and the shell read through that function, so main must not go out before it.
- [ ] Supabase dashboard, Realtime settings: "Allow public access" OFF. Dwayne approves the change. Do this before main goes out, so no client tracks on the topic while public joins are still allowed.
- [ ] Push main.
- [ ] Live check, signed in as a non-admin on a second browser: DevTools > Network > WS shows no `presence_state` frame on `realtime:portal:online`. An admin sees that person's dot.
- [ ] Live check, same non-admin, in the DevTools console: join `portal:online` without `private: true` (`supabase.channel('portal:online').subscribe(console.debug)` on the page's client). The join is refused, or it subscribes but never receives a presence list.
- [ ] Live check: turn "Show me as online" off in one tab. The admin loses the dot straight away, even with a second portal tab of the same browser still open.
- [ ] Check the Supabase plan's concurrent Realtime connection limit against the number of staff who could have the portal open at once.
- [ ] `show_online` and `my_show_online` were hand-added to `database.types.ts`. If `npm run gen:types` runs at release, keep the known hand-restores (`admin_set_avatar` and `set_own_avatar` `p_path` and `Returns`, `avatar_path_owner` `Returns`, `log_admin_event` `p_target_id`), or discard the regenerated file.

## One-time: 2027 ministry plans release (`feat/portal-ministry-plans`)

Do these once, in this order. Nothing ships before Dwayne approves `supabase db push` and the push to main, and every new screen has a Design Office SHIP.

1. [ ] Before the deploy, Dwayne tells Patrick that ministry leads lose the Plans tab (the old tracker) as soon as main goes out, and get it back only when `PLANS_OPEN_TO_STAFF` flips (step 8). Patrick hears it from Dwayne, not from a lead.
2. [ ] Just before the push, re-check that every `ministry_plans` row on the live database is still Not started. The migration resets any row a lead has moved on the live tracker, without a word. If one has moved, write down its status first and tell Patrick.
3. [ ] `supabase db push` the three plan migrations first: `20261220000100_portal_plan_documents.sql`, `20261220000200_portal_plan_comments.sql` and `20261220000300_portal_plan_entry.sql` (admins enter Word forms). The board, plan pages and Admin switches read through them, so main must not go out before them. Then push main straight after, back to back: between the two, the live tracker's status and file changes are refused (Ruling 2).
4. [ ] Hand-edited types: the plan columns, tables, enums and RPCs were hand-added to `src/lib/portal/database.types.ts` and `database.aliases.ts` (see the header notes in `database.types.ts`). `npm run gen:types` drops hand-edits: if it runs at release, diff the regenerated file against the hand-written one, keep anything it lost, or discard it.
5. [ ] Admin > People > the senior pastor: first confirm the profile is approved, the role is leadership, admin or super admin, and two-factor is set up. Otherwise the switch is hidden or refused. Then turn on `Can approve plans` (needs an admin signed in with the second step).
6. [ ] Admin > Ministries: check `Writes a 2027 plan` is off for Pastor and Presbytery (and the other governance groups: Pastors, Board, Elders, Strategic Planning Committee).
7. [ ] Remove `PORTAL_PLANNING_FORM_URL` from Vercel (Production and Preview), `.env.local` and the central env register.
8. [ ] `PLANS_OPEN_TO_STAFF` in `src/lib/portal/plans/release.ts` stays `false` until Dwayne approves switch-over (Ruling 39, December 14, 2026: Patrick's Word-and-email process stays for now and admins enter the forms). While false, the Plans tab shows only to leadership, approvers and admins, the Home "2027 plan" card is hidden and the "Write your 2027 plan in the portal" entry isn't listed on What's new. Flipping it and setting that entry's `at` (`PLANS_CHANGE` in `src/lib/portal/changes/entries.ts`) to the go-live time happen together, in one commit.

## One-time: portal alerts release (`feat/portal-notifications`)

Phone alerts and the app-icon badge. Do these once, in this order. Nothing ships before Dwayne approves each `supabase db push` and the push to main. The Design Office round on the home opt-in card, the Alerts section on My account, the Add to Home Screen guide and the badge mark gets its SHIP first.

1. [ ] Env names, in `09_Command_Center/.env` and in Vercel (Production and Preview), values never in git: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (`mailto:admin@kclcministries.org`, never localhost), plus the name `PORTAL_PUSH_ENABLED`, which stays unset in Vercel until step 9. `CRON_SECRET` is reused, not new. Generate the VAPID pair once: every subscription is bound to the public key, so it isn't rotated casually.
2. [ ] Dwayne approves, then `supabase db push` the two migrations in order: `20261224000100_portal_push_core.sql` and `20261224000200_portal_push_outbox.sql`. Main must not go out before them.
3. [ ] Confirm the two pg_cron jobs: `select jobname, schedule from cron.job where jobname like 'portal-push-%';` returns `portal-push-birthdays` (`0 * * * *`) and `portal-push-prune` (`30 8 * * *`).
4. [ ] Confirm the table is closed: `select has_table_privilege('authenticated', 'public.push_outbox', 'select');` is `false`.
5. [ ] Run the full catalog query below. Exactly the six named person-facing functions are true for `authenticated`, none for `anon`. Paste the output into `kclc/LEDGER.md`.

   ```sql
   select p.proname, has_function_privilege('anon', p.oid, 'execute'), has_function_privilege('authenticated', p.oid, 'execute')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'portal' and p.proname ~ '(push|badge)';
   ```

6. [ ] Run the end-to-end walk-through against the hosted database from a local `next dev` with the feature on locally and still off in production.
   - [ ] Right after the push (steps 2 to 4): `npm run gen:types`, diff against the hand-edited `src/lib/portal/database.types.ts`, fix any drift, and commit `chore(portal): regenerate types after alerts push`.
   - [ ] Confirm the server actions that call `after()` for the drain nudge have a `maxDuration` long enough for one nudge (Vercel function settings), so a slow push send isn't cut off.
   - [ ] Any new migration written after this release must sort after `20261224000200`: these files are dated ahead of today, so a migration named with today's date would run before them on a fresh database.
7. [ ] Set the VAPID values and subject in Vercel (step 1) with `PORTAL_PUSH_ENABLED` still unset. Merge and deploy. Nothing shows, and the sweep marks any due rows `skipped`.
8. [ ] Confirm the Vercel Cron entry on what was just deployed: `{ "path": "/api/portal/push/drain", "schedule": "* * * * *" }` in `vercel.json` (Pro plan), listed under Settings > Cron Jobs. `curl -s -o /dev/null -w "%{http_code}" <host>/api/portal/push/drain` returns 401 without the secret, where `<host>` is the preview alias for a pre-merge deploy and `https://kclcministries.org` after the merge.
9. [ ] Set `PORTAL_PUSH_ENABLED=true` for Dwayne's test, then run the real-device checks on an iPhone on iOS 18 and one on iOS 26 (Home Screen app), an Android phone, and desktop Chrome:
   - [ ] lock-screen wording;
   - [ ] badge number;
   - [ ] deep link;
   - [ ] "Send me a test";
   - [ ] Sign out removes the device;
   - [ ] handover to a second account: the first stops, the second sees "Turn on alerts" and isn't subscribed until a tap;
   - [ ] idle sign-out keeps alerts;
   - [ ] the Safari-tab guide;
   - [ ] an alert raised after 21:00 arrives after 07:00 with no nudge.
10. [ ] With Dwayne's go-ahead, turn it on in production and record the result in `kclc/LEDGER.md`.
11. [ ] Gate 2 for alerts is updated on the `docs/launch-signoff` branch, not here.

### Rollback (alerts)

In order, each step independent:

1. Set `PORTAL_PUSH_ENABLED` off (unset) in Vercel and redeploy. The UI disappears, and the sweep marks due rows `skipped`. This alone stops every alert.
2. Remove the `/api/portal/push/drain` entry from `vercel.json` and deploy.
3. In the SQL editor: `select cron.unschedule('portal-push-birthdays'); select cron.unschedule('portal-push-prune');`.
4. Drop the six source triggers (`drop trigger ... on public.posts` and the rest) so writes no longer queue rows. A forward migration does this if it's ever permanent; the tables can stay until then.
5. Devices stay subscribed but receive nothing. If the feature is abandoned, a later migration drops the three tables, and the worker file can be replaced by one that calls `self.registration.unregister()`.

## One-time: sensitive folders authenticator alerts (`feat/sensitive-folders`, `20261226000100`)

Each item needs Dwayne's OK before anything hosted changes.

- [x] Dwayne approved the wording of the four alert emails (`src/lib/portal/security-alerts/emails.ts`) on December 16, 2026.
- [x] **Hard gate, before the migration push:** (done December 19, 2026, verified after reload) Supabase dashboard, Authentication > Audit Logs: "Write audit logs to the database" is on. Without it the ledger stays empty, every sensitive unlock is refused until the daily check runs, and alerts come only from that check.
- [x] (Passed December 19, 2026: test account Portal Test, all four emails delivered through Resend, no code/secret/factor id, outbox emptied, no failures; one approved super admin, so the per-second limit is not reached.) After go-live, prove the authenticator alert emails on production with a hidden test on Dwayne's own test account (Dwayne approved Dec 16 instead of a staging Resend test): add and remove an authenticator, confirm the person and super-admin emails arrive through Resend with no code, secret or factor id, and the outbox rows are deleted. Then check Resend's per-second limit with every super admin on the list.
  - [x] (Dwayne, December 19, 2026: look good on iPhone Mail and Gmail, checked in light and dark mode; recorded in evidence.md.) Render check (Design Office canon #29, owner Dwayne, due at go-live): open each of the four alert emails in iPhone Mail and in Gmail, in light and dark mode, and check the navy header and gold line, the line wraps and that names stay whole. Record the result in docs/design-office/sensitive-folders/evidence.md.
- [x] (Done December 19, 2026.) Supabase Auth's built-in "MFA method added" notice was found on with Supabase's generic wording and was switched off; the portal's own KCLC alert covers it. Password changed, email changed and the other built-in notices stay off. Turning any on later needs KCLC wording and Dwayne's OK.
- [ ] TODO, only if a built-in notice is ever turned back on (all are off as of December 19, 2026): the repo has no `supabase/config.toml`, so these toggles aren't in code. The research confirms only the `[auth.email.notification.mfa_factor_enrolled]` and `[auth.email.notification.mfa_factor_unenrolled]` blocks; the password-changed and email-changed keys are unconfirmed for `config.toml`. If a `config.toml` is ever added, set them there only after checking the CLI docs, and never `supabase config push` without Dwayne.
- [ ] Check the project's Auth email rate limit with custom SMTP and raise it from the low default, so a flood of sign-up or reset emails can't crowd out confirmation and reset emails (the built-in security notices are off).
- [x] (December 19, 2026: both job names present after the push; schedules not re-read.) After `supabase db push`: `select jobname, schedule, command from cron.job;` shows `portal-mfa-reconcile` (08:40 UTC) and `portal-prune-security-alerts` (08:45 UTC).
- [ ] Vercel: the new cron `/api/portal/security-alerts/drain` runs every minute and answers 401 without `CRON_SECRET`.
- [ ] Regenerate `src/lib/portal/database.types.ts` with `npm run gen:types` (hand-edited for this migration).
- [ ] Expect a day's wait: the backfill stamps every factor already verified at push time as verified at the push, so nobody opens a sensitive folder until a day after it. The staging e2e member needs the day, or its ledger row re-seeded by hand on staging.
- [ ] Dwayne checks Admin > Audit for "Authenticator alert not delivered" (`mfa.alert_undelivered`) and "Authenticator alert failed" (`mfa.alert_failed`) at least weekly (owner decided December 19, 2026); nothing pushes those rows to anyone.
- [ ] Staging proofs, in order (see the factor-alerts report for detail): the trigger can be created on `auth.audit_log_entries`; a real enrol, verify and unenrol write `factor_in_progress`, `verification_attempted` and `factor_unenrolled` rows with `payload->'traits'->>'factor_id'`, and the ledger and outbox fill; a thrown error inside the trigger doesn't block the MFA call; the drain emails arrive; a new factor is refused for 24 hours and then unlocks; an admin "Reset two-step sign-in" sends removal alerts; a wrong TOTP code writes no `verification_attempted` row and leaves `first_verified_at` null; `postgres` can read `auth.mfa_factors` inside the trigger (or the whole layer fails closed); with `PORTAL_RESEND_API_KEY` unset for a few minutes, the alert stays queued and goes out once the key is back.

## One-time: View as release (`feat/portal-view-as`)

Super Admin "View as" (read-only, 30 minutes). Plan: `docs/superpowers/plans/2026-12-27-portal-view-as.md`, Task 10. Dwayne gave the go-ahead on December 28, 2026.

- [x] **Hard gate:** the pastors approved the line in `docs/portal/ACCESS-POLICY.md` ("Checking what you can see"), December 28, 2026; the "awaiting approval" note is removed.
- [x] Before the push (security review R1): on hosted, `has_table_privilege('postgres','auth.sessions','select')` true; `auth.sessions` has `id`, `user_id`, `aal`, `not_after` (December 28, 2026).
- [x] `npm run gen:view-as` rerun: production had no migration past `20261226000200`; only the header date changed, reverted.
- [x] `supabase db push` the four migrations in order: `20261227000100` sessions, `0200` reads, `0300` read-only, `0400` hardening (December 28, 2026). Main went out after.
- [x] After the push: `refuse_while_viewing` on 33 tables = base tables in `public` and `portal` minus two; no table owned by a role other than `postgres`; `authenticated` can execute `portal.start_view_as`.
- [ ] `npm run gen:types`, diff against the hand-edited types, commit `chore(portal): regenerate types after view-as push`.
- [ ] Production smoke check (Dwayne, signed in with two-step): view as one staff member, one lead and one leadership person; on each, try one write (post an update or upload a file) and see it refused; check the banner name, role, ministries and minutes; Exit; confirm Admin → Audit shows a start and an end for each.
- [ ] Two-step reset mid-view (security re-review R2): view as a staff member, have a second Super Admin reset your two-step, reload, and confirm the view has ended. If it hasn't, note it in the LEDGER (the token check still ends it within the hour). Passed on the local stack December 28, 2026.
- [ ] Portal CSP in a real browser on production: start and exit a view with no Content Security Policy errors in the console (the local smoke bypassed CSP; local Supabase is http).
- [ ] Design Office condition: real notched-iPhone check of the banner's top padding (`../LEDGER.md`, SHIP conditional December 28, 2026).
- No `src/lib/portal/changes/entries.ts` entry: Super Admin only, nothing staff see changes.
- Rollback: `drop trigger refuse_while_viewing` is not a rollback (it removes the write guard). Roll back by deleting every `portal.view_as_sessions` row and revoking `execute` on `portal.start_view_as` from `authenticated`; `viewer_id()` then always equals `auth.uid()`.

## Every release

- [ ] Staff-visible change? Add an entry to `src/lib/portal/changes/entries.ts` in the same commit, `at` set to the push time, no credit line.
- [ ] Release order: `supabase db push` first, confirm the portal_section enum has `changes`, then push main.

## 7. Phase 2

Phase 2 (forum, plan tracker, weekly digest, public events, offboarding) is built on `feat/staff-portal-phase-2`. Nothing in it touches a hosted Supabase project until the push gate below.

### Rebase point

- [ ] Rebase `feat/staff-portal-phase-2` onto `main` once Phase 1 merges. Status on December 14, 2026: **Phase 1 (`feat/staff-portal`) has not merged into `main`**, so no rebase yet. Phase 2 sits on top of `feat/staff-portal`. If Phase 1 merges before Task 14, rebase first and record the date and the new HEAD in the plan's Task 0.

### Gates from Task 0 (each needs Dwayne)

- [ ] **Push gate.** Only after Task 14, only once Phase 1 is live on kclcministries.org, and only with Dwayne's OK in writing: `npx supabase db push` to `kclc-portal`, then confirm all fifteen Phase 2, pictures and super admin migrations applied, in this order (checked against `supabase/migrations/` on December 14, 2026; there is no 20261215000800):
  1. `20261215000100_portal_forum.sql`
  2. `20261215000200_portal_plans.sql`
  3. `20261215000300_portal_digest.sql`
  4. `20261215000400_portal_public_calendar.sql`
  5. `20261215000500_portal_offboarding.sql`
  6. `20261215000600_portal_forum_upload_hardening.sql`
  7. `20261215000700_portal_forum_refused_trailing.sql`
  8. `20261215000900_portal_admin_event_audit.sql`
  9. `20261215001000_portal_avatars.sql`
  10. `20261215001100_portal_ministry_delete_and_audit_targets.sql`
  11. `20261215001200_portal_storage_sweep_listing.sql`
  12. `20261215001300_portal_offboard_refuses_pending.sql`
  13. `20261215001400_portal_leads_upload_church_wide.sql` (ministry leads may upload into church-wide "all" folders; leadership-only folders stay closed to them)
  14. `20261215001450_portal_super_admin_role.sql` and `20261215001500_portal_super_admin.sql`, in that order (the super admin tier). 1450 only adds the `super_admin` role value: Postgres won't use a new enum value in the transaction that added it, so it has to commit before 1500 runs. 1500 makes people management (approvals, roles, suspend, offboard, two-step dates and resets, the audit log, the digest send, and reading pending, declined or suspended profiles and anyone's unshared contact details) super admin only, keeps content work with admin, and promotes the earliest-created approved admin to super admin. After the push, check it picked the right person: `select full_name, church_role from public.profiles where church_role = 'super_admin';` should return Dwayne alone.

  Then `npm run gen:types`, diff against the hand-written types and fix any drift, and commit `chore(portal): regenerate types after Phase 2 push`. The migrations go live before the Phase 2 code deploys.
- [ ] **Digest switch.** A separate OK from Dwayne: set `PORTAL_DIGEST_ENABLED=true` in Production only. On the first Monday after, check the Vercel cron log and the Resend dashboard.

### Environment variables

- [ ] ~~`PORTAL_PLANNING_FORM_URL`~~: retired with the 2027 plan pages; the code no longer reads it. Remove it from Vercel (see the 2027 ministry plans release below).
- [ ] `CRON_SECRET`: 32 or more random bytes, in Vercel (Production and Preview) and the central env register.
- [ ] `PORTAL_DIGEST_ENABLED`: left unset until the digest switch above.
- [ ] `PORTAL_PREVIEW_FIXTURES` stays out of Vercel. It's a development-only flag for the fixture previews.

### Lint

- [ ] Don't add a lint gate to CI until the 17 pre-existing lint errors are fixed or the React Compiler rules are tuned.

### Database housekeeping

- [ ] `portal.prune_logs()` now also clears `portal.forum_log` (rows older than a day). The daily pg_cron job from section 1 covers it; no new schedule needed.
- [ ] The storage sweep runs through Vercel Cron, not pg_cron: `vercel.json` calls `GET /api/portal/storage-sweep` hourly at :17 with `CRON_SECRET` (the Pro plan allows hourly runs). Hosted Supabase blocks SQL deletes on `storage.objects`, so the database only lists orphans (`portal.forum_orphan_paths()`, migration 1200: forum objects with no attachment row, over 3 hours old; `portal.avatar_orphan_paths()`, migration 1000: pictures no profile uses, over 3 hours old) and the route removes them through the Storage API. Nothing to schedule in the database.
- [ ] Profile pictures on a real iPhone (Safari) and a real Android phone: pick a camera photo, crop, save, and see it appear. Safari's `createImageBitmap` options support is the risk; the code falls back to a plain decode plus canvas downscale, and this check proves the fallback works.
- [ ] Confirm the storage sweep route removes a test orphan on staging: upload a file to `portal-avatars` (or a forum file with no attachment row), backdate or wait past 3 hours, call the route with the bearer, and check it reports the file and the file is gone from the bucket.

### Design Office follow-ups (December 14, 2026)

Profile pictures, `/events`, the admin digest page and Follow Kingsway have SHIP from all three Design Office heads on the maker's side (`docs/design-office/portal-pictures.md`). The SHIP stamp in the project LEDGER waits on the real-phone log below.

- [ ] **Real-phone check (canon #29). Blocks the Design Office SHIP stamp.** Dwayne, on a real iPhone (Safari) and a real Android phone (Chrome), before the December 28 pilot. Log the phone, browser, date and result for each line in the pack under "Photo consent" or a new "Real-phone log":
  - The picture crop flow: pick a camera photo, drag and zoom in the crop dialog, save, and see it appear (this is the `createImageBitmap` check above).
  - The People cards below 1280px: circles stay round, "Youth Pastor · You" on your own row.
  - The pinned sidebar on a short window (a laptop at about 600px tall, or a tablet in landscape): the fade and the lit rule at the fold show while there's more below and go at the end. Safari and Firefox were never measured; the worst case is a fade 16px off the edge.
  - `/events` scrolled: the countdown bar's blur, and no seam between it and the nav.
- [ ] **Lighthouse on `/events`.** One mobile rerun, 3 runs, on the Vercel preview or a local `next start`, before December 31 for the AODA record. Round 1's 98 accessibility was the `heading-order` audit, which the footer h2s fix; the rerun confirms it. Save the JSON beside the December 13 baseline.
- [ ] **Public site AODA ticket, before December 31.**
  - Sweep `transition-all` from the 10 public files (17 uses at 5a4adcf: the home `page.tsx`, `HeroSection`, visit, watch, give, connect, `SermonGrid`, `TestimonialCarousel`, `LiveOrCountdown`, `ServiceRequestForm`). Use `transition-colors`, or `transition-[transform,box-shadow]` where there's a hover lift. Code review M5.
  - Replace any remaining browser-default focus rings on the public site. The header logo, Open menu and Scroll to top were fixed in the follow-up wave; the desktop header links and Give Now are next to check, then every page body.
- [ ] **`/events` hero photo.** Dwayne confirmed consent verbally on December 14, 2026. The media team files a written OK from the person in `/community.jpg` with the other photo releases.
- [ ] **Sign-in page hydration warning.** Check whether it predates Phase 2 (run `feat/staff-portal` and this branch side by side), find the cause and fix it.
- [ ] **Flaky tests under load.** The pglite tests (`digest.test.ts`, `plans.test.ts`) and the PlanBoard tests time out now and then in a full `npm test` and pass alone. Find out why before the pilot: worker count, pglite start-up time, or a real wait in the code.
- [ ] **Migration 20261215001300** (offboarding refuses pending applicants), new in the follow-up wave, is number 12 in the push gate's list above.
- Parked, not blocking the pilot:
  - M7: a weekly series on `/events` reads "Sundays, 10:00 AM" with no end date. Add "until January 24" when the last occurrence falls inside the window.
  - M9: the People card and the table row each hold their own role and two-step state, so a choice in one doesn't carry across the xl (1280px) breakpoint before a refresh. Accept it, or lift the state into `PeopleScreen`.

### Verification

- [ ] e2e Phase 2 flows in `portal.spec.ts` against staging. Status: **SKIPPED**. Last run December 14, 2026 (`npm run e2e`): 61 passed (the overflow project), 14 skipped. All 14 portal tests skipped with "Staging portal not configured: set E2E_BASE_URL, E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD." That's 6 Phase 1 and 8 Phase 2 tests. None of them ran, so none of them passed.
  - Two Phase 2 flows are `test.fixme` and won't run even with staging: the public event on `/events` (pending Task 10) and the digest 401 (pending Task 8).
  - A Phase 2 staging run needs Dwayne's separate OK to push the Phase 2 migrations to *staging*. Production stays behind the push gate.
  - Approving an event emails its owner, so any staging run uses a Resend test key or no key at all, never a live one.
- [ ] Vercel preview: `curl -s -o /dev/null -w "%{http_code}" <preview>/api/portal/digest` with no `Authorization` header returns 401. **Pending Task 8** (the digest cron route is parked).
- [ ] Vercel preview: `curl -s -o /dev/null -w "%{http_code}" <preview>/events` returns 200. **Pending Task 10** (the `/events` page is parked).
