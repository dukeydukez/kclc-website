# KCLC Staff Portal: launch checklist

Phase 1 merges to the live site around December 26, 2026, for an unannounced pilot on kclcministries.org (decided by Dwayne, December 14). The public launch is December 31. Work top to bottom. Tick a line only when it's done and checked, not when it's started.

## 1. Task 0 accounts (with Dwayne)

- [ ] KCLC Supabase project on the Pro plan before December 28.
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
- [ ] Turn on the "MFA factor enrolled" security notification email, so a person hears about a second factor they didn't add.
- [ ] Bootstrap the first admin by hand in the SQL editor: approved, `church_role = 'admin'`, `mfa_required_from = current_date`. Sign in as them and enrol the authenticator app straight away, before inviting anyone else.
- [ ] Resend domain and keys.
- [ ] Google Workspace SPF, DKIM and DMARC plus the Resend records in the TMDHosting cPanel DNS Zone Editor (the domain currently has no TXT records).
- [ ] Vercel environment variables.

## 2. Inputs from KCLC

- [ ] The 12 monthly theme scriptures (KJV, labelled "(KJV)").
- [ ] The ministries list with leads.
- [ ] Leadership names and emails.
- [ ] Other admins.
- [ ] The planning form URL.

## 3. Verification

- [ ] e2e `portal.spec.ts` against staging. Status: **SKIPPED** until a staging project exists. Last run December 13, 2026: all 6 tests skipped with "Staging portal not configured: set E2E_BASE_URL, E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD." Staging also needs "Confirm email" off and Turnstile test keys (see the top of `e2e/portal.spec.ts`).
- [ ] Vercel preview: `curl` returns 200 for `/portal/sign-in`, and `/portal` returns a 307 to sign-in.
- [ ] `curl -I` on a portal page shows `Cache-Control: private, no-store`.
- [ ] Lighthouse mobile on sign-in. Local baseline below; rerun on the Vercel preview.
- [ ] Apple Calendar and Google Calendar subscribe to the .ics feed.
- [ ] A real-phone check of every screen (Design Office).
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
- [ ] Monthly orphan sweep: storage objects in the `portal-files` bucket older than a day with no row in `portal.files` (an upload that was signed and never recorded). List them in the SQL editor, check, then delete.
