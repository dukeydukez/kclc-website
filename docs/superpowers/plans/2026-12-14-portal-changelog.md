# "What's new in the portal" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A dated staff-portal changelog at `/portal/changes`, with an unread dot in the nav, a "Portal:" line on the Home card, and an "Ask for a feature" button.

**Architecture:** Entries live in code (`src/lib/portal/changes/entries.ts`) and ship with the feature they describe. Unread state reuses `section_visits` and `portal.mark_seen` by adding `changes` to the `portal_section` enum; the dot compares the newest entry's time with the person's last visit, with no new table. The existing `SECTIONS` (updates, calendar, forum) stays the list of database-backed sections; a wider `SEEN_SECTIONS` adds `changes` for everything visit-related.

**Tech Stack:** Next.js 16 App Router, React 19, Supabase (portal schema, RLS), PGlite SQL tests, Vitest + jsdom, Tailwind 4 tokens.

**Spec:** `docs/superpowers/specs/2026-12-14-portal-changelog-design.md`

## Global Constraints

- No credit lines on entries. No `requestedBy` field. (Dwayne, Dec 14: "There doesn't need to be any credit. Just a staff portal update.")
- Page title "What's new in the portal"; eyebrow "Staff portal"; `ThemeLine` under the title, same header pattern as `ForumScreen`.
- Nav label "What's new", href `/portal/changes`, last item in the nav list.
- Button "Ask for a feature" → `/portal/forum/new?category=ideas`. Line under it, verbatim: "Tell us what would make the portal easier. If we build it, you’ll see it here."
- Home card line: label "Portal", text is the newest unseen entry's title, links to `/portal/changes`.
- Dot colours: gold on navy, gold-deep on white (existing `UnreadDot` rules; do not add a new dot).
- Copy: Canadian English, curly apostrophes (’) in UI strings as elsewhere in the portal, no em dashes anywhere in entries or UI copy.
- Colours via tokens only (navy, gold, gold-deep, burgundy, subtext). No `transition-all`. No `console.log`.
- Dates display in America/Toronto as "December 14, 2026".
- Every future staff-visible feature adds an entry in the same commit (release checklist line, Task 6).

## Plan calls (made here, not in the spec)

- **Entries carry `at` (ISO timestamp with offset), not a bare `date`.** A bare day breaks the dot: an entry dated today would sort before a visit made this morning and never show. `at` is set to the push time; the page groups by its Toronto day. Cost if wrong: authors type a time instead of a date.
- **Seed adds "Image thumbnails and a Photos card on Files"** (90e726d, 47e0bcf, shipped Dec 14), which the spec's list predates.
- **"Mark all as seen" on Home also clears `changes`.** It already means "I've seen everything new".

## Review Focus

1. A person with no `section_visits` row for `changes` (everyone, at launch): the 14-day lookback must make today's seed entries show as new, then clear after one visit.
2. An entry pushed while someone already has the portal open earlier that day: the dot must appear on their next page load (pinned by the `at` comparison test in Task 2).
3. `loadUnread` failing on its database reads must still return `changes` from entries, never throw, and never turn on the database-section dots.
4. Mobile: "What's new" lands in the More sheet and More shows its dot when only `changes` is unread.
5. Home card with only a portal change new (no updates, events or threads): the card must show the Portal line and the Mark all button, not "You’re all caught up."

---

### Task 1: `changes` as a seen section

**Files:**
- Create: `supabase/migrations/20261218000100_portal_section_changes.sql`
- Modify: `src/lib/portal/seen/sections.ts`, `src/lib/portal/seen/actions.ts`, `src/lib/portal/seen/events.ts`, `src/components/portal/seen/MarkSeen.tsx`, `src/components/portal/home/WhatsNew.tsx` (markAll dispatch only)
- Test: `src/test/pg/section-visits.test.ts`, `src/lib/portal/seen/sections.test.ts`, `src/components/portal/seen/MarkSeen.test.tsx`

**Interfaces:**
- Produces, in `sections.ts`:
  - `SEEN_SECTIONS = ["updates", "calendar", "forum", "changes"] as const`; `type SeenSection = (typeof SEEN_SECTIONS)[number]`.
  - `UnreadFlags = Readonly<Record<SeenSection, boolean>>`; `NO_UNREAD` gains `changes: false`.
  - `seenSince(rows: { section: SeenSection; seen_at: string }[], now: Date): Record<SeenSection, Date>`.
  - `SECTIONS`, `Section`, `MoreBySection`, `NO_MORE`, `hrefFor`, `mergeWhatsNew` unchanged.
