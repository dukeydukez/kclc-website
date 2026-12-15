# The Word This Week Automation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every Monday a Mac job drafts "The Word This Week" from Sunday's service; the portal emails Dwayne a Review and post link; he edits and posts it to the forum (or skips).

**Architecture:** The Mac job (Node, launchd, outside the repo in `kclc/word-this-week/`) finds the video, transcribes it with the existing `yt_research.py`, writes the post with the Claude API, checks it in code, and sends it to a bearer-secret "draft door" route. The portal stores drafts in `public.word_drafts` (admin-only RLS), emails the reviewer through the existing Resend helpers, and publishes only through an admin-at-aal2 RPC that inserts the thread and marks the draft in one transaction.

**Tech Stack:** Next.js 16, React 19, Supabase (RLS, PL/pgSQL), Zod 4, Resend, Vitest + PGlite; Mac job: Node 20 ESM, `@anthropic-ai/sdk`, `node:test`, launchd.

**Spec:** `docs/superpowers/specs/2026-12-15-word-this-week-design.md`

## Global Constraints
- Nothing publishes without a signed-in admin at aal2 pressing Post. The draft door can create or replace drafts only.
- Draft door secret: env `WORD_DRAFT_SECRET`, at least 32 characters, separate from `CRON_SECRET`, compared in constant time (same hashing pattern as `src/lib/portal/cron-auth.ts`).
- Reviewer: env `WORD_DRAFT_REVIEWER_EMAIL` (production value `dholness@kclcministries.org`); no default; unset means no email is sent and the door still stores the draft.
- Thread title: `The Word This Week: <Message title> (<Month D, YYYY>)`, at most 120 characters (`TITLE_MAX`); category `general`; body at most 9,000 characters (forum cap is 10,000).
- Scripture KJV, labelled "(KJV)"; quotes are the preacher's transcript words; Canadian English; no em dashes; banned words per `kclc/word-this-week/sermon-brief.md`.
- Forum markdown subset only: paragraphs, bold, italic, `-` and `1.` lists, https/mailto links.
- UI copy: curly apostrophes, KCLC tokens only, existing `ui.tsx` components.
- Times are Toronto: job hourly Monday 10:00 to Tuesday 23:00; reminder Tuesday 09:00.
- Model ID for the Mac job: `claude-opus-5-5` (no `temperature`). Read the `claude-api` skill before writing that code.
- Never commit secrets; the Mac job's `.env` is git-ignored. Don't touch `AGENTS.md` or `supabase/.temp`.

## Review Focus
1. Post pressed twice (double click, two tabs): exactly one thread; second call returns the same thread id, no error to the user. (Task 1 test `publishes once`.)
2. The Mac job re-runs after Dwayne already posted or skipped: the door must answer 409 and send no email. (Task 4 test `never replaces a decided draft`.)
3. A non-admin, or an admin at aal1, opens the review link from a forwarded email: not-found, and the RPC refuses. (Task 1 and Task 5 tests.)
4. Dwayne edits the body past 10,000 characters or empties the title on the review page: field errors, nothing posted. (Task 5 test `rejects an invalid edit`.)
5. The video isn't up Monday, or YouTube rate-limits: hourly retries, no duplicate drafts, one failure email only after Tuesday 23:00. (Task 11 tests.)

---

### Task 1: `word_drafts` table, RLS and publish/skip functions

**Files:**
- Create: `supabase/migrations/20261221000100_portal_word_drafts.sql`
- Test: `src/test/pg/word-drafts.test.ts` (harness `src/test/pg/db.ts`: `createTestDb`, `asUser`, `asService`)

**Interfaces:**
- Produces: table `public.word_drafts` (columns per spec section 3; `status` text check in `('draft','posted','skipped')`; `service_date date unique not null`; `flags jsonb not null default '[]'`); `public.publish_word_draft(draft_id uuid, new_title text, new_body text) returns uuid` (thread id); `public.skip_word_draft(draft_id uuid) returns void`. Both `security definer`, `set search_path = ''`, granted to `authenticated` only.

- [ ] **Step 1: Write failing tests** in `word-drafts.test.ts`:
  - `admins at aal2 can read drafts; staff and admins at aal1 see none`
  - `no signed-in role can insert or delete a draft` (insert as admin aal2 fails with RLS error)
  - `publishes once`: as admin aal2, `publish_word_draft(id, 'The Word This Week: See (December 20, 2026)', body)` returns a uuid; `forum_threads` has one row with `category = 'general'`, `author_id = admin`, that title and body; the draft has `status = 'posted'`, `thread_id` = that uuid, `decided_by` = admin; a second call returns the same uuid and the thread count stays 1.
  - `refuses staff and admins at aal1` (raises `not allowed`)
  - `won't publish a skipped draft` (raises `already decided`)
  - `rejects a title over 120 or a body over 10000 characters` (raises check error, no thread)
  - `skip marks the draft skipped and records who`
