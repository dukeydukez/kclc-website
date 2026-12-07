# Announcement Requests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A public `/announcements` page where Kingsway members request Sunday announcements, upload designs and audio, and are held to a Tuesday 11:59 PM cutoff.

**Architecture:** Client form → files go browser-to-Vercel-Blob via a token route → JSON submit to a Zod-validated route that recalculates the start Sunday and sends two Resend emails. Deadline logic is pure, shared, and unit-tested.

**Tech Stack:** Next.js 16 App Router, React 19, Tailwind v4, `@vercel/blob`, `zod`, `resend`, `vitest`.

**Spec:** `docs/superpowers/specs/2026-12-06-announcement-requests-design.md`

## Global Constraints

- Time zone `America/Toronto`. Cutoff = Tuesday 23:59:59 local, five days before the Sunday.
- Max 100 MB per file. Blob path prefix `announcements/<yyyy-mm-dd>/`, `addRandomSuffix: true`, public access, `ttlDays: 120` if the installed SDK supports it.
- Recipient: `process.env.ANNOUNCEMENTS_EMAIL ?? "dholness@kclcministries.org"`. Sender `KCLC Website <noreply@kclc.corexcreative.com>`.
- Length: 60 s max, 45 s target. 150 wpm. Script ≤150 words (warn >110). Audio/video files ≤60 s (server tolerance 61 s).
- Max run 8 Sundays from the start Sunday. Picker offers the next 12 eligible Sundays.
- Canadian English, no em dashes in copy. No `transition-all` in new code. No new `console.log` (use `console.error` only on failures, matching the existing route).
- Don't modify `/api/contact` or `ServiceRequestForm`.

## Review Focus

1. Submit at Tue 23:59 vs Wed 00:00 Toronto, including the weeks around DST changes. Expect a one-week difference in the earliest Sunday.
2. Page left open past the cutoff, then submitted. Expect the request to be accepted and moved, with the end shifted to keep the run length, and both emails saying so.
3. Upload fails or is still in progress. Expect submit to be blocked and a retry button to show.
4. Blob URL in the body from a foreign host. Expect a 400.
5. Script or audio choice with nothing provided. Expect a 400 and an inline error.

---

### Task 1: Schedule logic

**Files:** Create `src/lib/announcements/schedule.ts`; Test `src/lib/announcements/schedule.test.ts`; add `vitest` dev dep and `"test": "vitest run"` script.

**Interfaces (Produces):**
- `type IsoDate = string` (`YYYY-MM-DD`, a Toronto calendar date)
- `earliestEligibleSunday(now: Date): IsoDate`
- `eligibleSundays(now: Date, count?: number /*12*/): IsoDate[]`
- `isEligible(sunday: IsoDate, now: Date): boolean`
- `addWeeks(date: IsoDate, weeks: number): IsoDate`
- `weeksBetween(start: IsoDate, end: IsoDate): number`
- `formatSunday(date: IsoDate): string` → `"Sunday, December 20"`
- `MAX_RUN_SUNDAYS = 8`

- [ ] Tests: Wed 2026-12-09 12:00 Toronto → `2026-12-20`. Tue 2026-12-08 23:59 → `2026-12-13`. Wed 2026-12-09 00:00 → `2026-12-20`. Sunday 2026-12-13 09:00 → `2026-12-20`. DST: Tue 2027-03-09 23:30 Toronto (after spring-forward) → `2027-03-14`. `eligibleSundays` returns 12 consecutive Sundays. `isEligible('2026-12-13', Wed 9 Dec)` false. `addWeeks('2026-12-27', 1)` → `2027-01-03`.
- [ ] Run, see failures. Implement with `Intl.DateTimeFormat` parts for `America/Toronto`. Calendar arithmetic on UTC-noon dates. Run, pass. Commit.

### Task 2: Submission schema

**Files:** Create `src/lib/announcements/schema.ts`, test `schema.test.ts`. Add `zod`.