- `markSeen(section: SeenSection)`; `markAllSeen()` stamps all of `SEEN_SECTIONS`.
- `SeenDetail = { sections: SeenSection[] }`; `MarkSeen({ section }: { section: SeenSection })`.

- [ ] **Step 1: Write the failing tests**
  - PG: `it("mark_seen accepts changes")`: as an approved staff user, `select portal.mark_seen(array['changes']::public.portal_section[])` succeeds and `section_visits` has one row with `section = 'changes'` for that user.
  - `seenSince`: with no rows, `changes` equals `now - FIRST_VISIT_LOOKBACK_MS`; with a `changes` row, it equals that row's `seen_at`.
  - `MarkSeen` with `section="changes"` calls `markSeen("changes")` and dispatches `SEEN_EVENT` with `{ sections: ["changes"] }`.
- [ ] **Step 2: Run** `npx vitest run src/test/pg/section-visits.test.ts src/lib/portal/seen src/components/portal/seen`: expect the three new tests to FAIL (enum value missing, type errors).
- [ ] **Step 3: Implement**
  - Migration body: `alter type public.portal_section add value if not exists 'changes';` with a header comment naming the What's new page. Nothing else in the file uses the new value (Postgres refuses a new enum value in the same transaction that adds it).
  - The types and functions above. `WhatsNew` markAll dispatches `{ sections: [...SEEN_SECTIONS] }`.
- [ ] **Step 4: Run** the same command plus `npx tsc --noEmit`: expect PASS and no type errors. `PortalFrame`'s SEEN_EVENT handler must compile against `SeenSection` unchanged or with the type widened.
- [ ] **Step 5: Commit** `feat(portal): track visits to the What's new page`

### Task 2: Entries, grouping and unread

**Files:**
- Create: `src/lib/portal/changes/entries.ts`, `src/lib/portal/changes/view.ts`
- Modify: `src/lib/portal/seen/load.ts` (loadUnread, loadWhatsNew)
- Test: `src/lib/portal/changes/entries.test.ts`, `src/lib/portal/changes/view.test.ts`, `src/lib/portal/seen/load.test.ts`

**Interfaces:**
- Consumes: `SeenSection`, `seenSince`, `UnreadFlags` (Task 1); `torontoDateString`, `TORONTO` from `../calendar/zone`.
- Produces:
  - `type PortalChange = { at: string; title: string; body: string; href?: string }` and `CHANGES: readonly PortalChange[]` (newest first).
  - `CHANGES_PATH = "/portal/changes"`.
  - `groupByDay(entries: readonly PortalChange[]): { day: string; label: string; items: PortalChange[] }[]`: `day` is the Toronto `YYYY-MM-DD`, `label` like "December 14, 2026"; groups and items newest first.
  - `latestUnseen(entries: readonly PortalChange[], since: Date): PortalChange | null`: the newest entry with `at` strictly after `since`.
  - `WhatsNew` (load.ts) gains `latestChange: { title: string } | null`; `EMPTY.latestChange = null`.

- [ ] **Step 1: Write the failing tests**
  - `entries.test.ts`: every `at` parses and ends in an explicit offset (`/[+-]\d\d:\d\d$|Z$/`); list sorted by `at` descending; titles unique; no `—` in any title or body; every `href`, when set, starts with `/portal/`; no entry has a `requestedBy` key.
  - `view.test.ts`:
    - `groupByDay` puts `2026-12-14T23:30:00-05:00` and `2026-12-14T09:00:00-05:00` in one group labelled "December 14, 2026", and `2026-12-15T00:10:00-05:00` in a separate, earlier-listed group.
    - `latestUnseen(entries, new Date("2026-12-14T10:00:00-05:00"))` returns an entry at `2026-12-14T18:00:00-05:00`; with `since` equal to that entry's `at` it returns null (strictly after).
  - `load.test.ts` (follow its existing mocking): with `section_visits` returning no rows and `now` = 2026-12-15, `loadUnread` returns `changes: true`; with a `changes` row seen after the newest entry, `changes: false`; when the visits read errors, it returns `NO_UNREAD` (unchanged behaviour). `loadWhatsNew` returns `latestChange: { title: CHANGES[0].title }` when unseen, `null` when seen.
