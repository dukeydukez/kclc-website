# Sensitive folders: platform proof

**Date:** December 16, 2026
**Task:** 2 of the sensitive folders build (`feat/sensitive-folders`)
**Spec:** `docs/superpowers/specs/2026-12-16-sensitive-folders-design.md`

This records what a real Supabase project did when we tested the two platform facts the design depends on: what a second session sees after a two-step verify (critic I-4), and whether Storage policies see the JWT `session_id` claim (critic I-6).

## Bottom line

| Question | Result |
|---|---|
| Does `mfa.verify` end the person's other `aal1` sessions? | **Yes.** Any successful verify, on any client, ends every other session of that user still at `aal1`. Sessions already at `aal2` survive. |
| Do Storage policies see `session_id`? | **Yes.** A restrictive `storage.objects` select policy keyed on `(auth.jwt() ->> 'session_id')::uuid` allowed and refused `createSignedUrl` exactly as expected. |
| Is `session_id` stable from the verify through the next request and a refresh? | **Yes.** Same value before the verify, right after it, on the next request's cookie client and after `refreshSession()`. |

The `session_id` keyed unlock design stands. No fallback to `profile_id` plus `folder_id` is needed.

## Step 1: Instance

Staging project `kclc-portal-staging` (ref `iuhiwzwxtvqvjcozdozz`, ca-central-1), created December 16, 2026 for this proof, empty, no portal migrations applied. Dwayne chose staging over a local stack ("use a KCLC staging project in Supabase"). Nothing ran against the production project.

Keys used, by name only: the project's **publishable key** (`default`, type publishable) for every user-side client, the same key the portal uses; the **secret key** (`default`, type secret) for the admin client that created and deleted the test user and the scratch bucket. SQL ran through `npx supabase db query --remote=<staging ref>` (Management API), so no database password or local Postgres client was needed.

## Step 2: Versions

| Item | Value |
|---|---|
| Hosted Auth (`/auth/v1/health`, publishable key header) | GoTrue **v2.199.0** |
| Postgres | 17.12 |
| JWT signing | Asymmetric, one ES256 key in the JWKS (new-project default) |
| `@supabase/supabase-js` (repo) | 2.120.0 |
| `@supabase/ssr` (repo) | 0.12.7 |
| Supabase CLI | 3.6.0 |

There is no local stack, so there's no local version to compare. Every result below comes from the hosted Auth and Storage on staging.

TOTP enrolment worked on the new project with no settings change, so MFA config was left at its defaults.

## Step 3: TOTP codes

`oathtool` isn't installed. Codes came from a throwaway Node script in the session scratchpad (RFC 6238: HMAC-SHA1, 30-second step, 6 digits, base32 secret from the enrol response). The script waited for a fresh 30-second window before each verify so no code was reused. The secret stayed in memory and was never written to disk or the repo.

Setup: the admin client created a throwaway user (`email_confirm: true`). A setup client signed in, enrolled a TOTP factor, verified it once to make it a verified factor, then signed out locally. Every later client signed in with the password only, so it started at `aal1` with a verified factor on the account.

## Step 4: Session side effect of verify (critic I-4)

Each client had its own in-memory storage. Besides the `supabase-js` calls, the script probed B's captured tokens with raw HTTP (`GET /auth/v1/user` and the refresh-token grant) so the result doesn't depend on client-side behaviour.

**Case 1: A and B both at `aal1`, A runs `challengeAndVerify`.**

| Probe on B | Result |
|---|---|
| Raw `GET /auth/v1/user` with B's access token | HTTP 403 `session_not_found` ("Session from session_id claim in JWT does not exist") |
| Raw refresh with B's refresh token | HTTP 400 `refresh_token_not_found` |
| `B.auth.getUser()` | `AuthSessionMissingError` |
| `B.auth.refreshSession()` | `AuthSessionMissingError` |

B's session is gone, not merely downgraded. A kept its own `session_id` through the verify and moved to `aal2`.

**Case 2a: A at `aal1`, then B (also signed in) steps up to `aal2`.** Probing A with raw HTTP: `GET /user` 403 `session_not_found`, refresh 400 `refresh_token_not_found`. The same sweep, from the other direction.