**Interfaces (Produces):** `announcementSchema` (Zod) and `type AnnouncementInput`. Fields: `name, email, phone?, ministry, title, description, eventDate?, eventTime?, location?, nextStep, link?, startSunday, endSunday, placements: ("screens"|"spoken"|"social"|"web")[] (min 1), designChoice: "have"|"need"|"none", designFiles: UploadedFile[] (max 3), designBrief?, referenceFiles: UploadedFile[] (max 3), audioChoice: "script"|"recorded"|"none", script?, audioFile?: UploadedFile, notes?, website? (honeypot), ts?: number`. `UploadedFile = { url, pathname, name, size, contentType, durationSec?: number }`; `wordCount(text): number`, `SCRIPT_MAX_WORDS = 150`, `SCRIPT_TARGET_WORDS = 110`.
- `isAllowedBlobUrl(url: string, host?: string): boolean`: https, hostname ends with `.public.blob.vercel-storage.com`.
- Refinements: `have` ⇒ ≥1 design file. `need` ⇒ brief or ≥1 reference. `script` ⇒ script 1..150 words. Any file with `durationSec > 61` rejected. `recorded` ⇒ audioFile. `endSunday ≥ startSunday` and ≤ 7 weeks after it. All blob URLs allowed.
- [ ] Tests for each refinement plus a valid happy-path object. Implement. Pass. Commit.

### Task 3: Email builders

**Files:** Create `src/lib/announcements/emails.ts`, test `emails.test.ts`.

**Interfaces:** `buildMediaEmail(input, meta): { subject: string; html: string }`, `buildConfirmationEmail(input, meta): { subject; html }`, where `meta = { startSunday, endSunday, moved: boolean, requestedStart: IsoDate, eventOutsideRun: boolean }`. All user text is HTML-escaped via `escapeHtml`.
- [ ] Tests: subject `Announcement · Sun 20 Dec · Youth · Winter Retreat`. `<script>` in a field is escaped. Moved flag text appears only when `moved`. File links render with their names. Script appears in full.
- [ ] Implement table-based inline-styled HTML (navy `#131430`, gold `#F1C22A`). Pass. Commit.

### Task 4: Upload token route

**Files:** Create `src/app/api/announcements/upload/route.ts`. Add `@vercel/blob`.
- [ ] Verify in `node_modules/@vercel/blob` that `ttlDays` exists in the token options. Use it if so, otherwise note it in the spec as a follow-up.
- [ ] `onBeforeGenerateToken`: reject pathnames not starting with `announcements/`. `allowedContentTypes` = images (jpeg, png, webp, heic), `application/pdf`, `video/mp4`, `video/quicktime`, audio (mpeg, mp4, x-m4a, wav, x-wav, aac). `maximumSizeInBytes: 100*1024*1024`, `addRandomSuffix: true`, `validUntil: now + 10 min`. Best-effort in-memory IP limit of 30/hour → 429. `onUploadCompleted`: no-op.
- [ ] `npx tsc --noEmit` passes. Commit.

### Task 5: Submit route

**Files:** Create `src/app/api/announcements/route.ts`, test `src/app/api/announcements/route.test.ts` (mock `resend`).
- [ ] Tests: honeypot → 200 with no send. Invalid body → 400. Stale start (now after cutoff) → sends with `moved: true` and the end shifted. Valid → 2 sends, media `to` = default recipient, confirmation `replyTo` = recipient. Resend error → 500.
- [ ] Implement. Pass. Commit.

### Task 6: Page, form, links

**Files:** Create `src/app/announcements/page.tsx` and `src/components/announcements/{AnnouncementRequestForm,FileUploadField,SundayPicker,ChoiceCards,fields}.tsx`. Modify `src/components/Footer.tsx` (add "Submit an Announcement") and `src/app/connect/page.tsx` (one-line link band).
- [ ] Page: PageHero + rule banner ("Requests are due by Tuesday at 11:59 PM to make that Sunday. Submit now and the earliest it can start is {date}.").
- [ ] Form sections per spec §6. Uploads start on select, with progress, remove and retry, and submit disabled while any upload is pending or failed. Live word count and "about N seconds" (150 wpm). Event-outside-run warning. On-page success state with the start Sunday and a "Submit another" button.
- [ ] `npm run build` exit 0, `npm run lint` clean on new files. Commit.

### Task 7: Verify

- [ ] `npm test` all pass. `npm run build` exit 0. Start the dev server on a free port. `curl` `/announcements` → 200. POST an invalid body to `/api/announcements` → 400. Screenshot the page at mobile and desktop widths and check it visually.
- [ ] Code-review pass by a fresh reviewer. Fix CRITICAL and HIGH issues.
