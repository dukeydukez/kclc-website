# Turnstile on the announcement upload route

Researched 6 Dec 2026. Builds on the Corex site's Turnstile work (commit 493f290, `16_Corex_Creative_Site/docs/research/2026-11-28-form-spam-turnstile.md`), which is live and tested.

## The problem

`/api/announcements/upload` hands out signed Vercel Blob upload tokens. Today it is protected only by the pathname prefix, file-type and size limits, and 30 tokens per hour per IP. A script can still fill the Blob store (cost) from rotating IPs.

## Confirmed API facts

**Turnstile** (developers.cloudflare.com/turnstile, used in production on corexcreative.com)
- Client: `@marsidev/react-turnstile` `<Turnstile siteKey options={{ action, appearance: "interaction-only" }} onSuccess onExpire onError />`.
- Server: POST `https://challenges.cloudflare.com/turnstile/v0/siteverify` `{ secret, response, remoteip? }` → `{ success, action, hostname, "error-codes" }`.
- Tokens are **single use and expire after 300 s** (`timeout-or-duplicate`).
- `internal-error` or network failure = Cloudflare down: let real users through, log it.
- Test keys: site `1x00000000000000000000AA`; secrets pass `1x0000000000000000000000000000000AA`, fail `2x0000000000000000000000000000000AA`.
- Widget hostnames are set per widget in the Cloudflare dashboard.

**@vercel/blob 2.9.0** (read from `node_modules/@vercel/blob/dist/client.d.ts`)
- `upload(pathname, file, { ..., clientPayload?: string })`.
- `handleUpload({ onBeforeGenerateToken: (pathname, clientPayload: string | null, multipart) => ... })`: throwing there refuses the token.

## The catch

One form can upload up to 7 files (3 design, 3 reference, 1 audio), often picked together, and each upload asks the route for its own token. A single-use Turnstile token can't cover that, and re-running the challenge per file would stall uploads.

## Approach

1. The widget runs invisibly the first time a file is picked (`action: "announcement"`), under that field, so any visible checkbox appears where the member is working.
2. On success the browser POSTs the token to a new route, `/api/announcements/verify`. The server runs siteverify and returns an **upload pass**: `<expiry>.<HMAC-SHA256(expiry:ip)>`, valid 30 minutes, bound to the member's IP and signed with `UPLOAD_PASS_SECRET` (falls back to `TURNSTILE_SECRET_KEY`).
3. Every `upload()` sends the pass as `clientPayload`. `onBeforeGenerateToken` checks the signature (timing-safe) and expiry, or refuses.
4. Uploads picked before the pass arrives wait for it; an expired pass re-runs the widget.
5. Fallbacks, matching the Corex site:
   - no secret set (local, preview without keys): the pass is not required;
   - Cloudflare unreachable: a pass is issued anyway and the event is logged, so a member is never blocked by Cloudflare being down;
   - Turnstile says bot: no pass, uploads show "Complete the security check and try again."
6. The IP rate limit stays.
7. Every check ends: a pass, an error, a 30 s timeout (paused while Cloudflare shows its checkbox), a script-load failure, or the field unmounting mid-check. Each ends with Retry, never a stuck "Checking…". (Added after code review, 6 Dec.)

## Keys needed (Dwayne)

Cloudflare dashboard → Turnstile → Add widget: name "KCLC announcements", hostnames `kclcministries.org`, `www.kclcministries.org`, mode Managed. Then in Vercel (Production): `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`. Preview gets Cloudflare's always-pass test keys, since `*.vercel.app` preview hosts aren't on the widget.
