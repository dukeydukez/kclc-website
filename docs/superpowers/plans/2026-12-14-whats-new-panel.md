# What's New Panel and Unread Dots Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff can see at a glance what's been added since they last looked: a "New since your last visit" card on Home, and a gold dot on Updates, Calendar and Forum in the portal nav.

**Architecture:** One new table, `public.section_visits`, keeps one row per person per section (`updates`, `calendar`, `forum`), recording when they last opened it. Unread means a visible item, not written by you, created after that time. The existing reads are reused (`posts`, `events`, `forum_threads`), so row-level security decides what each person can see. The dots travel on the existing `ShellViewer`, which `shellAccess()` already refreshes after every client navigation. A section is marked seen when its index page mounts, and the shell clears that dot immediately through a browser event.

**Tech Stack:** Next.js 16 App Router, React 19, Supabase (Postgres, RLS), Tailwind 4, Vitest with jsdom and PGlite.

**Spec:** No separate spec. The design was agreed with Dwayne on December 14, 2026 and is recorded in the Design decisions section below.

## Design decisions (the spec)

1. **What counts as new:**
   - **Updates:** a `posts` row the reader can see where `created_at > seen_at` and `author_id` isn't the reader. Church-wide and ministry posts both count.
   - **Calendar:** an `events` row the reader can see where `created_at > seen_at`, `status <> 'declined'` and `created_by` isn't the reader.
   - **Forum:** a `forum_threads` row the reader can see where `created_at > seen_at`, `removed_at is null` and `author_id` isn't the reader. Replies are out of scope.
2. **No visit row yet:** `seen_at` falls back to `now() - 14 days`, so a new person sees the last two weeks and not the whole history.
3. **Marking seen:** opening `/portal/updates`, `/portal/calendar` or `/portal/forum` marks that section seen. Opening Home marks nothing. Home's "Mark all as seen" marks all three.
4. **Home card:** titled **New since your last visit**. It shows up to 8 items, newest first, across the three sections. Each item shows a section label (Update, Event, Thread), the title, and the time added in Toronto time ("Today, 3:12 PM" or "December 12"). Each item links to `/portal/updates#post-<id>`, `/portal/calendar/<id>` or `/portal/forum/<id>`. If there's nothing new, the card reads **You're all caught up.** and the button is hidden. If there are more than 8, the last line reads **and N more**.
5. **Prayer & Needs threads are named** on the card. The card stays inside the portal and shows only what forum RLS already lets the reader see. The email digest's rule of never naming them still holds for email.
6. **Nav dots:** a gold `#F1C22A` dot, 8px, at the top right of the Updates, Calendar and Forum icons in the sidebar and the mobile tab bar. Screen readers get the label "Forum, new items" through visually hidden text. On mobile, Forum sits in the More sheet, so the **More** button also gets a dot when any item inside the sheet is unread.
7. **Fail quiet:** if any unread read errors, it's logged and treated as nothing new. The card and the dots never block or break a page.

## Global Constraints

- KCLC colours only: navy `#131430`, gold `#F1C22A`, burgundy `#692638`, silver `#C7C7C7`. Use the existing Tailwind tokens (`navy`, `gold`, `burgundy`), never raw hex in components.
- Copy is in Canadian English, contractions are fine, no em dashes, and dates are written as Month Day, Year.
- Every read runs as the signed-in person through `createPortalServerClient()`. There's no service role anywhere in this feature.
- The new table follows the portal pattern: `revoke all` from anon, column grants to authenticated, the restrictive `*_mfa_gate` policy, own-row permissive policies.
- Animate only `transform` and `opacity`. No `transition-all`. Respect `prefers-reduced-motion`, as pinned in `src/app/reduced-motion.test.ts`.
- Tap targets stay at least 44px; `src/components/portal/tap-targets.test.ts` must still pass.
- Run `npm test` (vitest) after every task. The whole suite must pass, not only the new tests.
- **Design Office gate:** nothing merges to `main` until the Design Office returns SHIP and `kclc/LEDGER.md` is stamped (Task 6).
- **Push:** kclc-website is on push-guard's trusted list, but Dwayne approves the merge to `main`. Never force-push.

## Review Focus

