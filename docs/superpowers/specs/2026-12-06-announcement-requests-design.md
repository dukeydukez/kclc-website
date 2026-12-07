# Announcement Requests: Design

Date: 6 Dec 2026 · Owner: Dwayne Holness (Director of Media & Communications) · Status: draft for approval

## 1. Why

Announcement requests reach the media team by text and in person, often on the Saturday before a Sunday. That leaves no time to design graphics, record voiceovers or check details. This page replaces that habit with a single page anyone at Kingsway can use, plus a fixed weekly cutoff, so every request arrives complete and early enough to produce well.

Success looks like this: within a month, Dwayne no longer gets Saturday requests. Every request arrives with dates, details, design or design brief, and script or audio in one email. Members can't argue about deadlines, because the page shows which Sunday a request will start on before they submit.

## 2. Goals, non-goals, anti-goals

**Goals**
- Public page at `kclcministries.org/announcements`. No login.
- One form that gathers everything the media team needs for an announcement.
- File uploads for designs and audio well past Vercel's 4 MB function limit (target up to 100 MB per file).
- The five-day rule is enforced in code, so the submitter sees their actual start Sunday before submitting.
- One email to the media inbox with every detail and download links. One confirmation email to the submitter.

**Non-goals (v1)**
- No admin dashboard, database, approval workflow or status tracking. The inbox is the queue.
- Not showing the week's announcements publicly on this page.
- Not building the priority policy from `brand-knowledge-base/02-announcements-playbook.md` (50% rule, three slots, ministry levels). The pastors haven't approved it. The form only says that submitting is a request, not a guarantee.

**Anti-goals (failure even if it works)**
- A form so long that people go back to texting. The form must take about 3 to 5 minutes on a phone.
- Any wording that makes a ministry feel ranked or turned away.
- Upload failures that silently lose a file someone thinks they sent.

## 3. Constraints

- Existing stack: Next.js 16 App Router, React 19, Tailwind v4, Resend (already used by `/api/contact`, sending from `noreply@kclc.corexcreative.com`). Vercel project `kclc-website`, Corex Creative Pro team.
- Vercel serverless request body limit is about 4.5 MB, so files can't pass through our own API route.
- Most submitters are on phones. Many aren't technical.
- Time zone for all deadline logic: `America/Toronto`.
- Canadian English, the site's existing KCLC look. The page is a website design, so it needs a Design Office SHIP before launch (Corex design gate).
- Must not touch the existing contact or service-request flows.

## 4. Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| **A. On-site form + Vercel Blob client uploads** | Files go straight from the browser to Blob storage using a short-lived token from our route, so there's no 4 MB limit and no login. Needs a Blob store connected to the Vercel project. | **Chosen by Dwayne.** |
| B. On-site form + "paste a Drive/Dropbox link" | No new infrastructure. People forget to share links or don't know how. | Rejected |
| C. Embedded Google Form | Fastest to build. File upload requires a Google sign-in, which stops members. | Rejected |

## 5. The deadline rule (decided)

"Anything submitted less than five days before a Sunday goes in the following week."

- **Amended 7 Dec 2026 (Dwayne): the cutoff moved to Wednesday 11:59:59 PM Toronto time, four days before S.** The original Tuesday rule is kept below for the record; the code and all copy use Wednesday.
- (Original) The cutoff for Sunday **S** is **Tuesday 11:59:59 PM Toronto time**, five days before S. This matches Brady Shearer's Tuesday-midnight deadline in the playbook (A7).
- **Earliest start Sunday** = the first Sunday whose Tuesday cutoff hasn't passed. Example: submitted Wed 9 Dec → earliest is Sun 20 Dec. Submitted Tue 8 Dec 10 PM → earliest is Sun 13 Dec.
- The start-Sunday picker only offers eligible Sundays (the next 12). A banner states the rule and the earliest date in plain words.
- The server recalculates on submit. If the chosen Sunday is no longer eligible (the page was left open past the cutoff), the submission is still accepted and **moved** to the earliest eligible Sunday. Both emails say it was moved.
- No rush or override option on the form. Exceptions are handled person to person, outside the system.

## 5b. Length limit (decided by Dwayne)

Announcements are **60 seconds maximum, 45 seconds target**.
- Script: live count at 150 words per minute. Up to 110 words (about 45 s) shows as on target, 111 to 150 shows a warning, over 150 words (60 s) blocks submit. The server enforces the same 150-word cap.
- Recorded audio and video design files: duration read in the browser on select. Anything over 60 s is rejected with a clear message. Duration is sent with the file metadata, and the server rejects reported durations over 61 s.

## 6. The form (decided fields)

Grouped into short sections, each one a card on a single scrolling page.