- [ ] **Step 2:** Run `npx vitest run src/test/pg/word-drafts.test.ts`. Expected: FAIL (table missing).
- [ ] **Step 3:** Write the migration. `publish_word_draft`: check `portal.is_admin() and portal.session_aal2()`; `select … for update` the draft; if `posted` return its `thread_id`; if `skipped` raise `already decided`; validate lengths (title 3..120 trimmed, body 1..10000); insert the thread as `auth.uid()`; update the draft (`title`, `body`, `status`, `thread_id`, `decided_by`, `decided_at`, `updated_at`). RLS: select and update policies `using (portal.is_admin() and portal.session_aal2())`; no insert/delete policies.
- [ ] **Step 4:** Run the test. Expected: PASS. Then `npx vitest run src/test/pg` to confirm nothing else broke.
- [ ] **Step 5:** Add the table and functions to `src/lib/portal/database.types.ts` by hand in the generated shape (regenerated with `npm run gen:types` after the real push in Task 12). `npx tsc --noEmit -p .` clean.
- [ ] **Step 6:** Commit `feat(portal): word_drafts table and publish/skip functions`.

### Task 2: Env, door auth and proxy exemption

**Files:**
- Modify: `src/lib/portal/env.ts`, `src/lib/portal/access.ts`, `src/proxy.ts`
- Create: `src/lib/portal/word-drafts/auth.ts`
- Test: `src/lib/portal/env.test.ts`, `src/lib/portal/access.test.ts`, `src/lib/portal/word-drafts/auth.test.ts`

**Interfaces:**
- Produces: `wordDraftSecret(): string | null` (trimmed, ≥ `CRON_SECRET_MIN_LENGTH`); `wordDraftReviewerEmail(): string | null` (uses `envEmail`); `isWordDraftAuthorized(request: Request): boolean`; `WORD_DRAFTS_ROUTE = "/api/portal/word-drafts"`, `WORD_DRAFTS_REMIND_ROUTE = "/api/portal/word-drafts/remind"`; `isWordDraftRoutePath(path: string): boolean` (exactly those two paths).

- [ ] **Step 1: Failing tests:** secret shorter than 32 → null; reviewer `not-an-email` → null; `isWordDraftAuthorized` true only for `Bearer <secret>`, false for the CRON secret, a missing header, or an unset secret; `isWordDraftRoutePath("/api/portal/word-drafts/x")` false; `portalAccess` ALLOWs both routes without a session.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement; add `isWordDraftRoutePath` beside `isStorageSweepRoutePath` in `access.ts` line ~194 and in `src/proxy.ts` line ~67.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `feat(portal): word draft door secret and route exemption`.

### Task 3: Input schema and the three emails

**Files:**
- Create: `src/lib/portal/word-drafts/schema.ts`, `src/lib/portal/word-drafts/email.ts`
- Test: `src/lib/portal/word-drafts/schema.test.ts`, `src/lib/portal/word-drafts/email.test.ts`

**Interfaces:**
- Consumes: `layout`, `button`, `PortalEmail` from `src/lib/portal/email/templates.ts`.
- Produces: `wordDraftInput` (Zod discriminated union on `kind`): `{ kind: "draft", serviceDate: "YYYY-MM-DD", title, body, summary (≤600), flags: string[] (≤20, each ≤300), videoUrl (https youtube.com or youtu.be), preacher (≤120) }` | `{ kind: "failed", serviceDate, reason (≤500) }`; type `WordDraftInput`. `wordDraftPath(id: string) = "/portal/forum/drafts/" + id`. `wordDraftEmail(d: { title; summary; flags; preacher; serviceDate; id }, siteUrl): PortalEmail`; `wordDraftReminderEmail(same, siteUrl)`; `wordDraftFailedEmail({ serviceDate, reason }, siteUrl)`.