**Case 2b: B already at `aal2`, A signs in at `aal1` and runs `challengeAndVerify`.**

| Probe on B | Result |
|---|---|
| Raw `GET /auth/v1/user` | HTTP 200 |
| Raw refresh | HTTP 200 |
| `B.auth.getUser()` | ok |
| `B.auth.refreshSession()` | ok, still `aal2` |

**What this means for the portal.** A successful verify anywhere signs the person out of every device still at `aal1`. A staff member at `aal1` on a phone and a laptop who unlocks a sensitive folder on the laptop would lose the phone session. Members already at `aal2` lose nothing. That's the reason on record for keeping two-step required for sensitive-ministry members (Dwayne confirmed, rule 3): their sessions are `aal2` from sign-in, so a re-check on one device never signs out another.

One related edge: the first-time enrolment verify for a member also ends their other `aal1` sessions. That happens once per person and only while they're setting up two-step.

## Step 5: Storage sees the claims (critic I-6)

### 5a: Storage policy keyed on `session_id`

Temporary fixtures on staging:

- table `public.tmp_allow (profile_id uuid, session_id uuid)`, RLS on, `authenticated` can select its own rows;
- private bucket `tmp-proof` (created with the admin client);
- permissive insert and select policies on `storage.objects` for `bucket_id = 'tmp-proof'`;
- a **restrictive** select policy: `bucket_id <> 'tmp-proof' or exists (select 1 from public.tmp_allow where profile_id = auth.uid() and session_id = (auth.jwt() ->> 'session_id')::uuid)`.

The test user signed in, verified (`aal2`) and uploaded one object with a matching row present.

| `tmp_allow` state | `createSignedUrl` as the test user |
|---|---|
| Row with the user's id and current `session_id` | **Succeeded**; fetching the signed URL returned HTTP 200 |
| Row deleted | **Failed**: `NoSuchKey` / 400 "Object not found" |
| Row with the user's id and a different `session_id` | **Failed**: `NoSuchKey` / 400 "Object not found" |
| Matching row restored (control) | **Succeeded** |

The control rules out a cached result: the same call flipped back to success as soon as the matching row returned.

Note for the build: Storage reports a policy refusal as "Object not found" (`NoSuchKey`, status 400), not as a 403. The UI should treat that error on a sensitive file as "re-check needed" (or a plain not-found), not as a server fault.

### 5b: `session_id` through the cookie flow (Task 6 step 8)

Using `createServerClient` from `@supabase/ssr` with an in-memory cookie jar and the publishable key:

| Point | `aal` | `session_id` |
|---|---|---|
| Server client, password sign-in, before verify | `aal1` | X |
| Same client right after `challengeAndVerify`, `getClaims()` | `aal2` | X |
| Second server client given the resulting cookies (`sb-<ref>-auth-token`), `getClaims()` | `aal2` | X |
| Second client after `refreshSession()`, `getClaims()` | `aal2` | X |

All three values the brief asked for are equal, and they also equal the pre-verify value. Verify upgrades the session in place; it doesn't create a new session. So the `session_id` the unlock action reads from `getClaims()` right after the verify is the same one every later request (and every refresh) carries into Storage and Postgres policies.

## Step 6: Outcome

Step 5 behaved as the design expects. Unlocks stay keyed on `profile_id`, `folder_id` and `session_id`; the `profile_id` plus `folder_id` fallback isn't needed. Two-step stays required for sensitive-ministry members, for the reason Step 4 shows.

## Step 7: Clean-up

- Test users deleted through the admin API (two runs; the first stopped early on a masked key and its user was deleted in its own clean-up). `auth.users` count on staging: 0. `auth.mfa_factors`: 0.
- Temporary policies `tmp_proof_insert`, `tmp_proof_select`, `tmp_proof_gate` dropped; table `public.tmp_allow` dropped; bucket `tmp-proof` emptied and deleted. Checked afterwards: 0 matching policies, 0 tables, 0 buckets.
- The staging project itself stays in place.
- The scratch script, key file and output live only in the session scratchpad; nothing from them is in the repo.