- [ ] **Step 2: Run** `npx vitest run src/lib/portal/changes src/lib/portal/seen/load.test.ts`: expect FAIL (modules missing).
- [ ] **Step 3: Implement**
  - `entries.ts`: a header comment with the rule "add an entry in the same commit as any staff-visible change; set `at` to the push time". Seed, all `2026-12-14` with these Toronto times, newest first. Bodies are one or two plain sentences saying what staff can now do and where:

    | at | title | href |
    |---|---|---|
    | 17:40 | React to forum posts | /portal/forum |
    | 17:35 | Web addresses in forum posts are clickable | /portal/forum |
    | 17:35 | Super admins can tidy forum posts | /portal/forum |
    | 17:30 | Image thumbnails and a Photos card on Files | /portal/files |
    | 17:05 | Search the whole portal | /portal |
    | 17:03 | Beta badge | (none) |
    | 16:55 | Search the forum | /portal/forum |
    | 16:50 | New since your last visit | /portal |
    | 10:50 | Follow Kingsway links | (none) |
    | 09:40 | Profile pictures | /portal/account |

    Equal times keep the table's order. Write the bodies through the behuman kill list.
  - `loadUnread`: compute `changes` from `latestUnseen(CHANGES, ctx.since.changes) !== null` alongside the existing section reads. The existing DB-section queries keep iterating `SECTIONS` only.
  - `loadWhatsNew`: add `latestChange` from the same comparison.
- [ ] **Step 4: Run** the Step 2 command and `npx tsc --noEmit`: expect PASS.
- [ ] **Step 5: Commit** `feat(portal): portal changelog entries and their unread state`

### Task 3: The page

**Files:**
- Create: `src/app/portal/changes/page.tsx`, `src/components/portal/changes/ChangesScreen.tsx`, `src/app/portal/preview/changes/page.tsx`
- Test: `src/components/portal/changes/ChangesScreen.test.tsx`

**Interfaces:**
- Consumes: `CHANGES`, `groupByDay`, `CHANGES_PATH` (Task 2); `MarkSeen` (Task 1); `pageClass`, `ButtonLink`, `EmptyState` from `../ui`; `ThemeLine`.
- Produces: `ChangesScreen({ entries, themeDate }: { entries: readonly PortalChange[]; themeDate?: Date })`.

- [ ] **Step 1: Write the failing tests**
  - Renders `h1` "What's new in the portal" and the eyebrow "Staff portal".
  - One `h2` per day group, text "December 14, 2026", wrapping a `<time dateTime="2026-12-14">`.
  - Each entry renders its title as `h3` and body; an entry with `href` renders a "Try it" link whose accessible name includes the title (e.g. sr-only " : <title>"); an entry without `href` renders no link.
  - The "Ask for a feature" link has `href="/portal/forum/new?category=ideas"` and the verbatim line under it.
  - With `entries=[]`, renders an `EmptyState` and still the Ask button.
  - No element text contains "Requested by".
- [ ] **Step 2: Run** `npx vitest run src/components/portal/changes`: expect FAIL.
- [ ] **Step 3: Implement**
  - `ChangesScreen`: header as `ForumScreen` (eyebrow, display-font h1, ThemeLine), "Ask for a feature" as `ButtonLink variant="primary"` in the header's right slot with the line below the header. Entries in a reading-width list (`pageClass("3xl")`).
  - `page.tsx`: `dynamic = "force-dynamic"`; redirect signed-out people to `/portal/sign-in?next=/portal/changes` using the same session check the forum page uses; render `<MarkSeen section="changes" />` and `<ChangesScreen entries={CHANGES} />`.
  - Preview: dev-only (`notFound()` in production) inside `PortalShell` with `PREVIEW_VIEWER`, `currentPath="/portal/changes"`; `?state=empty` renders `entries=[]`.
- [ ] **Step 4: Run** Step 2 command: expect PASS. `curl -s -o /dev/null -w "%{http_code}" localhost:<port>/portal/preview/changes` on the dev server → `200`.
- [ ] **Step 5: Commit** `feat(portal): What's new in the portal page`

### Task 4: Nav link and dot

**Files:**
- Modify: `src/lib/portal/shell/nav.ts`, `src/components/portal/NavIcon.tsx`
- Test: `src/lib/portal/shell/nav.test.ts`, `src/components/portal/PortalShell.test.tsx`

**Interfaces:**
- Consumes: `UnreadFlags` with `changes` (Task 1).
- Produces: `NavKey` gains `"changes"`; `navItems` appends `{ key: "changes", href: "/portal/changes", label: "What's new" }` last (after Admin when present); `hasUnread("changes", flags)` returns `flags.changes`.

