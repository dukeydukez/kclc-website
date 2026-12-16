# Supabase MFA factor alerts and a reliable "verified at": research notes

Date: December 16, 2026. Sources: Context7 (`/supabase/supabase`), supabase.com docs and changelog, and the `supabase/auth` source on GitHub (`master`, read December 16, 2026; latest stable release v2.198.0, November 16, 2026). Nothing was run against the hosted project. Items marked **UNCONFIRMED** need a staging check.

## The gap, restated with what the Auth source shows
`portal.sensitive_factor_ready` (migration `20261225000100`, section 9) checks `auth.mfa_factors.created_at <= now() - 24 hours`. That clock starts at enrolment, not verification, and the source shows why that matters:

- An unverified factor that has a challenge is never cleaned up. `DeleteExpiredFactors` deletes only unverified factors with **no** challenge rows, and it only runs when someone enrols a new factor. ([factor.go](https://github.com/supabase/auth/blob/master/internal/models/factor.go), `DeleteExpiredFactors`; [mfa.go](https://github.com/supabase/auth/blob/master/internal/api/mfa.go), `validateFactors`)
- So someone with a stolen aal2 session can enrol a factor, create one challenge, wait 24 hours, then verify it. At that moment `created_at` is already over 24 hours old, so the current check passes straight away.
- The portal calls `mfa.enroll`, `mfa.verify` and `mfa.unenroll` from the browser (`src/components/portal/TotpSetup.tsx`, `TotpCodeForm.tsx`). Those calls go straight to Supabase Auth. An app-side audit row would never see an attacker who uses the stolen token against the Auth API directly. The alert has to come from Auth itself or from the database.

## 1. Built-in security notification emails

**Confirmed**
- Supabase Auth has seven security notification emails: password changed, email changed, phone changed, identity linked, identity unlinked, MFA factor enrolled (shown as "verification method added") and MFA factor unenrolled ("verification method removed"). They shipped on December 3, 2025. ([blog](https://supabase.com/blog/introducing-seven-new-email-templates-for-auth), [email templates guide](https://supabase.com/docs/guides/auth/auth-email-templates))
- Each one is off by default and is turned on one at a time. The self-hosted defaults are `GOTRUE_MAILER_NOTIFICATIONS_MFA_FACTOR_ENROLLED_ENABLED=false` and the same for the others. ([docker/CONFIG.md](https://github.com/supabase/supabase/blob/master/docker/CONFIG.md), [email templates guide](https://supabase.com/docs/guides/auth/auth-email-templates))
- Three ways to turn them on ([blog](https://supabase.com/blog/introducing-seven-new-email-templates-for-auth)):
  - In the dashboard, under the Emails section, there's a sidebar section for notifications with a toggle for each one.
  - Through the Management API with `PATCH /v1/projects/{ref}/config/auth`, using these keys: `mailer_notifications_mfa_factor_enrolled_enabled`, `mailer_notifications_mfa_factor_unenrolled_enabled`, `mailer_notifications_password_changed_enabled` and `mailer_notifications_email_changed_enabled`, plus the matching `mailer_subjects_*_notification` and `mailer_templates_*_notification_content`.
  - In `config.toml`, with `[auth.email.notification.mfa_factor_enrolled]` and `[auth.email.notification.mfa_factor_unenrolled]` blocks (`enabled`, `subject`, `content_path`).
- Template variables: `{{ .FactorType }}` in the enrolled and unenrolled templates, and `{{ .Email }}`. ([email templates guide](https://supabase.com/docs/guides/auth/auth-email-templates))
- **When they fire, from the source:**
  - The enrolled email goes out only on the **first** successful verify of a factor, when it moves from unverified to verified. Enrolling alone sends nothing. ([mfa.go](https://github.com/supabase/auth/blob/master/internal/api/mfa.go), `verifyTOTPFactor`: `if verified && config.Mailer.Notifications.MFAFactorEnrolledEnabled`)
  - The unenrolled email goes out after the factor is deleted. ([mfa.go](https://github.com/supabase/auth/blob/master/internal/api/mfa.go), `UnenrollFactor`)
  - Both are sent after the transaction commits, and a send error is only logged: `"Log the error but don't fail the verification"`. They're best effort.
- **The delivery path is the normal Auth mailer.** `sendEmail` hands the message to the Send Email hook when that's on, and otherwise to the configured SMTP. KCLC already uses custom SMTP (Resend on kclcministries.org), so these emails would go out the same way. ([mail.go](https://github.com/supabase/auth/blob/master/internal/api/mail.go), `sendEmail`; [send email hook](https://supabase.com/docs/guides/auth/auth-hooks/send-email-hook): "Auth Hook handles email sending (SMTP not used)")
- **They count against the project's email rate limit.** `sendEmail` checks `limiterOpts.Email` before it sends, and a notification that hits the limit is silently dropped. The limit is 2 an hour on the built-in provider and is configurable with custom SMTP. ([mail.go](https://github.com/supabase/auth/blob/master/internal/api/mail.go); [rate limits](https://supabase.com/docs/guides/auth/rate-limits))
- **Plans:**
  - Free projects created on or after June 3, 2026 can't edit email templates while they use the built-in email service.
  - Custom SMTP, the Send Email hook or a paid plan lifts that limit. ([email templates guide](https://supabase.com/docs/guides/auth/auth-email-templates))
  - The docs say nothing that limits *sending* notifications to a plan. KCLC is moving to Pro and already has custom SMTP, so neither limit applies.

**UNCONFIRMED**
- Exactly where the toggles sit in the hosted dashboard, and whether this project's hosted Auth version already sends them. Check by turning them on in staging and enrolling a test factor.
- The emails go **only to the account owner**. There's no setting to copy super admins.

## 2. A trigger on `auth.mfa_factors`

**Confirmed**
- Since April 21, 2025, hosted projects can't create tables or functions in `auth`. Triggers and RLS policies are allowed **only** on `auth.audit_log_entries`, `auth.identities`, `auth.refresh_tokens`, `auth.sessions` and `auth.users`. `auth.mfa_factors` is **not on the list**. ([changelog](https://supabase.com/changelog/34270-restricting-access-on-auth-storage-and-realtime-schemas-on-april-21-2025))
- Columns, from the Go model ([factor.go](https://github.com/supabase/auth/blob/master/internal/models/factor.go)): `id`, `user_id`, `created_at`, `updated_at`, `status` (`unverified` / `verified`), `friendly_name`, `secret`, `factor_type`, `phone`, `last_challenged_at`, `web_authn_credential`, `web_authn_aaguid`, `last_webauthn_challenge_data`.
- **`updated_at` changes on every challenge, not just at verification.**
  - `WriteChallengeToDatabase` calls `tx.UpdateOnly(f, "last_challenged_at")`.
  - The Auth `UpdateOnly` wrapper never leaves out `updated_at` (`// gobuffalo updates the updated_at column automatically`). ([storage/dial.go](https://github.com/supabase/auth/blob/master/internal/storage/dial.go), `getExcludedColumns`; [storage/sql.go](https://github.com/supabase/auth/blob/master/internal/storage/sql.go))
  - pop's `Update` always runs `m.setUpdatedAt(now)`. ([gobuffalo/pop executors.go](https://github.com/gobuffalo/pop/blob/main/executors.go))
  - `updated_at` also moves on a status change (`UpdateStatus`), a friendly-name change and a secret re-encryption.
  - Bottom line: `updated_at` is roughly "last challenged", so it **can't be used as verified-at**. No column records when a factor was verified.

**UNCONFIRMED**
- Staging result, Dec 16, 2026: `create trigger ... on auth.mfa_factors` was **allowed** as `postgres` on staging (tried in a transaction and rolled back), so the changelog's restriction isn't enforced on this table today. It is still not on Supabase's supported list and could break on an Auth upgrade, so we don't build on it.

## 3. Auth Hooks

| Hook | Plans ([hooks overview](https://supabase.com/docs/guides/auth/auth-hooks)) | What it gets | Can it block? | Useful here? |
|---|---|---|---|---|
| MFA Verification Attempt | **Teams and Enterprise only** | `factor_id`, `factor_type`, `user_id`, `valid` ([doc](https://supabase.com/docs/guides/auth/auth-hooks/mfa-verification-hook)) | Yes. `decision: reject` signs the user out of all sessions ([mfa.go](https://github.com/supabase/auth/blob/master/internal/api/mfa.go) calls `models.Logout`) | No. KCLC is on Pro, and the hook only fires on verify, never on enrol or unenrol |
| Custom Access Token | Free, Pro | `user_id`, `claims` (including `aal`, `amr`, `session_id`), `authentication_method` (`totp`, `token_refresh`...) ([doc](https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook)) | Yes, an error stops the token from being issued | No. It fires on every token refresh and doesn't say which factor changed |
| Send Email | Free, Pro | `user`, `email_data`. `email_action_type` includes `mfa_factor_enrolled_notification` and `mfa_factor_unenrolled_notification`, and `factor_type` is set ([doc](https://supabase.com/docs/guides/auth/auth-hooks/send-email-hook)) | Not documented. The email send happens after the MFA change is committed, so it can't block that change | Possible, but it **replaces SMTP for every Auth email** (sign-up, reset and the rest), so every Auth email would depend on our endpoint and its 5-second budget |

General hook rules ([hooks overview](https://supabase.com/docs/guides/auth/auth-hooks)): Postgres hooks get 2 seconds and HTTP hooks get 5 seconds including retries. Postgres hook errors aren't retried. Supabase grants `supabase_auth_admin` execute rights on the hook function.

## 4. Options compared

| Option | Reliable verified-at? | Alerts the owner | Alerts super admins | Survives Auth upgrades | Cost |
|---|---|---|---|---|---|
| A. Built-in notifications (enrolled, unenrolled, password changed, email changed) | No | Yes, best effort | No | Yes, supported feature | About 30 minutes of config |
| B. Trigger on `auth.mfa_factors` | Yes | Via outbox | Via outbox | Works on staging today, but the table isn't on the supported list | Not chosen: unsupported |
| C. **Trigger on `auth.audit_log_entries`** (allowed table) feeding a portal ledger and an outbox | Yes, from the first `verification_attempted` | Yes | Yes | Mostly. The table is supported, but the payload shape is internal | About 1.5 days with tests |
| D. Auth hooks | No | Via Send Email only | Only if we rebuild all Auth email | Yes | High, and it puts all Auth email at risk |
| E. Polling job that compares factor lists to a snapshot | First-seen time, up to one interval late | Yes | Yes | Yes, it only reads `auth.mfa_factors` | About half a day. Detection lags by the job interval |
| F. Super admin pins one factor per person | Not needed: an unpinned factor never unlocks | n/a | n/a | Yes | About 1 day, plus an admin step every time someone changes phones |

**How option C works (from the source)**
- Auth writes an audit row in the **same transaction** as each change:
  - enrol: `factor_in_progress`, with `traits.factor_id`
  - each successful verify: `verification_attempted`, with `traits.factor_id`, `traits.challenge_id` and `traits.factor_type`. Failed codes return before this row is written.
  - unenrol: `factor_unenrolled`, with `traits.factor_id`, `traits.factor_status` and `traits.session_id`
  - admin delete: `factor_deleted`
  ([audit_log_entry.go](https://github.com/supabase/auth/blob/master/internal/models/audit_log_entry.go); [mfa.go](https://github.com/supabase/auth/blob/master/internal/api/mfa.go); action list in the [audit logs guide](https://supabase.com/docs/guides/auth/audit-logs))
- The rows exist only while **"Write audit logs to the database"** is on, under Authentication > Audit Logs. When `DisablePostgres` is set, Auth skips the insert. ([audit logs guide](https://supabase.com/docs/guides/auth/audit-logs); [audit_log_entry.go](https://github.com/supabase/auth/blob/master/internal/models/audit_log_entry.go))
- On the first verify, the audit row is inserted **before** `UpdateStatus`. An `after insert` trigger therefore sees the factor still `unverified`, which makes first verifications easy to spot.
- The project already runs `security definer` triggers on `auth.users` (`20261214000100_portal_identity.sql`, `on_auth_user_created` and `on_auth_user_updated`). The same pattern works here.

**Polling (E)** is still worth having as a cheap backstop for C. It catches the case where someone turns off the database audit log in the dashboard, or a future Auth release changes the payload.

**Pinning (F)** is the only option that *closes* the hole instead of reporting it. A stolen session can't re-pin without a super admin. The cost falls on people: every new phone needs an admin.

## 5. Pitfalls
- **Unenrolling a verified factor needs aal2,** and so does enrolling once a verified factor exists. A stolen aal2 session therefore has everything it needs. ([mfa.go](https://github.com/supabase/auth/blob/master/internal/api/mfa.go): `"AAL2 required to unenroll verified factor"`, `"AAL2 required to enroll a new factor"`; [MFA guide](https://supabase.com/docs/guides/auth/auth-mfa))
- **The JWT carries no factor list.** It has `aal` and `amr` (methods with timestamps). ([custom access token hook](https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook), [MFA guide](https://supabase.com/docs/guides/auth/auth-mfa))
  - Unenrolling downgrades the stored sessions to aal1 (`DowngradeSessionsToAAL1`), but access tokens already issued keep `aal: aal2` until they expire.
  - Never trust `aal` alone for this check. `grant_sensitive_unlock` already reads `auth.mfa_factors` live, which is correct.
  - UNCONFIRMED: this project's JWT expiry setting.
- **Verifying a new factor kicks out sessions below aal2** (`InvalidateSessionsWithAALLessThan`) and deletes other unverified factors of the same type. The owner's aal2 sessions stay alive, so the owner may notice nothing. ([mfa.go](https://github.com/supabase/auth/blob/master/internal/api/mfa.go))
- **Limits:** up to 10 enrolled and 10 verified factors per user by default (`MaxEnrolledFactors`, `MaxVerifiedFactors`). ([configuration.go](https://github.com/supabase/auth/blob/master/internal/conf/configuration.go))
- **Rate limits:** MFA challenge and verify are capped at 15 a minute per IP (bursts up to 30), and that can't be changed. Emails are limited per project. ([rate limits](https://supabase.com/docs/guides/auth/rate-limits))
  - An attacker could burn through the project email limit first (password-reset requests, for example) so the built-in notification gets dropped.
  - This is a strong reason not to rely on option A alone.
- **Recovery codes are a new factor type in Auth `master`.** They're off by default (`MFA_RECOVERY_CODES_ENROLL_ENABLED=false`). If they're ever turned on, a recovery-code factor may show up as a second verified row and make the "exactly one verified factor" rule fail closed for everyone who has codes. ([configuration.go](https://github.com/supabase/auth/blob/master/internal/conf/configuration.go), [mfa.go](https://github.com/supabase/auth/blob/master/internal/api/mfa.go)) UNCONFIRMED whether hosted exposes this yet. Leave it off.
- **An error in an `auth.audit_log_entries` trigger aborts the Auth action,** because it runs in the same transaction. A bug there would break sign-in and MFA for everyone. The trigger body must catch `others` and raise a warning only, like the push-outbox triggers do. ([changelog note on same-transaction triggers](https://supabase.com/changelog/34270-restricting-access-on-auth-storage-and-realtime-schemas-on-april-21-2025))
- **The trigger runs as `supabase_auth_admin`,** so the function must be `security definer`, owned by `postgres`, with `set search_path = ''`, the same as `portal.handle_new_user`. ([troubleshooting](https://supabase.com/docs/guides/troubleshooting/dashboard-errors-when-managing-users-N1ls4A))
- **PGlite tests have no real Auth.** Tests need a stub `auth.audit_log_entries (id uuid, payload json, created_at timestamptz, ip_address varchar)` and a stub `auth.mfa_factors`. The `payload` column is `json` in Auth, not `jsonb`. UNCONFIRMED: check the column type on staging with `\d auth.audit_log_entries`.

## Recommended approach
Layer A + C + E. Keep F in reserve.

1. **Turn on the built-in notifications today (A).** Enable mfa_factor_enrolled, mfa_factor_unenrolled, password_changed and email_changed through the dashboard or the Management API. Write the four templates in KCLC wording. They go through the existing Resend SMTP.
   - Cost: about 30 minutes, $0.
   - What it gives: the person hears about it from Supabase itself, even if our code has a bug.
2. **Add a verified-at ledger and alert outbox, fed by a trigger on `auth.audit_log_entries` (C).**
   - New table `portal.mfa_factor_ledger`: `factor_id` (pk), `user_id`, `first_verified_at`, `removed_at`.
   - New table `portal.security_alert_outbox`: one row per event, no free text.
   - An `after insert` trigger reads the audit row:
     - On `verification_attempted`: `insert into ledger ... on conflict do nothing returning` gives the true first-verified time. Queue an alert only when a row was actually inserted.
     - On `factor_unenrolled` or `factor_deleted`: stamp `removed_at` and queue an alert.
     - On `factor_in_progress`: optional. Log it only, no email.
   - Change `portal.sensitive_factor_ready` so that `first_verified_at <= now() - 24 hours` replaces `created_at`. No ledger row means not ready, so it fails closed.
   - Cheap extra: also refuse when the person had a `removed_at` in the last 24 hours.
   - The existing Vercel per-minute cron (`/api/portal/push/drain`) or a sibling route drains the outbox through `sendPortalEmail`. Use the outbox row id as the Resend `idempotencyKey`. Email the person and every approved super admin, the same recipient lookup as `notify-admins.ts`.
   - Backfill: before launch, seed the ledger from the current verified factors using `created_at`. Sensitive folders aren't live yet, so this is safe. Use `now()` instead if you want everyone to wait 24 hours.
   - Cost: about 1.5 days including PGlite tests, $0 running cost.
3. **Add a daily reconciliation job with pg_cron (E).** It finds any verified factor in `auth.mfa_factors` with no ledger row, inserts it with `first_verified_at = now()` and alerts the super admins that a factor appeared without an audit event. That backstop catches a disabled database audit log or a changed payload.
   - Cost: about 2 hours.
4. **Optional, if the sensitive-folder group stays small: pinning (F).** Add `profiles.sensitive_factor_id`, set only by a super admin at aal2, and require `p_factor = pinned`. This turns "we'll know within a minute" into "it can't happen".
   - Cost: about 1 day, plus an admin step every time someone changes phones.

Total for 1 to 3: about 2 days of build and half a day of staging checks. No new vendor, no plan change beyond the Pro move that's already planned.

## Staging checks before building
1. `create trigger ... on auth.mfa_factors`: expect a permission error, which confirms option B is out.
2. Authentication > Audit Logs: "Write audit logs to the database" is on. A test enrol, verify and unenrol writes `factor_in_progress`, `verification_attempted` and `factor_unenrolled` rows with `payload->'traits'->>'factor_id'`.
3. A test trigger on `auth.audit_log_entries` fires for those rows, and a deliberately thrown error inside the `exception` block doesn't block the MFA call.
4. With the built-in notifications on, enrolling and removing a test factor sends both emails through Resend. Record the dashboard path.
5. The project's email rate-limit value with custom SMTP. Raise it if it's at the low default.
