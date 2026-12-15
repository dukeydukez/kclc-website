# "Online now" for admins Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins and super admins see which approved staff have the portal open (green dots in the Directory, an "Online now" row on Home); staff can opt out in Account.

**Architecture:** One Supabase Realtime Presence channel, `portal:online`, private, joined once per tab from `PortalFrame` (the client frame every portal page renders in). RLS on `realtime.messages` lets every approved, MFA-satisfied person announce themselves and lets only `portal.can_administer()` read presence. A React context hands the set of online profile ids to the Directory and Home; for non-admins it is always `null`.

**Tech Stack:** Next.js 16 App Router, React 19, @supabase/supabase-js 2.120.0 + @supabase/ssr 0.12.7, Postgres RLS, PGlite SQL tests (`src/test/pg`), Vitest + jsdom, Tailwind 4 tokens in `src/app/globals.css`.

**Spec:** docs/superpowers/specs/2026-12-14-portal-online-now-design.md
**Research:** docs/research/2026-12-14-supabase-realtime-presence.md (read the policy table before Task 1)

## Global Constraints

- Channel topic exactly `portal:online`; `config: { private: true, presence: { key: <profile id> } }`.
- Presence payload carries no names, emails or photos: `{ at: <epoch ms> }` only.
- Nobody gets broadcast write. Staff: broadcast read + presence write. Admins (`portal.can_administer()`): also presence read.
- Every policy also requires `portal.is_approved()` and `portal.mfa_satisfied()`, `to authenticated`, `realtime.topic() = 'portal:online'`.
- `profiles.show_online boolean not null default true`; only the owner can change it, never an admin.
- Opted-out people never call `track()`. Untrack after 10 minutes with the tab hidden (`HIDDEN_UNTRACK_MS = 600_000`); track again when visible.
- The viewer is never shown as online to themselves (excluded from the Directory dots and the Home row).
- Copy, verbatim (curly apostrophes, Canadian English, no em dashes):
  - Account switch label: `Show me as online`
  - Account help: `Admins see a green dot when you have the portal open.`
  - Home row heading: `Online now`
  - Screen-reader text beside a dot: `Online`
- Colours from KCLC tokens only. Add `--color-online: #1F7A3D;` to `src/app/globals.css` (Design Office checks it); no Tailwind default greens.
- No `console.log`; client failures fail quiet (no dots), never throw into the page.
- Release order: `supabase db push` first, then main. `gen:types` drops hand-edits; hand-edit `database.types.ts` for `show_online` instead (see release notes in `docs/portal/LAUNCH-CHECKLIST.md`).
- Every staff-visible feature adds a `CHANGES` entry in the same commit (Task 5).

## Review Focus

1. Switching "Show me as online" off in an open tab: the person disappears for admins straight away (the tab untracks), not on next load. Test in Task 3.
2. Same person on phone and laptop, one closes: still shown once, still online. Test in Task 2 (`onlineIds` dedupes by key and drops empty keys).
3. A non-admin's browser receives presence state anyway (a policy slip): the UI still shows nothing because the context is `null` unless `canSee`. Test in Task 2.
4. Realtime fails to connect (`CHANNEL_ERROR`, `TIMED_OUT`): no dots, no crash, no retry loop of our own. Test in Task 2.
5. Pending or offboarded account with a still-valid session tries to announce itself: refused by RLS. Test in Task 1.

---

### Task 1: Database: `show_online` column and Realtime policies

**Files:**
- Create: `supabase/migrations/20261219000100_portal_online_presence.sql`
- Modify: `src/test/pg/stubs.sql` (append a `realtime` stub)
- Modify: `src/lib/portal/database.types.ts` (hand-add `show_online: boolean` to profiles Row, `show_online?: boolean` to Insert and Update)
- Test: `src/test/pg/online-presence.test.ts`

**Interfaces:**
- Produces: column `public.profiles.show_online`; topic `portal:online` policies.