- [ ] **Step 1: Failing tests:** schema accepts a valid draft and a valid failure; rejects title > 120, body > 9000, a non-YouTube `videoUrl`, a non-date `serviceDate`. Emails: subject `Ready for your OK: <title>`; reminder subject `Still waiting: <title>`; failed subject `This week’s Word didn’t get drafted (<Month D, YYYY>)`; draft HTML contains the button to `${siteUrl}/portal/forum/drafts/<id>` labelled `Review and post`, each flag as a list item, and the summary escaped (`<b>` renders as text); no em dashes in any subject, HTML or text.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Escape every interpolated value the way existing templates do.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `feat(portal): word draft schema and emails`.

### Task 4: The draft door route

**Files:**
- Create: `src/app/api/portal/word-drafts/route.ts`, `src/lib/portal/word-drafts/store.ts`
- Test: `src/app/api/portal/word-drafts/route.test.ts`

**Interfaces:**
- Consumes: Tasks 1 to 3; `createPortalAdminClient`, `sendPortalEmail`, `portalEnv().siteUrl`, `logPortalFailure`.
- Produces: `POST /api/portal/word-drafts` → `201 { id }` (stored), `200 { id }` (replaced a waiting draft), `202` (failure report emailed), `401`, `400 { error }`, `409` (decided). `storeWordDraft(input: Extract<WordDraftInput,{kind:"draft"}>): Promise<{ id: string; replaced: boolean } | { decided: true }>`.

- [ ] **Step 1: Failing tests** (mock the admin client and `sendPortalEmail` the way `src/app/api/portal/digest/route.test.ts` does): `401 without the secret`; `400 on an invalid body` with no DB call; `stores a new draft and emails the reviewer` (idempotency key `word-draft-<id>-<updated_at>`); `replaces a waiting draft for the same Sunday`; `never replaces a decided draft` (409, no email); `emails the failure report and stores nothing`; `stores the draft but sends nothing when the reviewer email is unset` (logs a notice); responses carry `Cache-Control: no-store`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. `export const dynamic = "force-dynamic"`; POST only; body capped at 64 KB before parsing.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `feat(portal): word draft door`.

### Task 5: Review page, actions and the Forum link

**Files:**
- Create: `src/app/portal/forum/drafts/[id]/page.tsx`, `src/components/portal/forum/WordDraftReview.tsx`, `src/lib/portal/word-drafts/actions.ts`, `src/lib/portal/word-drafts/load.ts`
- Modify: `src/app/portal/forum/page.tsx` (admin-only link), `src/lib/portal/forum/load.ts` if the count fits there
- Test: `src/components/portal/forum/WordDraftReview.test.tsx`, `src/lib/portal/word-drafts/actions.test.ts`, `src/lib/portal/word-drafts/load.test.ts`, `src/app/portal/forum/page.test.tsx`

**Interfaces:**
- Consumes: `forumCaller()` (`admin`, `aal2`), `threadSchema` limits, the forum markdown renderer used by thread pages, RPCs from Task 1.
- Produces: `loadWordDraft(id): Promise<WordDraftView | null>` (null unless admin and aal2); `waitingWordDrafts(): Promise<number>`; server actions `publishWordDraft(id, { title, body }): Promise<ForumResult>` and `skipWordDraft(id): Promise<{ ok: boolean; error?: string }>`.

- [ ] **Step 1: Failing tests:** page calls `notFound()` for staff and for an admin at aal1; the component shows flags under "Check before posting", the rendered preview, editable title and body, "Post to the forum" and "Skip this week"; `publishWordDraft` returns the thread id and redirects to `/portal/forum/<threadId>`; `rejects an invalid edit` (title of 2 characters, body over 10,000) with field errors and no RPC call; a posted or skipped draft shows "Already posted" with the thread link, or "Skipped", and no buttons; the Forum page shows `Drafts waiting (1)` to an admin at aal2 only.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement with existing `ui.tsx` pieces (`Field`, `Button`, `Alert`, `Badge`). Live preview updates from the textarea. Buttons disable while pending.
- [ ] **Step 4:** Run, plus `npx tsc --noEmit -p .` and `npx eslint src`. Expected: PASS, clean.
- [ ] **Step 5:** Commit `feat(portal): word draft review page`.

### Task 6: Tuesday reminder

**Files:**
- Create: `src/app/api/portal/word-drafts/remind/route.ts`, `src/lib/portal/word-drafts/schedule.ts`
- Modify: `vercel.json`
- Test: `src/app/api/portal/word-drafts/remind/route.test.ts`, `src/lib/portal/word-drafts/schedule.test.ts`

