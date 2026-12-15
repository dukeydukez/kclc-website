# The Word This Week, automated: design

Approved by Dwayne, December 15, 2026. Branch `feat/word-this-week`.

## Intent
Every Monday, the staff forum should get a "The Word This Week" thread: the notes from Sunday's sermon, written to the same standard as the posts made by hand on December 14 (`kclc/sermon-notes/*/portal-post.md`). Today Dwayne does this in a Claude session: pull the YouTube service, transcribe it, write the post to the sermon brief, and paste it into the forum. The goal is that he only has to read the draft and press Post.

## Goals
- A draft is written automatically every Monday from Sunday's service on the Kingsway YouTube channel.
- Dwayne gets an email at dholness@kclcministries.org with a **Review and post** button.
- He reviews the draft in the portal, edits it in place if needed, and presses **Post to the forum** (or **Skip this week**).
- The thread goes up under his name in General, titled "The Word This Week: <Message title> (<Month D, YYYY>)".

## Non-goals
- No automatic publishing. Nothing reaches staff without a signed-in admin pressing Post.
- No reply-to-email approval, no Telegram (both considered and dropped; see Approaches).
- No change to how forum threads look, rank or notify once posted.

## Anti-goals (a failure even if it works)
- A misheard verse or invented quote going to staff under Dwayne's name.
- A new way for anyone outside the portal to publish to staff.
- Draft sermon text visible to any non-admin.

## Constraints
- Scripture is KJV and labelled "(KJV)". Quotes are the preacher's own words from the transcript. Canadian English, no em dashes, the house banned-word list. All as in `kclc/word-this-week/sermon-brief.md`.
- Forum markdown subset only (paragraphs, bold, italic, `-` and `1.` lists, https/mailto links); post under 9,000 characters; title up to 120 characters.
- Portal access rules unchanged: admins act at aal2 (two-step sign-in).
- The writing runs on Dwayne's Mac (his choice): it reuses `yt_research.py` and Groq Whisper, which work there; YouTube often blocks cloud servers.
- Design Office SHIP before the review page and the email ship. Push, Supabase migration and Vercel env changes each need Dwayne's approval.

## Approaches (posting path)
| | Approach | Verdict |
|---|---|---|
| **A** | **A private "draft door" in the portal: a server route that only the Mac knows the secret for. It can create a draft, never publish.** | **Chosen.** Smallest new write path; publishing stays behind a signed-in admin. |
| B | Keep a signed-in portal session on disk and post as a browser would | Stores a login to Dwayne's account on disk; breaks when it expires. |
| C | Drive Chrome to fill the form | Fragile. |

Approval channel: Telegram reply and email reply were considered. Chosen: an email whose button opens the draft in the portal, because approval then needs Dwayne's own signed-in session, he can edit in place, and no mailbox credentials live on the Mac.

## The design

### 1. Mac job (outside the repo: `kclc/word-this-week/`)
- launchd, every hour from Monday 10:00 to Tuesday 23:00 Toronto. A state file records the week's outcome so later runs exit at once.
- Finds Sunday's service on the Kingsway channel (`yt_research.py channel`), matched by date in the title or upload date. If it's not up yet, the run exits and the next hour tries again. If it's still missing by Tuesday 23:00, it reports a failure (below).
- Transcribes with Groq Whisper (`--whisper-only --timestamps`).
- Writes the post with the Claude API (model alias for Opus) from the sermon brief and the reference post: it finds the message start, the preacher, the series, the title, the post body, a 2 to 3 line summary, and a list of uncertain items.
- **Checks before sending** (code, not the model): no em dashes; banned words; every scripture reference carries "(KJV)"; every italic quote appears in the transcript after normalizing case, punctuation and filler; markdown limited to the forum subset; body under 9,000 characters; title up to 120. One redraft on a failed check; if it still fails, the draft is sent with the failures listed as flags rather than dropped.
- Sends the draft to the draft door. Keeps `transcript-timestamps.md`, `portal-post.md` and `draft.json` in `kclc/sermon-notes/<date>-<slug>/`, as now.
- On failure (no video, transcription error, API error) it sends a failure report to the draft door instead, so the portal emails Dwayne the reason.
- Secrets: `WORD_DRAFT_SECRET` and the portal URL in `kclc/word-this-week/.env` (not committed); Anthropic and Groq keys from `09_Command_Center/.env`.

### 2. Portal: draft door
- `POST /api/portal/word-drafts`, `Authorization: Bearer <WORD_DRAFT_SECRET>` (its own secret, not `CRON_SECRET`), compared in constant time. Zod-validated body: `serviceDate`, `title`, `body`, `summary`, `flags[]`, `videoUrl`, `preacher`, or `{ serviceDate, failed: reason }`.
- Writes one row per service date with the service-role client. A row still in `draft` is replaced by a newer run; a row that's `posted` or `skipped` is never touched (409).
- Emails the reviewer (`WORD_DRAFT_REVIEWER_EMAIL`, set to dholness@kclcministries.org) through the existing Resend helpers: title, summary, flags, and a **Review and post** button to the review page. A failure report sends a short "couldn't make this week's draft" email with the reason.

### 3. Portal: table `public.word_drafts`
`id`, `service_date` (unique), `title`, `body`, `summary`, `flags` (jsonb), `video_url`, `preacher`, `status` (`draft` | `posted` | `skipped`), `thread_id` (forum thread, nullable), `created_at`, `updated_at`, `reminded_at`, `decided_by`, `decided_at`. RLS: select and update for admins only; no insert for any signed-in role (the door uses service role).

### 4. Portal: review page `/portal/forum/drafts/[id]`
- Admins at aal2 only; anyone else gets the usual not-found.
- Shows the draft exactly as the thread will render, the flags at the top, the watch link, and editable title and body (same limits as a new thread).
- **Post to the forum**: creates the thread in General through the existing `createThread` path as the signed-in admin, then marks the draft `posted` with the thread id, in one guarded step (`status = 'draft'` must still hold), and goes to the new thread. A second press does nothing.
- **Skip this week**: marks `skipped`.
- The Forum page shows admins a "Drafts waiting (N)" link while any draft is waiting.

### 5. Reminder
A Vercel cron on Tuesday at 09:00 Toronto (`CRON_SECRET`, like the digest) emails once for any draft still waiting and sets `reminded_at`. Drafts are never deleted automatically.

## Left to the builder
- Exact email and review page layout, in the portal's existing design system (Design Office reviews them).
- Quote-matching normalization details, within the rule that a quote must be the preacher's words.
- How the job picks the service video when two uploads share the date (prefer the longest).

## Open at first run
- Confirm the channel handle (`@KingswayCommunityLifeCentre`, from the portal's footer link) and that Sunday services are titled with the date.