1. **Leadership-only events must never leak.** A staff reader's unread check and card must exclude `visibility = 'leadership'` events. This comes from RLS, so the test runs as a staff user against PGlite (Task 1).
2. **Removed threads.** An admin can read removed threads through RLS, but the card and the dot must skip `removed_at is not null` (Task 2).
3. **Your own adds.** Posting a thread or event yourself must not light your own dot (Task 2).
4. **Marking a section seen while its dot is showing.** On client navigation, `shellAccess()` can return before `markSeen` writes. The dot must still clear on that same page, not on the next navigation (Task 4).
5. **Ten seconds of clock skew.** `seen_at` comes from the database's `now()`, never the browser's clock. The server compares database timestamps with database timestamps (Task 1).

---

### Task 0: Branch and baseline

**Files:** none.

- [ ] **Step 1:** Run `git -C 10_Active_Clients/kclc/kclc-website fetch && git status -sb`. Local `feat/staff-portal-phase-2` is 3 commits ahead of `origin/main` (super admin: `55ca94a`, `9f2d298`, `6ffdbc4`). **Another session may be working there.** Run `mcp__session-bridge__peers`. If a peer is on kclc-website, coordinate before branching.
- [ ] **Step 2:** Create `feat/portal-whats-new` from the current `feat/staff-portal-phase-2` head, using the `superpowers:using-git-worktrees` skill.
- [ ] **Step 3:** Run `npm test`. Expected: all green. Record the count as the baseline.

### Task 1: `section_visits` table, RLS and `portal.mark_seen`

**Files:**
- Create: `supabase/migrations/20261216000100_portal_section_visits.sql`
- Create: `src/test/pg/section-visits.test.ts`
- Modify: `src/lib/portal/database.types.ts` (add the table and the function by hand, in the same shape as neighbouring tables; regenerate with `npm run gen:types` after the migration is pushed)

**Interfaces:**
- Produces:
  - Enum `public.portal_section` with the values `'updates' | 'calendar' | 'forum'`.
  - Table `public.section_visits (profile_id uuid references public.profiles(id) on delete cascade, section public.portal_section, seen_at timestamptz not null default now(), primary key (profile_id, section))`.
  - `portal.mark_seen(p_sections public.portal_section[]) returns void`. This is `security invoker`. It upserts one row per section with `seen_at = now()` for `auth.uid()`, and is granted to `authenticated`.

- [ ] **Step 1: Write the failing PGlite tests** in `section-visits.test.ts`, using `createTestDb`, `asUser` and the `person()` helper pattern from `avatars.test.ts`:
  - `marks a section seen with the database clock`: run `select portal.mark_seen(array['forum']::portal_section[])` as staff A. Then `select seen_at` returns one row, and `seen_at` falls between the `now()` values read before and after.
  - `calling it again moves seen_at forward and keeps one row`.
  - `a person can't read or write someone else's visits`: as staff B, selecting A's rows returns 0 rows, and an insert with `profile_id = A` fails the policy.
  - `pending people can't mark seen`: a person with `status = 'pending'` calling `mark_seen` gets an error or writes no row.
  - `MFA gate applies`: an admin at `aal1` past `mfa_required_from` is refused, which mirrors `profiles_mfa_gate`.
  - `rows go when the profile goes`: deleting A's `auth.users` row removes A's visit rows.
  - `staff can't see leadership-only events` (Review Focus 1): insert a confirmed event with `visibility = 'leadership'` created after A's `seen_at`. As staff A, `select count(*) from events where created_at > (select seen_at …)` returns 0. As a leadership user, it returns 1.
- [ ] **Step 2:** Run `npx vitest run src/test/pg/section-visits.test.ts`. Expected: FAIL, because the relation `section_visits` doesn't exist.
- [ ] **Step 3: Write the migration.** Revoke all from anon and authenticated, then grant select, insert and update to authenticated. Add a restrictive `section_visits_mfa_gate` policy using `portal.mfa_satisfied()`. Add a permissive own-row policy for select, insert and update: `profile_id = (select auth.uid()) and (select portal.is_approved())`. `mark_seen` uses `insert … on conflict (profile_id, section) do update set seen_at = excluded.seen_at`, with `set search_path = ''`.
- [ ] **Step 4:** Run `npx vitest run src/test/pg/section-visits.test.ts`. Expected: PASS. Then run `npm test`: all green.
- [ ] **Step 5:** Commit with `git commit -m "feat(portal): section visits table for what's new"`.