- [ ] **Step 1: Write the failing tests**
  - `navItems({ admin: false, plans: false })` ends with the changes item; with `admin: true` it is still last.
  - `hasUnread("changes", { ...NO_UNREAD, changes: true })` is true; `hasUnread("files", ...)` stays false.
  - PortalShell: with `unread={{ ...NO_UNREAD, changes: true }}` the sidebar "What's new" link has one `[data-unread-dot]` and its accessible name ends ", new items"; on mobile the More button shows its dot and the More sheet lists "What's new" with a gold-deep dot.
- [ ] **Step 2: Run** `npx vitest run src/lib/portal/shell src/components/portal/PortalShell.test.tsx`: expect FAIL.
- [ ] **Step 3: Implement** the nav change, `UNREAD_SECTIONS` built from `SEEN_SECTIONS`, and a `changes` path in `NavIcon` (24×24 stroke icon in the set's style: a sparkle or a small star burst; no new icon library).
- [ ] **Step 4: Run** Step 2 command plus `npx vitest run src/components/portal/tap-targets.test.tsx`: expect PASS.
- [ ] **Step 5: Commit** `feat(portal): What's new link and dot in the nav`

### Task 5: Home card line

**Files:**
- Modify: `src/components/portal/home/WhatsNew.tsx`, `src/components/portal/home/HomeView.tsx`, the home data loader that builds `data.whatsNew`, `src/app/portal/preview/fixtures.ts` and `src/app/portal/preview/page.tsx`
- Test: `src/components/portal/home/WhatsNew.test.tsx`

**Interfaces:**
- Consumes: `WhatsNew.latestChange` from `loadWhatsNew` (Task 2); `CHANGES_PATH`.
- Produces: `WhatsNew` props gain `latestChange?: { title: string } | null`.

- [ ] **Step 1: Write the failing tests**
  - With `items=[]` and `latestChange={ title: "Search the whole portal" }`: renders a first list item with label "Portal" and a link "Search the whole portal" to `/portal/changes`, plus the Mark all button; no "You’re all caught up."
  - With items and `latestChange`: the Portal line comes first, then the items.
  - After Mark all succeeds, the Portal line is gone and `SEEN_EVENT` detail includes `"changes"`.
  - With `latestChange` null and no items: "You’re all caught up." (unchanged).
- [ ] **Step 2: Run** `npx vitest run src/components/portal/home`: expect FAIL.
- [ ] **Step 3: Implement**: the Portal line uses the same row pattern as items (burgundy eyebrow label "Portal", no timestamp). `empty` = cleared, or no items and no `latestChange`. Thread `latestChange` through the home loader and `HomeView`. Preview: `?whatsnew=portal` shows only the Portal line; the default overflow state includes it.
- [ ] **Step 4: Run** Step 2 command and `npx vitest run src/app/portal/preview`: expect PASS.
- [ ] **Step 5: Commit** `feat(portal): portal changes on the Home card`

### Task 6: Release checklist, verify, review

**Files:**
- Modify: `docs/portal/LAUNCH-CHECKLIST.md`
- Create: `docs/design-review/changes/EVIDENCE.md` and screenshots beside it

- [ ] **Step 1:** Add to `LAUNCH-CHECKLIST.md` under a "Every release" heading: "Staff-visible change? Add an entry to `src/lib/portal/changes/entries.ts` in the same commit, `at` set to the push time, no credit line."
- [ ] **Step 2:** Full checks: `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build`: all exit 0. Record counts in the ledger.
- [ ] **Step 3:** Evidence pack: screenshots of `/portal/preview/changes` (desktop 1280 and phone 390), the empty state, the nav dot on navy and in the More sheet on white, and Home with `?whatsnew=portal`; measured contrast of body text and the dot on each surface; the stranded-word check on headings.
- [ ] **Step 4:** Design Office review (Murray head plus canon and screen-motion standards, fresh subagents). Ship only on SHIP; stamp `kclc/LEDGER.md`.
- [ ] **Step 5:** Final whole-branch review on the most capable model. Then stop and ask Dwayne to approve: the enum migration push to production Supabase, and the merge and push to main. After approval: dry-run, `db push --remote`, `npm run gen:types` with the four hand-restores in the `database.types.ts` header, fast-forward check, push, Vercel status, live check of `/portal/changes` returning 200 (signed-out redirect expected).
- [ ] **Step 5b (after live):** Dwayne's call, Dec 14: unpin the Update "New: search the whole portal" and replace it with one short Update announcing the What's new page and the Ask for a feature button. From then on, Updates carries church and ministry news only.
- [ ] **Step 6: Commit** `docs(portal): changelog release line and Design Office evidence`
