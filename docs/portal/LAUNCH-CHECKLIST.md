# KCLC Staff Portal: launch checklist

Phase 1 goes live on December 31, 2026. Work top to bottom. Tick a line only when it's done and checked, not when it's started.

## 1. Task 0 accounts (with Dwayne)

- [ ] KCLC Supabase project on the Pro plan before December 28.
- [ ] Push migrations 20261214000100 to 20261214000700 in order.
- [ ] Expose the `portal` schema in the Data API.
- [ ] Enable the session inactivity timeout.
- [ ] Email templates use the token_hash confirm link (signup type=signup).
- [ ] Redirect allow-list: `/portal/auth/confirm**`.
- [ ] Regenerate `database.types.ts`.
- [ ] Confirm `storage.objects.owner_id` is stamped on signed uploads.
- [ ] Schedule `portal.prune_logs()` daily with pg_cron.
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
- Accessibility on the calendar preview flags `heading-order`: the day panel uses an `h3` with no `h2` above it. Fix before launch or accept with a note.
- The local build had no Supabase variables, so `/portal` redirected to `/portal/sign-in?error=1`. On the preview, with variables set, it should redirect to plain sign-in.

## 4. Gates

- [ ] Security review.
- [ ] Whole-branch code review.
- [ ] Design Office launch SHIP stamped in `../LEDGER.md`.

## 5. Rollout

- [ ] 3 to 5 test leaders, December 28 to 30.
- [ ] Merge to main on December 31 with Dwayne's go-ahead.

## 6. After launch

- [ ] The yearly access review every January.