### Task 2: Unread and What's New reads

**Files:**
- Create: `src/lib/portal/seen/sections.ts` (pure)
- Create: `src/lib/portal/seen/sections.test.ts`
- Create: `src/lib/portal/seen/load.ts` (`server-only`)
- Create: `src/lib/portal/seen/load.test.ts` (mocked Supabase client, in the style of `src/lib/portal/home/load.test.ts`)

**Interfaces:**
- Consumes: `section_visits` and `portal_section` from Task 1.
- Produces, in `sections.ts`:
  - `export const SECTIONS = ["updates", "calendar", "forum"] as const; export type Section = (typeof SECTIONS)[number];`
  - `export type UnreadFlags = Readonly<Record<Section, boolean>>; export const NO_UNREAD: UnreadFlags` (all false)
  - `export const FIRST_VISIT_LOOKBACK_MS = 14 * DAY_MS;`
  - `export function seenSince(rows: { section: Section; seen_at: string }[], now: Date): Record<Section, Date>`, which falls back to `now - 14 days` for a missing section.
  - `export type WhatsNewItem = { section: Section; id: string; title: string; createdAt: Date; href: string };`
  - `export const WHATS_NEW_LIMIT = 8;`
  - `export function mergeWhatsNew(lists: WhatsNewItem[][], limit = WHATS_NEW_LIMIT): { items: WhatsNewItem[]; more: number }`, newest first, with `more` as the count beyond the limit.
  - `export function hrefFor(section: Section, id: string): string`, giving `/portal/updates#post-<id>`, `/portal/calendar/<id>` or `/portal/forum/<id>`.
- Produces, in `load.ts`:
  - `export async function loadUnread(now?: Date): Promise<UnreadFlags>`, which runs one `select id … limit 1` per section.
  - `export async function loadWhatsNew(now?: Date): Promise<{ items: WhatsNewItem[]; more: number }>`. For each section it reads `limit(WHATS_NEW_LIMIT + 1)` rows with `count: 'exact', head: false`, so it can compute `more`.
  - Both read `auth.getUser()` for `uid`. If there's no user, they return `NO_UNREAD` or an empty result.
  - Filters per section are as in Design decision 1. Forum also has `.is("removed_at", null)`. Events select `title` and order by `created_at desc`.
  - Any error goes to `logPortalFailure("whats new …", err)` and returns the empty result (Design decision 7).

- [ ] **Step 1: Write the failing tests:**
  - `sections.test.ts`:
    - `seenSince falls back to 14 days for a missing section`
    - `mergeWhatsNew orders across sections newest first and counts the rest`: 3 lists with 4 items each and limit 8 give 8 items and `more` of 4.
    - `hrefFor builds each section's link`
  - `load.test.ts`:
    - `skips your own items`: the query builder receives `.neq("author_id", uid)` for posts and threads and `.neq("created_by", uid)` for events (Review Focus 3).
    - `skips removed threads`: `.is("removed_at", null)` (Review Focus 2).
    - `skips declined events`
    - `returns NO_UNREAD and logs when a read errors`
    - `returns NO_UNREAD when signed out`
- [ ] **Step 2:** Run `npx vitest run src/lib/portal/seen`. Expected: FAIL, because the module isn't found.
- [ ] **Step 3:** Implement `sections.ts` and `load.ts` to the signatures above. Use `createPortalServerClient` and `DAY_MS` from `../calendar/zone`.
- [ ] **Step 4:** Run `npx vitest run src/lib/portal/seen`. Expected: PASS. Then run `npm test`: all green.
- [ ] **Step 5:** Commit with `git commit -m "feat(portal): unread and what's new reads"`.

### Task 3: Mark-seen actions and the `MarkSeen` client component

**Files:**
- Create: `src/lib/portal/seen/actions.ts` (`"use server"`)
- Create: `src/components/portal/seen/MarkSeen.tsx` (`"use client"`)
- Create: `src/components/portal/seen/MarkSeen.test.tsx`
- Modify: `src/app/portal/updates/page.tsx`, `src/app/portal/calendar/page.tsx`, `src/app/portal/forum/page.tsx`. Render `<MarkSeen section="…" />` once on each, inside the success branch only, never on an error state.