**Interfaces:**
- Produces: `isReminderTime(now: Date): boolean` (Tuesday, Toronto hour 9; reuse the digest's Toronto helpers); `GET /api/portal/word-drafts/remind` (CRON_SECRET) → emails once per waiting draft with `reminded_at is null`, then sets `reminded_at`.

- [ ] **Step 1: Failing tests:** `isReminderTime` true for `2026-12-22T14:00Z` (EST) and `2027-06-15T13:00Z` (EDT), false an hour either side and on Monday; route 401 without CRON_SECRET; outside reminder time returns 200 `{ skipped: true }` and sends nothing; sends one reminder per waiting draft and never a second.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement; add crons `{ "path": "/api/portal/word-drafts/remind", "schedule": "0 13 * * 2" }` and `"0 14 * * 2"`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `feat(portal): Tuesday reminder for waiting word drafts`.

### Task 7: Preview fixtures and Design Office evidence

**Files:**
- Create: `src/app/portal/preview/forum/drafts/page.tsx` (dev-only, `notFound()` in production like the other previews; `?state=waiting|flags|posted|skipped`), `src/app/portal/preview/word-email/page.tsx` (renders the three emails' HTML), `scripts/design-review-word-draft.cjs`, `docs/design-review/word-draft/EVIDENCE.md`

- [ ] **Step 1:** Fixtures use the December 13 post (`kclc/sermon-notes/2026-12-13-year-of-establishment/portal-post.md`) with two flags.
- [ ] **Step 2:** Capture the review page at 375, 768 and 1440 (dev indicator hidden), the three emails at 375 and 600, contrast, stranded-word check (reuse `checkInPage`), Tab-through, and production mobile CWV via the temporary gate patch (revert and rebuild clean after).
- [ ] **Step 3:** Write EVIDENCE.md (brief, insight chain, idea, touchpoint map, measurements). Run the Design Office (fresh subagents: Murray head, canon, screen-motion). Ship only on SHIP; stamp `kclc/LEDGER.md`.
- [ ] **Step 4:** Commit `docs(portal): word draft evidence`.

### Task 8: Mac job scaffold, video finder and transcript

**Files (outside the repo; `kclc/word-this-week/` is in the Corex-AI-System repo):**
- Create: `package.json` (type module; deps `@anthropic-ai/sdk`), `.gitignore` (`.env`, `state/`, `logs/`, `node_modules/`), `config.mjs`, `lib/video.mjs`, `lib/transcript.mjs`, `test/video.test.mjs`

**Interfaces:**
- Produces: `loadConfig(env): { portalUrl, secret, channel: "@KingswayCommunityLifeCentre", ytScript, anthropicKey, groqKey, notesDir }` (reads `kclc/word-this-week/.env` then `09_Command_Center/.env`; throws naming the missing key, never its value); `pickServiceVideo(uploads: {id,title,url,uploadDate,durationSec}[], sunday: "YYYY-MM-DD"): Upload | null` (title contains the Sunday's date in any common form, or upload date is that Sunday or Monday; longest wins); `lastSunday(now: Date): string` (Toronto); `fetchTranscript(url, folder): Promise<string>` (spawns `yt_research.py --out <folder>/transcript-timestamps.md transcript <url> --whisper-only --timestamps`).

- [ ] **Step 1: Failing tests** (`node --test`): `pickServiceVideo` picks the 2 h service over a 1 min short the same day; matches titles "Dec 13, 2026", "December 13 2026", "13/12/2026"; returns null when nothing matches; `lastSunday` for Monday 2026-12-21 10:00 Toronto is `2026-12-20`.
- [ ] **Step 2:** Run `node --test test/`. Expected: FAIL.
- [ ] **Step 3:** Implement. Uploads come from `yt_research.py --json channel <handle> --limit 10`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit (Corex repo) `feat(kclc): word this week job scaffold`.

### Task 9: Post checks

**Files:** Create `kclc/word-this-week/lib/checks.mjs`, `test/checks.test.mjs`

**Interfaces:**
- Produces: `checkPost(post: { title, body }, transcript: string): { ok: boolean; problems: string[] }`.

- [ ] **Step 1: Failing tests:** each yields one named problem: an em dash; "journey"; `Isaiah 60:1` without "(KJV)"; an italic quote not in the transcript (`*"Let your light shine on Bay Street"*`); a quote present after normalizing case, punctuation and filler (`amen`, `you know`) passes; a `# heading`, a `> quote`, a table row, an `http://` link; body of 9,000 characters fails, 8,999 passes; title of 121 fails. The December 13 reference post against its transcript (`transcript-dwayne.txt`) passes clean.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `feat(kclc): word this week post checks`.

### Task 10: Writer (Claude API)

**Files:** Create `kclc/word-this-week/lib/writer.mjs`, `prompts/system.md` (built from `sermon-brief.md` plus the reference post), `test/writer.test.mjs`

**Interfaces:**
- Consumes: `checkPost`.
- Produces: `writePost({ transcript, videoUrl, serviceDate, client }): Promise<{ title, body, summary, preacher, messageStart, flags: string[] }>`; on `checkPost` failure it asks once for a redraft with the problems listed; if still failing, returns the second draft with the problems appended to `flags`.

- [ ] **Step 1:** Read the `claude-api` skill. Use structured output (tool or JSON schema) for the fields above; model `claude-opus-5-5`; no `temperature`.
- [ ] **Step 2: Failing tests** with a fake client: returns fields from the model's structured reply; title is built as `The Word This Week: <message title> (<Month D, YYYY>)` by code, not the model; one redraft on a failed check; failures carried into `flags` after the second try; an API error throws `WriterError` with no transcript text in the message.
- [ ] **Step 3:** Run. Expected: FAIL. **Step 4:** Implement. **Step 5:** Run. Expected: PASS.
- [ ] **Step 6:** Commit `feat(kclc): word this week writer`.

### Task 11: Runner, state, door client and launchd

**Files:** Create `kclc/word-this-week/run.mjs`, `lib/state.mjs`, `lib/door.mjs`, `launchd/com.dwayne.kclc-word-this-week.plist`, `README.md`, `test/run.test.mjs`

**Interfaces:**
- Produces: `runOnce(now, deps): Promise<"done" | "already-done" | "not-yet" | "outside-window" | "failed-reported">`; state file `state/<sunday>.json` `{ status, draftId?, attempts }`; `sendDraft(cfg, payload)` / `sendFailure(cfg, serviceDate, reason)` (POST with bearer; 409 counts as done).

- [ ] **Step 1: Failing tests** (all deps faked): outside Monday 10:00 to Tuesday 23:00 Toronto → `outside-window`; no video yet → `not-yet`, no failure sent; no video at the Tuesday 23:00 run → one `sendFailure`, then `already-done` on later runs; a YouTube 429 on one run → `not-yet` (retry next hour), not a failure; success writes `kclc/sermon-notes/<sunday>-<slug>/{transcript-timestamps.md, portal-post.md, draft.json}` and `already-done` after; door 409 → `already-done`; transcription or writer error before Tuesday 23:00 → `not-yet` with the error logged, after → failure sent once.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Plist: `StartCalendarInterval` entries for every hour Monday 10 to 23 and Tuesday 0 to 23; logs to `logs/`. README: what it does, pause/resume (`launchctl bootout/bootstrap`), manual run (`node run.mjs --now`), where drafts land, and that `09_Command_Center/telegram_bot.py` is unrelated. Do not load the plist (Task 12).
- [ ] **Step 6:** Commit `feat(kclc): word this week runner and launchd`.

### Task 12: Go live (each step needs Dwayne's yes)

- [ ] **Step 1:** Whole-branch code review on the most capable model (portal branch + Mac job), plus `security-reviewer` on Tasks 1, 2, 4 and 5. Fix CRITICAL and HIGH.
- [ ] **Step 2:** Full `npx vitest run`, `npx tsc --noEmit -p .`, `npx next build --webpack`; `node --test` in the job folder.
- [ ] **Step 3 (ask):** `supabase db push` for the migration, then `npm run gen:types` and commit the regenerated types.
- [ ] **Step 4 (ask):** set Vercel env `WORD_DRAFT_SECRET` (generated, 48 chars) and `WORD_DRAFT_REVIEWER_EMAIL=dholness@kclcministries.org`; put the same secret in `kclc/word-this-week/.env`.
- [ ] **Step 5 (ask, `/allow-push`):** fast-forward main and push; verify the Vercel deploy and that `POST /api/portal/word-drafts` without a secret returns 401.
- [ ] **Step 6:** Dry run against production with the December 13 service (`node run.mjs --sunday 2026-12-13 --force`): email arrives at dholness@, link opens the draft; Dwayne presses Skip (not Post) so staff don't get a duplicate.
- [ ] **Step 7 (ask):** load the launchd job. First live run Monday, December 21, 2026 at 10:00.
- [ ] **Step 8:** Add a What's New entry? Not needed: staff see the thread itself. Update memory with the job's location and pause/resume.