- [ ] **Step 1: Stub Realtime in `stubs.sql`** (test-only, mirrors hosted Supabase):
  `create schema realtime;` grant usage to anon/authenticated/service_role; `create table realtime.messages (id bigserial primary key, topic text not null, extension text not null, event text, payload jsonb, private boolean default true, inserted_at timestamptz not null default now()); alter table realtime.messages enable row level security; grant select, insert on realtime.messages to authenticated;` and `create function realtime.topic() returns text language sql stable as $$ select nullif(current_setting('realtime.topic', true), '') $$;` granted to authenticated.

- [ ] **Step 2: Write the failing tests** in `online-presence.test.ts`, using the `person()` helper pattern from `section-visits.test.ts` and `asUser`. Set the topic inside the user transaction with `select set_config('realtime.topic', 'portal:online', true)`. Helpers: `canRead(q, ext)` = `select count(*) from realtime.messages where extension = $1` after a service-role insert of one row per extension on the topic; `canWrite(q, ext)` = insert succeeds vs SQLSTATE `42501`.
  - `staff can announce presence but not read it`: approved staff → presence insert OK, presence select 0 rows.
  - `staff can read broadcast so the join succeeds, but never send it`: broadcast select 1 row, broadcast insert `42501`.
  - `admin and super admin can read presence` (MFA satisfied: aal2 claims, or `mfaFrom` in the future): presence select 1 row each.
  - `admin past the MFA date without aal2 cannot read or announce`.
  - `pending and offboarded accounts can do nothing`: status `pending` / `offboarded` (use the real enum value from `identity` migration) → 0 rows, inserts `42501`.
  - `another topic is closed`: topic `portal:other` → 0 rows, insert `42501`.
  - `show_online defaults to true and the owner can turn it off`.
  - `an admin cannot change someone else's show_online`: SQLSTATE `42501`.

- [ ] **Step 3: Run to see them fail**
  Run: `npx vitest run src/test/pg/online-presence.test.ts`
  Expected: FAIL (column and policies missing).

- [ ] **Step 4: Write the migration.**
  1. `alter table public.profiles add column show_online boolean not null default true; grant select (show_online) on public.profiles to authenticated;`
  2. `create or replace function portal.guard_profile_update()`: copy the newest body (`grep -ln "function portal.guard_profile_update" supabase/migrations/* | sort | tail -1`) unchanged, adding before `return new`: if `new.show_online is distinct from old.show_online and new.id is distinct from (select auth.uid())` raise `'only you can change whether you show as online'` errcode `42501`.
  3. Three policies on `realtime.messages`, named `portal_online_broadcast_read`, `portal_online_presence_write`, `portal_online_presence_read`; select/insert per the Global Constraints table. Common predicate: `(select realtime.topic()) = 'portal:online' and portal.is_approved() and portal.mfa_satisfied()`. Presence read adds `and portal.can_administer()`.

- [ ] **Step 5: Run the tests, then the whole pg suite**
  Run: `npx vitest run src/test/pg`
  Expected: all PASS.

- [ ] **Step 6: Hand-edit `database.types.ts`, run `npx tsc --noEmit`, commit**
  `git commit -m "feat(portal): online presence policies and show_online setting"`

---

### Task 2: Presence client: shell data, hook and context

**Files:**
- Create: `src/lib/portal/online/presence.ts` (pure helpers), `src/lib/portal/online/useOnlinePresence.ts` (hook), `src/components/portal/online/OnlineContext.tsx` (provider + `useOnline`)
- Modify: `src/lib/portal/shell/nav.ts` (`ShellViewer`), `src/lib/portal/shell/load.ts`, `src/lib/portal/shell/actions.ts` (`shellAccess` returns the same new field), `src/components/portal/PortalFrame.tsx` (wrap children in the provider; `NONE` gets `me: null`)
- Test: `src/lib/portal/online/presence.test.ts`, `src/lib/portal/online/useOnlinePresence.test.tsx`