**Interfaces:**
- Consumes: `Section` and `SECTIONS` from Task 2, and `portal.mark_seen` from Task 1.
- Produces:
  - `export async function markSeen(section: Section): Promise<{ ok: boolean }>` and `export async function markAllSeen(): Promise<{ ok: boolean }>`. Both validate input with zod (`z.enum(SECTIONS)`), call `supabase.rpc("mark_seen", { p_sections })` on the `portal` schema the same way existing portal RPCs are called, log errors, and never throw.
  - `export const SEEN_EVENT = "portal:seen";` The `CustomEvent` detail is `{ sections: Section[] }`.
  - `MarkSeen({ section }: { section: Section })` calls `markSeen` once on mount. When it gets `ok`, it dispatches `new CustomEvent(SEEN_EVENT, { detail: { sections: [section] } })` on `window`. It renders `null`.

- [ ] **Step 1: Write the failing test** in `MarkSeen.test.tsx`, with the action mocked through `vi.mock`:
  - `marks its section once on mount and announces it`: `markSeen` is called once with `"forum"`, and a `portal:seen` listener receives `{ sections: ["forum"] }`.
  - `announces nothing when the action fails`
  - `doesn't mark twice under StrictMode`: wrap the component in `<StrictMode>` and expect `markSeen` to be called once. Guard it with a ref.
- [ ] **Step 2:** Run `npx vitest run src/components/portal/seen`. Expected: FAIL.
- [ ] **Step 3:** Implement the actions and the component, then add `<MarkSeen>` to the three pages.
- [ ] **Step 4:** Run `npx vitest run src/components/portal/seen`. Expected: PASS. Then run `npm test`: all green, including `preview-forms`, `theme-screens` and the page tests.
- [ ] **Step 5:** Commit with `git commit -m "feat(portal): mark a section seen when it opens"`.

### Task 4: Unread dots in the shell

**Files:**
- Modify: `src/lib/portal/shell/nav.ts`. Change `ShellViewer` to `{ admin: boolean; plans: boolean; unread: UnreadFlags }`. Add `export function hasUnread(key: NavKey, unread: UnreadFlags): boolean`, which is true only for `updates`, `calendar` and `forum` when their flag is set.
- Modify: `src/lib/portal/shell/nav.test.ts`
- Modify: `src/lib/portal/shell/load.ts`. Load `loadUnread()` in parallel inside `loadShellViewer`.
- Modify: `src/components/portal/PortalFrame.tsx`. Set `NONE.unread = NO_UNREAD`. Compare `unread` by value in the reset check. Listen for `SEEN_EVENT` and clear those flags in local state.
- Modify: `src/components/portal/PortalShell.tsx`. Add a `unread: UnreadFlags` prop, the dot on the item icon (sidebar and tab bar), the visually hidden ", new items" text, and the More button dot when `mobileTabs(items).more.some(i => hasUnread(i.key, unread))`.
- Modify: `src/components/portal/PortalShell.test.tsx`
- Modify: every `ShellViewer` literal the type checker flags, including preview fixtures.

**Interfaces:**
- Consumes: `UnreadFlags`, `NO_UNREAD` and `loadUnread` from Task 2, and `SEEN_EVENT` from Task 3.
- Produces: `PortalShell` accepts `unread`. `ShellViewer.unread` is available to anything that reads the viewer.

- [ ] **Step 1: Write the failing tests:**
  - `nav.test.ts`: `hasUnread is false for home, files, plans, directory and admin whatever the flags say`.
  - `PortalShell.test.tsx`:
    - `shows a dot and "Forum, new items" when forum is unread`: the link's accessible name contains "new items".
    - `shows no dot when nothing is unread`
    - `puts a dot on More when only Forum is unread on mobile`
  - In a PortalFrame test: `clears the forum dot when portal:seen arrives` (Review Focus 4). Render with `unread.forum = true`, dispatch the event inside `act`, and expect no "new items" text.
