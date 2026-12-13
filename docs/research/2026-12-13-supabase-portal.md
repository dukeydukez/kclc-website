# Supabase for the staff portal: research notes

Date: December 13, 2026. Sources: Context7 (`/supabase/ssr` v0.12.7 docs, `/websites/supabase`), npm registry.

## Versions (npm, December 13, 2026)
- `@supabase/ssr` 0.12.7
- `@supabase/supabase-js` 2.120.0
- `supabase` CLI 3.6.0 (dev dependency, for `db push` and `gen types --project-id`; no Docker needed for those)
- `@electric-sql/pglite` 0.6.3 (in-process Postgres for permission-rule tests; Docker is not installed on this Mac)
- `@playwright/test` 1.66.0

## Next.js 16 wiring (from Supabase docs)
- **Proxy:** the file is `src/proxy.ts` and exports `async function proxy(request: NextRequest)`. In Next.js 15 and earlier it was `middleware.ts`.
  - It builds `createServerClient(url, publishableKey, { cookies: { getAll, setAll } })`.
  - `setAll(cookiesToSet, headers)` must write each cookie to `request.cookies` and to a fresh `NextResponse.next({ request })`. It must also copy `headers` (Cache-Control, Expires, Pragma) onto the response, so a CDN never caches a session.
  - Call `supabase.auth.getClaims()` (or `getUser()`) **immediately** after creating the client, with no code in between.
  - Return that response object, or copy its cookies onto any redirect response.
- **Server client:** `createServerClient` with `cookies()` from `next/headers`. `setAll` is wrapped in try/catch, because Server Components can't set cookies and the proxy refreshes them instead.
- **Cookie methods:** only `getAll` and `setAll`. `get`, `set` and `remove` are deprecated.
- **Environment variables:** `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. A server-only secret key is used for admin tasks.

## Two-factor sign-in (TOTP)
- **API:** `supabase.auth.mfa.enroll({ factorType: 'totp' })`, then `mfa.challenge({ factorId })`, then `mfa.verify({ factorId, challengeId, code })`.
- `mfa.getAuthenticatorAssuranceLevel()` returns `{ currentLevel, nextLevel }`. When `nextLevel === 'aal2'` and `currentLevel === 'aal1'`, the person has a factor but hasn't verified it this session.
- **Database enforcement:** a `restrictive` RLS policy can check `(select auth.jwt()->>'aal') = 'aal2'`. Supabase documents the pattern "require aal2 only if the user has a verified factor in `auth.mfa_factors`".

## Gotchas
- Server pages can't set cookies, so session refresh relies on the proxy. The proxy matcher must cover `/portal/:path*` and the portal API routes.
- On the free tier, a project pauses after a week without activity. The plan is to move to Pro before launch.
- Supabase's built-in email sender is rate-limited and unbranded. Custom SMTP (Resend, on a kclcministries.org domain) is configured in the dashboard.

## To confirm against current docs during the build
These weren't checked in this pass. Look each up with Context7 before writing the code that uses it:
- Suspending a user with `auth.admin.updateUserById(id, { ban_duration })`, and lifting it with `'none'`.
- `storage.from(bucket).createSignedUploadUrl(path)` and `uploadToSignedUrl`.
- `createSignedUrl(path, expiresIn, { download: true })`.
- Bucket `file_size_limit` and `allowed_mime_types` set in SQL on `storage.buckets`.