**Interfaces:**
- Produces:
  - `ShellViewer = { admin: boolean; plans: boolean; unread: UnreadFlags; me: { id: string; showOnline: boolean } | null }` (`me` null when signed out or on failure).
  - `ONLINE_TOPIC = "portal:online"`, `HIDDEN_UNTRACK_MS = 600_000` in `presence.ts`.
  - `onlineIds(state: Record<string, unknown[]>, selfId: string): ReadonlySet<string>` (keys with at least one entry, minus self).
  - `useOnlinePresence(opts: { me: { id: string; showOnline: boolean } | null; canSee: boolean; client?: SupabaseClient }): ReadonlySet<string> | null`
  - `<OnlineProvider me canSee>` and `useOnline(): ReadonlySet<string> | null` (null = don't render anything online-related).
  - Window event `ONLINE_PREF_EVENT = "portal:online-pref"` with `CustomEvent<{ showOnline: boolean }>`; the hook tracks or untracks on it (Task 3 dispatches it).

- [ ] **Step 1: Failing tests for `presence.ts`**
  - `onlineIds({a:[{}], b:[{},{}], c:[]}, "a")` equals `new Set(["b"])`.
  - `onlineIds({}, "a").size === 0`.

- [ ] **Step 2: Failing hook tests** with a fake channel object (`on`, `subscribe(cb)`, `track`, `untrack`, `presenceState`) and fake client (`channel(topic, opts)`, `removeChannel`); use fake timers and `document.visibilityState` overrides.
  - `joins portal:online privately keyed by the profile id`: asserts `channel` called with `"portal:online"` and `{ config: { private: true, presence: { key: "me" } } }`.
  - `tracks once subscribed when showOnline is true`; `never tracks when showOnline is false`.
  - `returns null for non-admins even when presence state arrives` (canSee false, fire sync with others present).
  - `returns online ids for admins on sync, excluding self`.
  - `untracks after 10 minutes hidden and tracks again when visible` (advance 599_999 → no untrack; +1 → untrack; visible → track).
  - `untracks immediately when the preference event turns it off, tracks when on`.
  - `stays quiet on CHANNEL_ERROR and TIMED_OUT`: returns empty set (admin) or null, no throw.
  - `does nothing when me is null`: no `channel` call.
  - `removes the channel on unmount`.

- [ ] **Step 3: Run to see them fail**
  Run: `npx vitest run src/lib/portal/online`
  Expected: FAIL.

- [ ] **Step 4: Implement.** In `shell/load.ts` add `loadMe()` using the existing session caller (`calendarCaller()` gives `uid` and `supabase`): select `show_online` from `profiles` for `uid`; fail closed to `null` with `logPortalFailure("shell me", err)`. The hook uses `createPortalBrowserClient()` by default and sets the realtime auth from the current session before subscribing (`await client.realtime.setAuth()` per supabase-js 2.x; check Context7 if the signature differs). `PortalFrame` passes `viewer.me` and `canSee={viewer.admin}`.

- [ ] **Step 5: Run tests, `npx tsc --noEmit`, existing shell tests**
  Run: `npx vitest run src/lib/portal src/components/portal/PortalShell.test.tsx`
  Expected: PASS.

- [ ] **Step 6: Commit** `feat(portal): online presence hook and shell wiring`

---

### Task 3: Account switch

**Files:**
- Modify: `src/lib/portal/account/actions.ts` (add `setShowOnline`), `src/lib/portal/account/load.ts` (include `showOnline` in the account view), `src/components/portal/account/AccountScreen.tsx`
- Create: `src/components/portal/account/ShowOnlineSwitch.tsx`
- Test: `src/lib/portal/account/actions.test.ts` (extend), `src/components/portal/account/ShowOnlineSwitch.test.tsx`

**Interfaces:**
- Consumes: `ONLINE_PREF_EVENT` from Task 2.
- Produces: `setShowOnline(on: boolean): Promise<ActionResult>` (same `ActionResult` as `updateProfile`; validate with `z.boolean()`; updates only the caller's row).

- [ ] **Step 1: Failing tests**
  - Action: `rejects a non-boolean`; `updates show_online for the signed-in user only` (mock as the existing actions tests do).
  - Switch: renders a `role="switch"` with accessible name `Show me as online`, `aria-checked` from props, help text exactly `Admins see a green dot when you have the portal open.`; clicking calls the action with the flipped value, then dispatches `ONLINE_PREF_EVENT` with `{ showOnline }`; on `{ ok: false }` it restores the old state and shows the error in a `role="alert"`. Tap target at least 44×44.

- [ ] **Step 2: Run to see them fail.** `npx vitest run src/lib/portal/account src/components/portal/account`

- [ ] **Step 3: Implement.** Place the switch in `AccountScreen` as its own section after the profile form, styled like existing Account sections (navy on/off track, no new colours besides tokens).

- [ ] **Step 4: Run tests and `npx tsc --noEmit`.** Expected: PASS.

- [ ] **Step 5: Commit** `feat(portal): show me as online switch in Account`

---

### Task 4: Directory dots and Home "Online now" row

**Files:**
- Modify: `src/app/globals.css` (`--color-online`), `src/components/portal/Avatar.tsx` (optional `online?: boolean`), `src/components/portal/directory/DirectoryScreen.tsx`, `src/components/portal/home/HomeView.tsx`
- Create: `src/components/portal/home/OnlineNow.tsx`
- Test: `src/components/portal/Avatar.test.tsx`, `src/components/portal/directory/DirectoryScreen.test.tsx`, `src/components/portal/home/OnlineNow.test.tsx`
- Modify: the preview routes under `src/app/portal/preview/` that render Directory and Home: add `?online=a,b` to fake the context (dev only, same pattern as `?unread=`), for screenshots.

**Interfaces:**
- Consumes: `useOnline()` from Task 2; Home needs names and avatar links for online ids, so `OnlineNow` takes `people: { id: string; name: string; avatarSrc: string | null }[]` from the Home loader (add a light directory list to `loadHome` only when the viewer can administer; empty array otherwise).

- [ ] **Step 1: Failing tests**
  - Avatar: `online` renders a dot (`bg-online`, white ring) and visually hidden text `Online`; no dot when false or omitted.
  - Directory: with context `new Set(["b"])` only card `b` shows `Online`; with context `null` no card shows it.
  - OnlineNow: `null` context renders nothing; empty set renders nothing; 8 online renders 6 faces + `+2`; heading `Online now`; each face links to `/portal/directory#person-<id>` (use the Directory's existing card anchor; add `id="person-<id>"` to cards if absent); viewer excluded (comes from Task 2).

- [ ] **Step 2: Run to see them fail.**

- [ ] **Step 3: Implement.** Dot: 12px on `md`/`lg`, 10px on `sm`, bottom-right, `ring-2 ring-white`. Home row sits directly under the welcome, above the existing cards.

- [ ] **Step 4: Run** `npx vitest run src/components/portal` and `npx tsc --noEmit`. Expected: PASS.

- [ ] **Step 5: Commit** `feat(portal): online dots and Online now row for admins`

---

### Task 5: What's new entry, launch checklist, release notes

**Files:**
- Modify: `src/lib/portal/changes/entries.ts` (new first entry), `docs/portal/LAUNCH-CHECKLIST.md`
- Test: existing `src/lib/portal/changes` tests (no-future-date test covers the new entry)

- [ ] **Step 1: Add the entry** with `at` set to the actual commit time (America/Toronto offset), `href: "/portal/account"`, no `asked` flag. Title: `Choose whether you show as online`. Body: `Admins can now see who has the portal open. If you’d rather not show, turn off Show me as online in Account.`

- [ ] **Step 2: Checklist additions** under this release:
  - Supabase dashboard: Realtime "Allow public access" OFF (Dwayne approves).
  - After release, sign in as a non-admin on a second browser: DevTools > Network > WS shows no `presence_state` frame on `realtime:portal:online`; an admin sees that person's dot.
  - Check the Supabase plan's concurrent Realtime connection limit.

- [ ] **Step 3: Run the full suite, build, lint the touched files**
  Run: `npx vitest run && npx tsc --noEmit && npx next build --webpack`
  Expected: all pass (repo-wide lint has 20 old errors in `src/components/announcements/*`; touched files must be clean: `npx eslint <files>`).

- [ ] **Step 4: Commit** `feat(portal): what's new entry for online status`

## After the tasks (controller, not implementers)
Design Office review (Murray head + canon + screen-motion) on the preview screenshots: Directory with dots, Home row, Account switch, phone and desktop, contrast of `--color-online` against white and the avatar colours. Then the final whole-branch review, then ask Dwayne for: the DB push, the dashboard setting, and the merge.