- [ ] **Step 2:** Run `npx vitest run src/lib/portal/shell src/components/portal/PortalShell.test.tsx`. Expected: FAIL.
- [ ] **Step 3:** Implement. The dot is `absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-gold ring-2` with a ring in the nav background colour, so it reads on navy and on white. There's no animation.
- [ ] **Step 4:** Run `npm test`. Expected: all green, including `tap-targets` and `ui`.
- [ ] **Step 5:** Commit with `git commit -m "feat(portal): unread dots on updates, calendar and forum"`.

### Task 5: "New since your last visit" card on Home

**Files:**
- Create: `src/components/portal/home/WhatsNew.tsx`
- Create: `src/components/portal/home/WhatsNew.test.tsx`
- Modify: `src/lib/portal/home/load.ts`. Add `whatsNew: { items: WhatsNewItem[]; more: number }` to the result, loaded with `loadWhatsNew()` in the existing `Promise.all`. A failure there never turns Home into `{ kind: "error" }`.
- Modify: `src/lib/portal/home/select.ts`. Add `whatsNew` to the `HomeData` type.
- Modify: `src/components/portal/home/HomeView.tsx`. Render `<WhatsNew>` directly under the greeting header, above the Announcements and Ministry updates cards.
- Modify: the `HomeView.test.tsx` fixtures and `src/app/portal/preview/**` home fixtures to include `whatsNew`.

**Interfaces:**
- Consumes: `WhatsNewItem` and `WHATS_NEW_LIMIT` from Task 2, and `markAllSeen` and `SEEN_EVENT` from Task 3.
- Produces: `WhatsNew({ items, more }: { items: WhatsNewItem[]; more: number })`.

- [ ] **Step 1: Write the failing tests** in `WhatsNew.test.tsx`:
  - `lists items with their section label and link`: an event item renders "Event", its title, and `href="/portal/calendar/<id>"`.
  - `shows "You're all caught up." and no button when empty`
  - `shows "and 4 more" when more is 4`
  - `formats today's time as "Today, 3:12 PM" and older dates as "December 12"`. Use a fixed `now` and Toronto time, and reuse the formatter from `src/lib/portal/home/select.ts` if one fits.
  - `Mark all as seen calls markAllSeen, then shows "You're all caught up." and announces all three sections`
- [ ] **Step 2:** Run `npx vitest run src/components/portal/home`. Expected: FAIL.
- [ ] **Step 3:** Implement it in the existing home card style: same card component, heading level and spacing as `PostsCard`. The section label uses the eyebrow style. The heading is "New since your last visit" and the button is "Mark all as seen".
- [ ] **Step 4:** Run `npm test`. Expected: all green.
- [ ] **Step 5:** Commit with `git commit -m "feat(portal): new since your last visit on home"`.

### Task 6: Verify on a preview deploy, Design Office, and hand over

**Files:**
- Modify: `kclc/LEDGER.md` (the Design Office stamp)

- [ ] **Step 1:** Run `npm run build`. Expected: exit 0.
- [ ] **Step 2:** Run the machine check for stranded words and overflow on Home and the nav at 375, 768 and 1440 widths (per `feedback_machine-check-stranded-words`).
- [ ] **Step 3:** Push the branch, which creates a Vercel Preview. Apply the migration to production **only after Dwayne approves the merge**. Until then, check the preview against the Preview Supabase setup, or with the dev preview fixtures if Preview shares the production database. Confirm which before pushing the migration.
- [ ] **Step 4:** Evidence pack: screenshots of the Home card (items, empty state, "and N more"), the sidebar with dots, the mobile tab bar and the More dot, plus keyboard focus on a dotted link.
- [ ] **Step 5:** Run the Design Office review from `corex-creative-council` with fresh reviewer subagents. Ship only on SHIP, then stamp `kclc/LEDGER.md`.
- [ ] **Step 6:** Run a whole-branch code review on the most capable model, then hand to Dwayne for merge approval. After the merge: run `supabase db push`, then `npm run gen:types`, and commit the regenerated types.
- [ ] **Step 7:** Live check after deploy. Sign in as a staff test account, confirm the forum dot shows for "The Word This Week" thread, open Forum, and confirm the dot clears without a reload.

### Task 7: Forum search (added December 14, 2026; runs after Task 5 and before Task 6)