1. **About you:** name\*, email\*, phone (optional), ministry or department\* (free text with suggestions).
2. **The announcement:** title\*. What's happening\* (textarea). Event date and time (optional; some announcements aren't events). Location (optional). **The one next step**\*: "What should people do?" (e.g. register at a link, see someone after service). Link (optional URL).
3. **When it runs:** start Sunday\* (eligible Sundays only), last Sunday\* (on or after the start; defaults to the start, max 8 weeks out). Shows "Runs N Sundays".
4. **Where it should appear** (multi-select, at least one): Sunday screens (slide loop), spoken in service, social media, website/newsletter. Helper line: "The media team makes the final call on placement."
5. **Design:** one choice, required.
   - *I have a design:* upload 1 to 3 files (JPG, PNG, PDF; also accepts MP4/MOV for motion pieces).
   - *I need a design:* short brief (textarea) plus optional reference images (up to 3).
   - *No graphic needed.*
6. **Voiceover / audio:** one choice, required.
   - *I'll write a script:* textarea with a live word count and guidance (see 5b).
   - *I recorded audio:* upload 1 file (MP3, M4A, WAV, AAC).
   - *No voiceover.*
7. **Anything else?** (optional) and a submit button.

Spam: same honeypot plus minimum-time check as `/api/contact`.

After submit: an on-page confirmation ("Received. Your announcement is set to start Sunday 20 December.") with a "Submit another" button.

## 7. How it works (decided architecture)

- **Page:** `src/app/announcements/page.tsx` (server component, metadata) renders `src/components/announcements/AnnouncementRequestForm.tsx` (client). Split into small files under `src/components/announcements/` (sections, file picker, Sunday picker).
- **Deadline logic:** pure functions in `src/lib/announcements/schedule.ts` (`earliestEligibleSunday(now)`, `eligibleSundays(now, n)`, `isEligible(sunday, now)`), shared by the client and the server. Unit-tested, including DST weeks and the Tuesday 11:59 PM boundary.
- **Uploads:** `@vercel/blob` client `upload()` → `src/app/api/announcements/upload/route.ts` with `handleUpload`. `onBeforeGenerateToken` enforces content types and 100 MB max, sets `addRandomSuffix: true`, and sets a path prefix of `announcements/<yyyy-mm-dd>/`. Blobs are **public with unguessable URLs**, so email links open directly. **`ttlDays: 120`** removes files automatically after about four months. Files upload as soon as they're chosen, each with a progress bar. Submit stays disabled until every upload finishes. A failed upload shows a retry button.
- **Submit:** `src/app/api/announcements/route.ts` takes JSON (fields + blob URLs), validates with Zod (add `zod`), checks that blob URLs belong to our store's host, recalculates the start Sunday, then sends two Resend emails:
  - **To dholness@kclcministries.org** (decided by Dwayne; held in env `ANNOUNCEMENTS_EMAIL` with that as the default), reply-to the submitter. Subject: `Announcement · Sun 20 Dec · <Ministry> · <Title>`. Body: a clean table of every field, script in full, files as named download links, a "moved to next week" flag if it applies.
  - **To the submitter:** a plain summary of what they sent, their start and end Sundays, and "Reply to this email with changes."
- **Not added to the Beehiiv list** (unlike `/api/contact`). These are operational requests, not subscriptions.
- **Discovery:** not in the main nav. Linked from the footer ("Submit an Announcement") and from `/connect`. Shared by QR code and in the church group chats. Indexed normally.

## 8. Calls I made (check these)

1. **Public blob URLs** (unguessable) rather than private blobs plus a signed-download route. Simpler. Announcement assets aren't sensitive.
2. **Auto-delete after 120 days.** Download anything you want to keep.
3. **Late submissions are moved, not rejected,** and there's no rush option on the form.
4. **Max run of 8 Sundays.**
5. **Not in the main nav.** Footer plus `/connect` link.
6. **Event date before the start Sunday** (or after the last Sunday): the form warns before submit, the request is accepted, and both emails carry a flag.
7. **Upload route protection:** content-type whitelist, 100 MB cap, fixed `announcements/` prefix, 10-minute token validity, and a best-effort per-IP limit (30 tokens/hour). Cloudflare Turnstile on token issue plus a shared (Upstash) limiter is the follow-up once keys exist; until then the token route is an open-ish file host, limited per IP per instance. Submitted file URLs are pinned to our own store host (derived from `BLOB_READ_WRITE_TOKEN`) and must match their pathname.
8. **Required files:** "I have a design" needs at least one file. "I recorded audio" needs one file. "I'll write a script" needs the script. Placement isn't cross-checked against design or audio choices; the media team decides.
9. **Confirmation reply-to** is dholness@kclcministries.org.
10. **Max run** is 8 Sundays counted from the start Sunday. When a request is moved, the last Sunday shifts by the same number of weeks so the run length holds.

## 9. Left to the builder

Exact copy wording (passes behuman and Canadian English), visual layout within the KCLC style, the email HTML layout (must work in Gmail and Outlook), component file split, and the test set (schedule unit tests, route validation tests, one end-to-end happy path).

## 10. Setup Dwayne does once

1. Vercel → `kclc-website` → Storage → Create Blob store → connect to the project (adds `BLOB_READ_WRITE_TOKEN` to Production/Preview). Pull it locally with `vercel env pull`.
2. Design Office review of the page before it's shared.