Dwayne asked for search in the forum. Decisions (the spec for this task):
- One search box at the top of `/portal/forum`. It searches thread titles, thread bodies and replies, with English stemming ("worshipping" finds "worship"), using Postgres full-text search (`websearch_to_tsquery('english', …)`, so quotes and `-word` work).
- Results are the normal thread list, filtered to threads that match. Same order (pinned, then latest activity), same paging, same category tabs. Category and search combine.
- RLS decides what's searchable, exactly as the list does today: you only find threads you can already see. Removed replies never match.
- The query is 2 to 100 characters after trimming. Anything shorter or longer is ignored and shows the normal list.
- Copy: the field label is **Search the forum** (visually hidden, with a placeholder of the same text). Results heading: **Threads matching "<q>"**. If nothing matches: **No threads match "<q>".** plus a **Clear search** link back to the unfiltered list (category kept).

**Files:**
- Create: `supabase/migrations/20261216000200_portal_forum_search.sql`
- Create: `src/test/pg/forum-search.test.ts`
- Modify: `src/lib/portal/forum/load.ts` and `load.test.ts`
- Modify: `src/components/portal/forum/CategoryTabs.tsx` (`forumListHref` gains `q`) and its test
- Modify: `src/components/portal/forum/ForumScreen.tsx` and `ForumScreen.test.tsx`
- Modify: `src/app/portal/forum/page.tsx`
- Modify: `src/lib/portal/database.types.ts` (by hand, as in Task 1)

**Interfaces:**
- Produces:
  - Stored generated columns `forum_threads.search tsvector` (title weight A, body weight B) and `forum_replies.search tsvector` (body), each with a GIN index. They aren't selected by any list query.
  - `portal.search_forum(p_q text) returns setof uuid`, `security invoker`, `set search_path = ''`, granted to `authenticated` only. It returns the distinct thread ids whose title or body matches, or that have a non-removed reply that matches, capped at 500.
  - `export const SEARCH_MIN = 2; export const SEARCH_MAX = 100; export function normalizeQuery(raw: string): string | null` in `src/lib/portal/forum/load.ts` (or a small `search.ts` beside it).
  - `loadForumList({ category, page, q })`. When `q` is set, it calls `supabase.schema("portal").rpc("search_forum", { p_q: q })`, then filters the list with `.in("id", ids)`. If no ids match, it returns an empty page without running the list query. `ForumListPage` gains `q: string | null`.
  - `forumListHref(basePath, category, page = 1, q: string | null = null)`.
- User text never goes into a PostgREST filter string. It's passed only as the RPC argument.

- [ ] **Step 1: Write the failing tests:**
  - `forum-search.test.ts` (PGlite):
    - `finds a thread by a word in its body`
    - `finds a thread by a stemmed word in its title`
    - `finds a thread through a reply`
    - `a removed reply doesn't match`
    - `staff can't find a thread they can't see`: use whatever the forum select policy hides from staff, e.g. a removed thread.
    - `odd input doesn't error`: `'`, `"`, `-`, `a & b`, `%_`
  - `load.test.ts`:
    - `search passes the query only as the rpc argument and filters by the ids`
    - `no matches returns an empty page without querying threads`
    - `a one-letter query is ignored`
  - `CategoryTabs.test.tsx`: `forumListHref keeps q with category and page`.
  - `ForumScreen.test.tsx`:
    - `shows the search box with its label and the current query`
    - `shows "No threads match" and Clear search when empty`
    - `category tabs and paging keep the query`
- [ ] **Step 2:** Run the new tests. Expected: FAIL.
- [ ] **Step 3:** Implement. The search form is a plain `GET` form to `/portal/forum` with `q` and a hidden `category`, so it works without JavaScript. Input and button are at least 44px tall. Use the existing input styles from `ThreadForm`.
- [ ] **Step 4:** Run `npm test`. Expected: all green.
- [ ] **Step 5:** Commit with `git commit -m "feat(portal): search the forum"`.

### Task 8: Portal search from the Home card (added December 14, 2026; runs after Task 7 and before Task 6)

Dwayne chose whole-portal search, started from the "New since your last visit" card. Decisions (the spec for this task):
- The card gets a search box at its top. It shows whether or not there are new items, including "You're all caught up." It's a plain `GET` form to a new page, `/portal/search?q=…`, so it works without JavaScript.
- `/portal/search` shows three groups in this order: **Updates**, **Events**, **Forum**. Each has up to 10 results, best match first, then newest. Each result shows the title, the section label and a date: posted date for updates and threads, event date for events. It links where the What's New card links (`hrefFor` from Task 2).
- Under Forum, if there may be more, a **See all forum results** link goes to `/portal/forum?q=…` (Task 7).
- What's searched: update title and body, event title and notes, and thread title, body and replies (Task 7's rule). Declined events, removed threads and removed replies never match. RLS decides everything else, so leadership-only events stay hidden from staff.
- Copy:
  - field label **Search the portal** (visually hidden), with a placeholder of the same text
  - page heading **Results for "<q>"**
  - an empty group is left out
  - nothing at all reads **Nothing matches "<q>".**
  - a query outside 2 to 100 characters shows **Type at least 2 characters.** and runs no search
- The search page is in the portal shell like the other sections. It doesn't mark anything seen.

**Files:**
- Create: `supabase/migrations/20261216000300_portal_search.sql`
- Create: `src/test/pg/portal-search.test.ts`
- Create: `src/lib/portal/search/load.ts` (`server-only`) and `load.test.ts`
- Create: `src/app/portal/search/page.tsx`
- Create: `src/components/portal/search/SearchResults.tsx` and its test
- Create: `src/components/portal/search/SearchBox.tsx` (the shared form, also used by Task 7's forum box if that's a clean swap; don't restructure Task 7 otherwise)
- Modify: `src/components/portal/home/WhatsNew.tsx` and its test (add the box)
- Modify: `src/lib/portal/database.types.ts`

**Interfaces:**
- Consumes: `Section` and `hrefFor` from Task 2. `normalizeQuery`, `SEARCH_MIN`, `SEARCH_MAX`, `forum_threads.search`, `forum_replies.search` and `forumListHref(…, q)` from Task 7.
- Produces:
  - Stored generated `search tsvector` columns on `posts` (title A, body B) and `events` (title A, notes B), each with a GIN index.
  - `portal.search_portal(p_q text, p_per_section int default 10) returns table (section public.portal_section, id uuid, title text, at timestamptz, rank real)`. It's `security invoker`, `set search_path = ''`, granted to `authenticated` only, and uses `websearch_to_tsquery('english', p_q)`. Each section returns up to `p_per_section + 1` rows, so the app can tell whether there's more. The forum rows follow the same matching rule as `portal.search_forum`.
  - `export type SearchHit = { section: Section; id: string; title: string; at: Date; href: string }`
  - `export async function searchPortal(q: string): Promise<{ kind: "ok"; groups: Record<Section, { hits: SearchHit[]; more: boolean }> } | { kind: "too_short" } | { kind: "error" } | { kind: "signed_out" }>`
- User text goes only into the RPC argument, never into a PostgREST filter string.

- [ ] **Step 1: Write the failing tests:**
  - `portal-search.test.ts` (PGlite):
    - `finds an update by body text`
    - `finds an event by its notes`
    - `finds a thread through a reply`
    - `staff can't find a leadership-only event; leadership can`
    - `declined events and removed threads don't match`
    - `caps each section and signals more`
    - `odd input doesn't error`
  - `load.test.ts`:
    - `passes the query only as the rpc argument`
    - `a one-letter query is too_short and calls nothing`
    - `an rpc error is logged and returns error`
  - `SearchResults.test.tsx`:
    - `groups in Updates, Events, Forum order`
    - `leaves out empty groups`
    - `shows "Nothing matches" when all are empty`
    - `shows See all forum results only when forum has more`
  - `WhatsNew.test.tsx`: `shows the search box when there are items and when caught up`.
- [ ] **Step 2:** Run the new tests. Expected: FAIL.
- [ ] **Step 3:** Implement. The search page error state reads "We couldn't search right now. Please try again." Tap targets are at least 44px. The page has no animation.
- [ ] **Step 4:** Run `npm test`. Expected: all green, including `tap-targets`, `ui` and `theme-screens`.
- [ ] **Step 5:** Commit with `git commit -m "feat(portal): search the portal from home"`.
