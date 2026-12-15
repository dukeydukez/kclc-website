# Ministry plans written in the portal (Part 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ministry teams write their 2027 plan in the portal (Patrick's 10 sections), leads submit it as Initial then Revised, reviewers comment per section and log offline notes, and only a plan approver marks it Final; admins set the three planning dates. Part 1 of the spec, live by December 31, 2026.

**Architecture:** The plan's answers live in one `jsonb` document on `ministry_plans`, written only through SECURITY DEFINER RPCs (save draft with an optimistic revision, submit, finalize, reopen) that enforce who and when. Each submit copies the document into an append-only `plan_snapshots` row. Comments live in `plan_comments` with RLS. The question set, the content zod schema, branching and the "ready to submit" check live in TypeScript (`src/lib/portal/plans/`), generated from Patrick's template, and drive both the editor and the reader.

**Tech Stack:** Next.js 16 App Router (server components + server actions), React 19, @supabase/supabase-js 2.120.0 + @supabase/ssr, Postgres RLS, PGlite SQL tests (`src/test/pg`), Vitest + jsdom + Testing Library, zod 4, Tailwind 4 tokens in `src/app/globals.css`.

**Spec:** docs/superpowers/specs/2026-12-15-portal-ministry-plans-design.md
**Question source:** docs/portal/plans/2027-planning-template.md (Patrick's template, verbatim)

## Global Constraints

- Part 1 only (spec §13 item 1). Not in this plan: side by side, budget totals across ministries, "changed since last round", print/export, digest entries.
- Who writes: any approved member of a ministry whose `writes_plan` is true may save the draft; only that ministry's lead (`portal.is_lead`) submits. (Spec §12 supersedes the "team members see nothing" line in §8.)
- Who reviews: `portal.is_leadership()` or `portal.can_approve_plans()`, and **not** a member of that ministry (nobody reviews their own group's plan).
- Who finalizes and reopens: `portal.can_approve_plans()` only, and not a member of that ministry. Final is set from the latest snapshot, never a draft. Leads can never set Final.
- `profiles.approves_plans` can be turned on only by `portal.can_administer()`, and only for a profile whose `church_role` is `leadership`, `admin` or `super_admin` (they carry two-factor).
- Plan visibility (plan, snapshots, comments): leadership, approvers, and approved members of that ministry. Nobody else.
- A Final plan is read-only to everyone (no saves, no comments) until an approver reopens it with a reason.
- Every state change is audited in `public.audit_log`: `plan.submit`, `plan.final`, `plan.reopen`, `plan.dates`, `plan.approver`, `ministry.writes_plan`.
- Every new table: RLS on, the restrictive `portal.mfa_satisfied()` gate, `revoke all` then explicit grants; every definer function `set search_path = ''` and revoked from public/anon before granting.
- Plan dates: one row; Initial due seeded to `2027-01-11` (Patrick, Dec 14, 2026); Revised due and Board sign-off null.
- Content document: `content_version` 1; draft save refused above 200,000 bytes (`octet_length(content::text)`).
- Questions, labels, choices and branch rules come verbatim from `docs/portal/plans/2027-planning-template.md`, except the decisions below:
  - Q1 (ministry) and Q2 (other name) are not asked: the plan belongs to its ministry.
  - Q8 (stage) is not asked: submitting sets it.
  - Q83 (submission date) is not asked: it's stamped at submit.
  - Q56–Q58: budget lines (item, month 1–12 or blank, short note, cost in dollars, funding source from Patrick's Q58 list); the total is computed.
  - Q61: replaced by event cards with Patrick's 13 companion-form fields; on a card, only the name and date are required.
  - Review frequency choices (Q69, Q72, Q75), a builder's ruling since Patrick gives none: `Weekly`, `Monthly`, `Quarterly`, `Twice a year`, `Yearly`.
- Submit requires exactly Patrick's "Yes" questions, plus "Conditional" ones when their branch applies.
- Answers hidden by a branch are dropped from the snapshot at submit (kept in the draft).
- Copy rules: Canadian English, no em dashes, curly apostrophes (’) in all UI strings, KCLC colour tokens only, no `transition-all`, no `console.log` (use `src/lib/portal/log.ts`).
- Copy, verbatim:
  - Board heading: `2027 ministry plans`
  - Dates not set: `Dates to come from Operations`
  - Date line: `Initial plans due {Month D, YYYY}` / `Revised plans due …` / `Board sign-off {Month D, YYYY}`
  - Budget note (above the budget lines): `Listing a cost here doesn’t mean it’s approved.`
  - Save state: `Saving…` / `Saved` / `Not saved. Check your connection; your text is kept on this device.`
  - Conflict: `Someone else changed this plan since you opened it. Your text is kept on this device. Reload to see their changes.`
  - Submit buttons: `Submit Initial plan` / `Submit Revised plan`
  - Missing list heading: `Still to answer before you submit`
  - Lead-only submit hint (members): `Your ministry lead submits the plan.`
  - Restore offer: `Restore what you typed on this device?` with buttons `Restore` and `Discard`
  - Round and state labels: `Not started`, `Initial`, `Revised`, `Final` · `Draft`, `With reviewers`, `Revising`
  - Final button: `Mark Final`; confirm text: `The Board and the pastor have agreed this plan. Mark it Final? It will be locked.`
  - Locked banner: `This plan is Final. Ask the pastor if it needs to change.`
  - Reopen: button `Reopen plan`, field label `Why is it being reopened?`
  - Offline note button: `Add an offline note`; marker `Discussed offline`
  - Comment count: `{n} open comment(s)`
  - Approver switch label (Admin, person): `Can approve plans`; help `Can mark a ministry plan Final after the Board decides. Leadership and admins only.`
  - Ministry switch label (Admin, ministry): `Writes a 2027 plan`
- Every staff-visible feature adds a `CHANGES` entry in `src/lib/portal/changes/entries.ts` in the same commit (Task 8).
- Release: Design Office SHIP on every new screen, then Dwayne approves `supabase db push`, then main. `gen:types` drops hand-edits; hand-edit `src/lib/portal/database.types.ts` and `database.aliases.ts` (see the release notes in `docs/portal/LAUNCH-CHECKLIST.md`).

## Review Focus

1. **The same draft is open in two tabs, or two people on the team edit at once.** The second save gets the conflict message, and none of the typed text is lost (it stays in localStorage and in the open form). Tests in Task 1 (revision mismatch → `40001`) and Task 6 (conflict keeps the local copy).
2. **A session expires mid-typing, or the laptop closes before autosave.** On reopening the plan, the unsaved local copy is offered back ("Restore what you typed on this device?"). Test in Task 6.
3. **A lead edits after submitting.** Reviewers keep reading the submitted snapshot, the board shows `Initial · Revising`, and Mark Final still uses the snapshot. Tests in Task 1 and Task 4.
4. **A branch is switched off after it's filled** (spending Yes → No, events Yes → No). Those answers aren't required and are dropped from the submitted snapshot, but stay in the draft in case the lead switches back. Test in Task 3.
5. **Money typed the way people type it** (`$1,200.50`, `1200`, `1 200`, `12.5`). It parses to whole cents. Negative numbers, letters and amounts over $10,000,000 are refused with `Enter an amount in dollars, like 1,200.` Test in Task 3.

---

### Task 1: Database: plan document, approvers, dates, snapshots and RPCs

**Files:**
- Create: `supabase/migrations/20261220000100_portal_plan_documents.sql`
- Modify: `src/lib/portal/database.types.ts`, `src/lib/portal/database.aliases.ts` (hand-add the columns, tables, enum and functions below)
- Test: `src/test/pg/plan-documents.test.ts` (keep `src/test/pg/plans.test.ts` passing; delete only the cases that assert a lead can set Final or update the row directly, and say so in the commit)

**Interfaces:**
- Produces (SQL):
  - enum `public.plan_review_state as ('draft','with_reviewers','revising')`
  - `public.ministries.writes_plan boolean not null default true`; the migration sets it false for the existing rows named `Pastor` and `Presbytery`
  - `public.profiles.approves_plans boolean not null default false`
  - `public.ministry_plans` adds:
    - `review_state plan_review_state not null default 'draft'`
    - `content jsonb not null default '{}'`
    - `content_version int not null default 1`
    - `revision int not null default 0`
    - `draft_saved_at timestamptz`
    - `draft_saved_by uuid references profiles on delete set null`
    - `submitted_at timestamptz`
    - `finalized_at timestamptz`
    - `finalized_by uuid references profiles on delete set null`
  - `public.plan_snapshots`:
    - `id uuid pk default gen_random_uuid()`
    - `ministry_id uuid not null references ministries on delete cascade`
    - `number int not null`
    - `round plan_status not null check (round in ('initial','revised'))`
    - `content jsonb not null`
    - `content_version int not null`
    - `submitted_by uuid references profiles on delete set null`
    - `submitted_at timestamptz not null default now()`
    - `unique (ministry_id, number)`
  - `public.plan_dates`:
    - `id boolean primary key default true check (id)`
    - `initial_due date`, `revised_due date`, `board_signoff date`
    - `updated_by uuid`, `updated_at timestamptz`
    - seeded with one row, `initial_due = '2027-01-11'`
  - `portal.can_approve_plans() returns boolean`: approved, `approves_plans`, role in leadership/admin/super_admin
  - `portal.can_review_plan(ministry uuid) returns boolean`: `(is_leadership() or can_approve_plans()) and not is_member(ministry)`
  - RPCs (definer), each returning what it says:
    - `portal.save_plan_draft(p_ministry uuid, p_content jsonb, p_revision int) returns int`: the new revision
    - `portal.submit_plan(p_ministry uuid, p_revision int, p_content jsonb) returns uuid`: the snapshot id; the snapshot stores `p_content` (the draft minus branch-hidden answers), the draft is unchanged; refused while `review_state = 'with_reviewers'` (`55000 plan is not changed`)
    - `portal.finalize_plan(p_ministry uuid, p_snapshot uuid) returns void`
    - `portal.reopen_plan(p_ministry uuid, p_reason text) returns void`
    - `portal.set_plan_dates(p_initial date, p_revised date, p_board date) returns void`
    - `portal.set_plan_approver(p_profile uuid, p_on boolean) returns void`
    - `portal.set_ministry_writes_plan(p_ministry uuid, p_on boolean) returns void`
  - Error contract: `42501` for not allowed (message `you cannot change this plan`), `40001` for a stale revision (message `plan changed elsewhere`), `55000` for wrong state (messages `plan is final`, `plan is not submitted`, `snapshot is not the latest`, `ministry does not write a plan`), `22001` for content over 200,000 bytes (message `plan is too large`), `22023` for a reopen reason outside 1–500 chars or an approver target without the role (message `invalid argument`).

- [ ] **Step 1: Write the failing tests** in `plan-documents.test.ts`, with the `person()`/`asUser` pattern from `section-visits.test.ts` plus a helper that adds ministry membership (`role` `lead` or `member`). Cases:
  - `member saves a draft and the revision goes up`: save at revision 0 returns 1, `content` is stored, and `draft_saved_by` is the member.
  - `a stale revision is refused with 40001`, and the content is unchanged.
  - `staff outside the ministry can neither read nor save the plan`: select returns 0 rows; save gives `42501`.
  - `saving is refused when the ministry does not write a plan (55000) and when the plan is Final (55000)`
  - `content over 200,000 bytes is refused with 22001`
  - `only a lead submits`:
    - a member gets `42501`;
    - the lead's first submit makes snapshot 1, round `initial`, status `initial`, review state `with_reviewers`, and audits `plan.submit`;
    - a second submit after a save makes snapshot 2, round `revised`.
  - `saving after submit moves review_state to revising and leaves the snapshot untouched`
  - `finalize`:
    - leadership without `approves_plans` gets `42501`;
    - an approver who is a member of that ministry gets `42501`;
    - an approver with an old snapshot id gets `55000`;
    - an approver with the latest snapshot sets status `final`, `finalized_by`, and audits `plan.final`.
  - `a lead can never set Final`: direct `update ministry_plans` gives `42501` (no update grant) and there is no RPC path.
  - `reopen`: approver only; the reason must be 1–500 chars; status goes back to the latest snapshot's round and review state to `revising`; audits `plan.reopen` with the reason.
  - `set_plan_approver`:
    - `can_administer()` only;
    - a target with role `staff` gets `22023`;
    - audits `plan.approver`.
  - `set_ministry_writes_plan`: admin only; audits `ministry.writes_plan`.
  - `set_plan_dates`: leadership or admin; staff gets `42501`; audits `plan.dates`; Initial due is seeded to `2027-01-11`.
  - `Pastor and Presbytery rows are seeded writes_plan = false`
  - `snapshots are readable by the ministry's members and reviewers, and never writable by authenticated`

- [ ] **Step 2: Run them to confirm they fail.** Run `npx vitest run src/test/pg/plan-documents.test.ts`. Expected: FAIL (column `review_state` does not exist, or similar).

- [ ] **Step 3: Write the migration.** It does five things:
  1. Drops policy `ministry_plans_update` and revokes `update` on `ministry_plans` from authenticated.
  2. Replaces `ministry_plans_select` with `is_leadership() or can_approve_plans() or is_member(ministry_id)`.
  3. Adds `plan_snapshots` (select only, same rule) and `plan_dates` (select for any approved user; writes through the RPC only).
  4. Adds the RPCs with the checks and error codes above.
  5. Adds the audits from Global Constraints.

  Inside each RPC, lock the plan row with `select … for update` before comparing the revision. Keep `portal.can_set_plan_status` and the old guard so earlier migrations still apply, but nothing grants a path to them.

- [ ] **Step 4: Run the tests to confirm they pass.** Run `npx vitest run src/test/pg/`. Expected: PASS, the whole pg folder included.

- [ ] **Step 5: Hand-edit the types and run tsc.** `npx tsc --noEmit` must exit 0.

- [ ] **Step 6: Commit.** `feat(portal): plan documents, snapshots, approvers and plan dates in the database`

### Task 2: Database: plan comments

**Files:**
- Create: `supabase/migrations/20261220000200_portal_plan_comments.sql`
- Modify: `src/lib/portal/database.types.ts`, `database.aliases.ts`
- Test: `src/test/pg/plan-comments.test.ts`

**Interfaces:**
- Consumes: `portal.can_review_plan`, `portal.can_approve_plans` and `ministry_plans.status` from Task 1.
- Produces:
  - enum `public.plan_comment_kind as ('comment','offline_note')`
  - table `public.plan_comments`:
    - `id uuid pk`
    - `ministry_id uuid not null references ministries on delete cascade`
    - `section smallint not null check (section between 0 and 10)` (0 means the whole plan)
    - `parent_id uuid references plan_comments on delete cascade`
    - `snapshot_id uuid references plan_snapshots on delete set null`
    - `kind plan_comment_kind not null default 'comment'`
    - `discussed_on date`
    - `body text not null check (char_length(body) between 1 and 4000)`
    - `author_id uuid not null default auth.uid() references profiles`
    - `created_at timestamptz not null default now()`
    - `resolved_at timestamptz`, `resolved_by uuid`
  - RPC `portal.resolve_plan_comment(p_comment uuid, p_resolved boolean) returns void`

- [ ] **Step 1: Write the failing tests:**
  - `a reviewer comments on a section; a member of the ministry replies; outside staff can neither read nor write`
  - `a reply to a reply is refused (23514, message "replies go one level deep")`
  - `a reply's ministry and section must match its parent (23514)`
  - `only reviewers write offline notes, and an offline note needs discussed_on (23514)`
  - `no comments on a Final plan (55000 "plan is final")`
  - `the ministry's lead or the comment's author resolves and unresolves; anyone else gets 42501`
  - `author_id cannot be set to someone else (42501)`
  - `comments are never updated or deleted through the API`: there's no update or delete grant; resolving goes through the RPC.

- [ ] **Step 2: Run them to confirm they fail.** Run `npx vitest run src/test/pg/plan-comments.test.ts`. Expected: FAIL.

- [ ] **Step 3: Write the migration.**
  - The insert policy: `author_id = auth.uid()` and (`can_review_plan(ministry_id)` or `is_member(ministry_id)`).
  - A before-insert guard trigger enforces the rules above (parent depth, matching ministry and section, offline-note rules, refusing comments on a Final plan).
  - The select policy follows the plan visibility rule.
  - Add the MFA gate.

- [ ] **Step 4: Run the pg suite.** Run `npx vitest run src/test/pg/`. Expected: PASS. Then run `npx tsc --noEmit`.

- [ ] **Step 5: Commit.** `feat(portal): section comments and offline notes on ministry plans`

### Task 3: Questions, content schema, branching and readiness (pure TypeScript)

**Files:**
- Create: `src/lib/portal/plans/questions.ts`, `src/lib/portal/plans/content.ts`, `src/lib/portal/plans/readiness.ts`, `src/lib/portal/plans/money.ts`
- Test: `src/lib/portal/plans/questions.test.ts`, `content.test.ts`, `readiness.test.ts`, `money.test.ts`

**Interfaces:**
- Produces:
  - `PLAN_SECTIONS: readonly PlanSection[]`, ten entries in Patrick's order, with numbers 1–10 and titles exactly as the template's section headings. Each `PlanSection` is `{ number: 1..10; key: SectionKey; title: string; intro?: string; questions: readonly Question[] }`.
  - `Question` is `{ id: string; label: string; help?: string; kind: 'text'|'long'|'date'|'number'|'choice'|'multi'|'goals'|'quarters'|'budgetLines'|'eventCards'|'measures'|'confirm'; choices?: readonly string[]; required: 'yes'|'no'|{ when: (c: PlanContent) => boolean }; showWhen?: (c: PlanContent) => boolean }`.
  - Section keys: `'profile'|'purpose'|'goals'|'months'|'calendar'|'people'|'budget'|'events'|'experience'|'accountability'`.
  - `planContentSchema` (zod, every field optional, for drafts) and `type PlanContent = z.infer<typeof planContentSchema>`. Money is stored as integer cents (`costCents`). Months on budget lines are `1..12 | null`. Event cards carry Patrick's 13 fields as strings, except `date` (ISO date).
  - `parseDollars(input: string): { ok: true; cents: number } | { ok: false; error: 'Enter an amount in dollars, like 1,200.' }`
  - `formatDollars(cents: number): string`, e.g. `$1,200.50`
  - `budgetTotalCents(c: PlanContent): number`
  - `visibleQuestions(section: PlanSection, c: PlanContent): Question[]`
  - `pruneHidden(c: PlanContent): PlanContent` drops answers whose `showWhen` is false
  - `readiness(c: PlanContent): { ready: boolean; missing: { section: number; questionId: string; label: string }[] }`

- [ ] **Step 1: Write the failing tests:**
  - `questions.test.ts`:
    - ten sections, numbered 1–10, in Patrick's order;
    - every question label matches a line of `docs/portal/plans/2027-planning-template.md` (read the file in the test and assert each label is present), except the ids listed in Global Constraints as not asked;
    - the month labels run from `January: Consecration` to `December: Prophetic`;
    - the support-team choices are exactly Patrick's six;
    - the funding-source choices are exactly Patrick's eight.
  - `money.test.ts`:
    - `$1,200.50` gives 120050; `1200` gives 120000; `1 200` gives 120000; `12.5` gives 1250;
    - `-5`, `abc`, `` and `10000000.01` give the error;
    - `formatDollars(120050)` gives `$1,200.50`.
  - `content.test.ts`:
    - `{}` parses;
    - an unknown top-level key is stripped;
    - a budget line with `month: 13` fails;
    - `budgetTotalCents` sums the lines and ignores hidden ones when spending is `No`.
  - `readiness.test.ts`:
    - an empty plan lists every required question across the ten sections;
    - with spending `No`, no budget-line answers are required;
    - with spending `Yes`, at least one budget line is required (item, cost and source);
    - with volunteers `No`, Q50 isn't required;
    - with safeguarding `To be confirmed`, Q53 is required;
    - with events `Yes`, at least one event card is required, with a name and a date;
    - a fully answered fixture plan (`fixtures/fullPlan.ts`, a test fixture) is ready;
    - `pruneHidden` drops the budget lines when spending is `No` and leaves the rest unchanged.

- [ ] **Step 2: Run them to confirm they fail.** Run `npx vitest run src/lib/portal/plans/`. Expected: FAIL, modules not found.

- [ ] **Step 3: Implement the modules.** Transcribe `PLAN_SECTIONS` from the template text. Every branch in Patrick's "Branching" notes becomes a `showWhen` and a conditional `required`.

- [ ] **Step 4: Run the tests to confirm they pass.** Run `npx vitest run src/lib/portal/plans/`. Expected: PASS.

- [ ] **Step 5: Commit.** `feat(portal): Patrick’s 2027 plan questions, content schema and submit readiness`

### Task 4: Loading plans and the board view (server reads + pure view)

**Files:**
- Rewrite: `src/lib/portal/plans/load.ts` and `view.ts` (with their tests). Remove the form URL and the file picker.
- Create: `src/lib/portal/plans/detail.ts` (the single-plan loader) and `detail.test.ts`
- Modify: `src/lib/portal/plans/statuses.ts` (add the review-state labels)

**Interfaces:**
- Consumes: the Task 1 and 2 tables, and `budgetTotalCents` and `readiness` from Task 3.
- Produces:
  - `loadPlanBoard(): Promise<PlanLoad>`. `PlanLoad` is one of:
    - `{ kind:'ok'; data: PlanBoard }`
    - `{ kind:'redirect'; to: string }`: a writer with exactly one plan
    - `{ kind:'signed_out' }`, `{ kind:'not_found' }`, `{ kind:'error' }`
  - `PlanBoard` is `{ dates: PlanDatesView; rows: PlanBoardRow[]; canSetDates: boolean }`.
  - `PlanBoardRow` is `{ ministryId; name; round: PlanStatus; reviewState: PlanReviewState; label: string; lastSubmittedAt: string|null; openComments: number; budgetCents: number|null; late: boolean }`, where:
    - `label` reads like `Initial · With reviewers`;
    - `budgetCents` comes from the latest snapshot;
    - `late` is true when Initial is due and passed and the round is still Not started.
  - `PlanDatesView` is `{ set: boolean; lines: string[] }`. `lines` holds the date lines from Global Constraints, or `['Dates to come from Operations']`.
  - `loadPlanDetail(ministryId: string): Promise<PlanDetailLoad>`, which returns `{ kind:'ok'; data: PlanDetail }` or `signed_out`, `not_found` or `error`.
  - `PlanCommentView` is `{ id; section: number; parentId: string|null; kind: 'comment'|'offline_note'; discussedOn: string|null; body; authorId; authorName; createdAt; resolvedAt: string|null }`. A comment can be resolved when `viewer.id` is in `leadIds` or equals `authorId` (computed in the component, from data only).
  - `PlanDetail` is:
    ```
    { ministryId; name; writesPlan; round; reviewState; revision; content: PlanContent;
      latestSnapshot: { id; number; round; submittedAt; content: PlanContent } | null;
      comments: PlanCommentView[];
      viewer: { id: string; canEdit; canSubmit; canReview; canFinalize; canReopen; leadIds: string[] };
      dates: PlanDatesView }
    ```
    `canEdit` means a member of the ministry, `writesPlan`, and not Final. `canSubmit` also requires a lead. The rest follow Global Constraints.
- Board rows are only for reviewers (leadership or approvers). A writer who reviews nothing gets `redirect` to `/portal/plans/{id}` when they belong to one planning ministry. With several, they get a board limited to their own rows.

- [ ] **Step 1: Write the failing tests.** Mock the Supabase reads in the style of the existing `load.test.ts`.
  - `view.test.ts`:
    - the label combines round and state;
    - an unset date shows `Dates to come from Operations`;
    - `Initial plans due January 11, 2027` is formatted in Toronto time;
    - `late` is false before the due date and true after it when the plan is Not started;
    - `openComments` counts unresolved top-level comments only.
  - `load.test.ts`:
    - a lead of one planning ministry is redirected;
    - leadership gets every `writes_plan` ministry in `sort_order`;
    - a read error gives `error`;
    - signed out gives `signed_out`.
  - `detail.test.ts`:
    - a member sees `canEdit` true and `canSubmit` false;
    - a lead sees `canSubmit` true;
    - an approver in another group sees `canFinalize` true only when a snapshot exists and the plan isn't Final;
    - on a Final plan, `canEdit` is false for everyone.
- [ ] **Step 2: Run them to confirm they fail.** Run `npx vitest run src/lib/portal/plans/`. Expected: FAIL.
- [ ] **Step 3: Implement the loaders.** Read as the signed-in person, so RLS decides. Fail closed, following the existing `load.ts` pattern with `must`, `ReadFailed` and `unstable_rethrow`.
- [ ] **Step 4: Run them to confirm they pass.** Run `npx vitest run src/lib/portal/plans/`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(portal): load the plan board and a single plan for writers and reviewers`

### Task 5: Server actions

**Files:**
- Rewrite: `src/lib/portal/plans/actions.ts`, `errors.ts` and `schema.ts` (with their tests). Remove `updatePlan`.
- Modify: `src/lib/portal/admin/actions.ts` (add two admin actions) and its test

**Interfaces:**
- Consumes: the RPCs from Tasks 1 and 2, plus `planContentSchema`, `readiness` and `pruneHidden` from Task 3.
- Produces:
  - `savePlanDraft(input: { ministryId: string; revision: number; content: unknown }): Promise<{ ok: true; revision: number; savedAt: string } | { ok: false; error: string; conflict?: true }>`
  - `submitPlan(input: { ministryId: string; revision: number }): Promise<ActionResult & { missing?: { section: number; label: string }[] }>`. It loads the draft, runs `readiness`, and refuses with `missing` unless the plan is ready. Flush any pending save first, then call `submit_plan(ministry, revision, pruneHidden(content))`. Never save the pruned content as the draft: the draft keeps hidden answers.
  - `finalizePlan(input: { ministryId: string; snapshotId: string })`, `reopenPlan(input: { ministryId: string; reason: string })`
  - `addPlanComment(input: { ministryId: string; section: number; parentId: string | null; snapshotId: string | null; body: string; offline?: { discussedOn: string } })`
  - `resolvePlanComment(input: { commentId: string; resolved: boolean })`
  - `setPlanDates(input: { initialDue: string | null; revisedDue: string | null; boardSignoff: string | null })`
  - In admin actions: `setPlanApprover(profileId: string, on: boolean)` and `setMinistryWritesPlan(ministryId: string, on: boolean)`
  - `mapPlanError(err)` turns the SQLSTATEs from Tasks 1 and 2 into user copy:
    - `40001`: the Conflict line from Global Constraints
    - `42501`: `You can’t change this plan.`
    - `55000` with `plan is final`: the Locked banner text
    - `55000` with `plan is not changed`: `You’ve already submitted this version. Make a change, then submit again.`
    - `55000` with `plan is not final`: `This plan isn’t Final.`
    - `22001`: `This plan is too long to save. Shorten the longest answers and try again.`
    - anything else: `GENERIC`
- Every action validates with zod first and returns `SIGNED_OUT` when there's no caller. Each calls `revalidatePath('/portal/plans')` and `revalidatePath('/portal/plans/{id}')`.

- [ ] **Step 1: Write the failing tests**, mocking the caller as the existing `actions.test.ts` does:
  - each SQLSTATE maps to its copy;
  - an incomplete plan's submit returns `missing` without calling `submit_plan`;
  - submit calls `submit_plan` with `pruneHidden(content)` and the current revision, and never calls `save_plan_draft` with pruned content;
  - a comment body over 4000 characters is refused before any database call;
  - an offline note needs a valid date;
  - `setPlanApprover` uses the user client, never the admin client.
- [ ] **Step 2: Run them to confirm they fail.** Expected: FAIL.
- [ ] **Step 3: Implement the actions.**
- [ ] **Step 4: Run them to confirm they pass.** Run `npx vitest run src/lib/portal/`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(portal): server actions to save, submit, finalize, reopen and comment on plans`

### Task 6: The plan editor (writers)

**Files:**
- Create in `src/components/portal/plans/`:
  - `PlanEditor.tsx`: the shell, section nav and save state
  - `SectionForm.tsx`: renders a section's visible questions
  - `fields/`: `GoalsField`, `QuartersField`, `BudgetLinesField`, `EventCardsField`, `MeasuresField`
  - `useAutosave.ts`
  - `SubmitPanel.tsx`
- Create: `src/app/portal/plans/[ministryId]/page.tsx`
- Test: `PlanEditor.test.tsx`, `useAutosave.test.ts`, `BudgetLinesField.test.tsx`, `SubmitPanel.test.tsx`

**Interfaces:**
- Consumes: `loadPlanDetail` (Task 4), `savePlanDraft` and `submitPlan` (Task 5), and `PLAN_SECTIONS`, `visibleQuestions`, `readiness`, `parseDollars` and `budgetTotalCents` (Task 3).
- Produces: `useAutosave({ ministryId, revision, content, save }): { state: 'idle'|'saving'|'saved'|'error'|'conflict'; flush(): Promise<void> }`
  - It saves 1,500 ms after the last change, and on `visibilitychange` to hidden and on `pagehide`.
  - It writes every change to `localStorage['kclc-plan-draft:' + ministryId]` as `{ revision, content, at }`, and clears that after a successful save.
  - It never saves while a save is in flight; it queues the latest one instead.
- Page behaviour:
  - When `viewer.canEdit` is true, the page shows the editor. When it's false, it shows the reader (Task 7).
  - `not_found` gives a 404, and signed out redirects to sign-in with `next`.
  - The section nav is a side list from `md` and up, and a `<select>` below `md`.
  - Each section shows `Done` or `{n} to answer` (in words, never colour alone).
  - The budget section shows the Budget note and a live total.
  - The submit panel shows the Missing list, with links that jump to each section. Members who aren't leads see the lead-only hint instead of the button.

- [ ] **Step 1: Write the failing tests:**
  - `useAutosave` (fake timers):
    - it saves once 1,500 ms after a burst of changes;
    - a second change during a save triggers exactly one more save;
    - a conflict result sets state `conflict` and keeps the localStorage copy;
    - an error sets `error` and keeps the localStorage copy;
    - a success clears the copy.
  - `PlanEditor`:
    - with a localStorage copy newer than the server's `draft_saved_at`, it offers `Restore what you typed on this device?`, and restoring fills the form;
    - switching spending from Yes to No hides the budget lines without deleting them, and switching back shows them again;
    - the section list shows `Done` for a complete section.
  - `BudgetLinesField`:
    - adding a line and typing `$1,200.50` updates the total to `$1,200.50`;
    - an invalid amount shows the money error next to the field.
  - `SubmitPanel`:
    - with missing answers, the button is disabled and each missing item is listed as a link;
    - the button reads `Submit Initial plan` when Not started and `Submit Revised plan` afterwards;
    - a member who isn't a lead sees `Your ministry lead submits the plan.`
- [ ] **Step 2: Run them to confirm they fail.** Expected: FAIL.
- [ ] **Step 3: Implement the editor.**
  - Inputs get labels tied to them, help text through `aria-describedby`, and focus outlines that follow the existing admin `Field.tsx`.
  - Use KCLC tokens only.
  - Long-text fields grow with their content and aren't limited to a fixed height.
- [ ] **Step 4: Run them to confirm they pass.** Run `npx vitest run src/components/portal/plans/`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(portal): write the 2027 plan in the portal with autosave and submit`

### Task 7: The reader, comments and Final (reviewers and the team)

**Files:**
- Create in `src/components/portal/plans/`: `PlanReader.tsx`, `SectionComments.tsx`, `CommentForm.tsx`, `FinalPanel.tsx`
- Modify: `src/app/portal/plans/[ministryId]/page.tsx`. It renders the reader for reviewers, for Final plans, and as a "View submitted plan" tab for writers once a snapshot exists.
- Test: `PlanReader.test.tsx`, `SectionComments.test.tsx`, `FinalPanel.test.tsx`

**Interfaces:**
- Consumes: `PlanDetail` (Task 4), plus `addPlanComment`, `resolvePlanComment`, `finalizePlan` and `reopenPlan` (Task 5).
- Behaviour:
  - The reader shows the latest snapshot, read-only, laid out section by section in Patrick's order, with each section's comments beside it (below it on phones).
  - A `View current draft` toggle appears for reviewers when the review state is `revising`.
  - Comments show the author's name, the date, and `Discussed offline · {date}` for notes. Replies sit indented one level. Resolved comments collapse behind `Show resolved ({n})`.
  - The offline note form is reviewers only.
  - `FinalPanel` is visible only when `canFinalize` or `canReopen` is true. Mark Final asks for confirmation with the verbatim text, and Reopen needs a reason.
  - The Locked banner shows on Final plans.

- [ ] **Step 1: Write the failing tests:**
  - the reader shows snapshot answers, not draft answers, when they differ;
  - budget lines show formatted dollars and the total;
  - the comment count per section counts unresolved top-level comments;
  - a reviewer sees `Add an offline note`, and a member doesn't;
  - submitting an empty comment shows the field error and doesn't call the action;
  - `Mark Final` calls `finalizePlan` with the latest snapshot id only after the confirm;
  - `Reopen plan` with an empty reason shows the error;
  - a Final plan shows the Locked banner and no comment forms.
- [ ] **Step 2: Run them to confirm they fail.** Expected: FAIL.
- [ ] **Step 3: Implement the reader, comments and Final panel.**
- [ ] **Step 4: Run them to confirm they pass.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(portal): read submitted plans, comment by section, record offline notes, mark Final`

### Task 8: Board, navigation, Home, Admin switches and retirement of the old tracker

**Files:**
- Rewrite: `src/components/portal/plans/PlanBoard.tsx` (and its test) and `src/app/portal/plans/page.tsx`
- Delete: `src/components/portal/plans/PlanRowEditor.tsx`
- Modify:
  - `src/lib/portal/shell/load.ts`: `loadPlans` is true for leadership, approvers, or a member of any `writes_plan` ministry
  - the nav tests
  - `src/lib/portal/home/{select,links,load}.ts`: replace the planning-form quick link with a `2027 plan` card for writers showing the next date line and their plan's label
  - `src/lib/portal/env.ts`: remove `planningFormUrl` and its tests
  - `src/app/portal/preview/plans/fixtures.ts`
- Modify (Admin):
  - `src/components/portal/admin/PersonScreen.tsx`: the `Can approve plans` switch, shown only for leadership, admin and super_admin
  - `MinistryForm.tsx`: the `Writes a 2027 plan` switch
  - `src/app/portal/admin/key-dates/page.tsx`: a `2027 plan dates` block with three date inputs, saved through `setPlanDates`
- Modify: `src/lib/portal/changes/entries.ts`. Add the entry:
  - title `Write your 2027 plan in the portal`
  - body `Ministry teams can now write their 2027 plan right in the portal, section by section, and see comments from Operations and the pastor. Initial plans are due January 11, 2027.`
  - href `/portal/plans`
  - `at`: the time it goes live (Toronto offset), set before the deploy
- Modify: `docs/portal/LAUNCH-CHECKLIST.md`. Add the release notes:
  1. push the two migrations;
  2. hand-edited types;
  3. turn on `Can approve plans` for the senior pastor;
  4. check that `writes_plan` is off for Pastor and Presbytery;
  5. remove `PORTAL_PLANNING_FORM_URL` from Vercel.

- [ ] **Step 1: Write the failing tests:**
  - the board shows the heading `2027 ministry plans`, the dates block, and one row per ministry with its label, last submitted date, open comments and a `Late` marker (in words);
  - a reviewer can't see the `Writes a 2027 plan` switch (it's admin only);
  - the nav shows Plans for a team member of a planning ministry, and hides it for staff in no planning ministry;
  - the Home card shows `Initial plans due January 11, 2027`;
  - `PersonScreen` shows the approver switch for a leadership profile and hides it for staff;
  - the key-dates page saves three dates and shows `Dates to come from Operations` when they're cleared.
- [ ] **Step 2: Run them to confirm they fail.** Expected: FAIL.
- [ ] **Step 3: Implement the board, nav, Home card, Admin switches and retirement.**
- [ ] **Step 4: Run the full verification.** Run `npm test`, `npx tsc --noEmit`, `npm run lint` and `npm run build`. All must exit 0.
- [ ] **Step 5: Commit.** `feat(portal): plan board, nav, Home card and admin switches; retire the planning form link`

### After Task 8 (controller, not an implementer task)

- [ ] Final whole-branch review on the most capable model.
- [ ] Run the screens on a phone-width viewport and a desktop with the fixture preview (`/portal/preview/plans`): editor, reader, board, Admin dates. Then run the Design Office with an evidence pack in `docs/design-review/plans/`. Stamp `kclc/LEDGER.md` on SHIP.
- [ ] Ask Dwayne to approve `supabase db push` and the push to main. Nothing ships before both yeses.

---

## Added December 14, 2026: Word forms entered by admins (spec §16)

**Order:** Task 9 and Task 10 run after Task 6 and before Task 7, so the reader and board are built on the final question set and the enter-on-behalf route. Task 8 adds the admin "Enter plan" link on the board.

### Task 9: Match the questions to Patrick's Word form

**Files:**
- Modify: `src/lib/portal/plans/questions.ts`, `content.ts`, `readiness.ts` and their tests, plus `fixtures/fullPlan.ts`
- Modify: the field components in `src/components/portal/plans/fields/` that render the changed parts, and their tests

**Interfaces:**
- Consumes: Task 3's schema and helpers, Task 6's field components.
- Produces: the same exports with these changes (spec §16):
  - Not required any more: Q78 (risks), Q84 (confirm), Q8 (replaced by optional `version`, text), separate phone (optional).
  - Q49, Q52, Q55, Q60 optional. `visibleQuestions` hides a follow-up only when its branch question is answered `No`; unanswered, follow-ups show and `readiness` doesn't require them. `pruneHidden` prunes only what an explicit `No` hides.
  - Quarter rows gain optional `status`: `Proposed` | `Approved`.
  - Section 6 people rows gain optional owner text: `leadOwner`, `volunteersOwner`, `safeguardsOwner`, `coordinationOwner`.
  - Budget lines gain optional `lowerCost` (text).
  - Event cards: `date` becomes free text labelled `Proposed date, time and location` (required with name); the six delivery rows (approvals, venue, volunteers, media, budget, followUp) each gain optional `{row}Owner` and `{row}Due` (free text).
  - Goal target dates become free text.
  - Review frequency choices: `Monthly`, `Quarterly`, `Every two months`.
  - No live content exists yet (all 12 plans are Not started), so `content_version` stays 1.

- [ ] **Step 1: Write the failing tests:** a plan filled exactly from the Word form's fields (no Q78, Q84, branch answers or phone) is `ready`; an explicit `No` on Q55 still hides and prunes budget lines; unanswered Q55 shows budget lines and doesn't require them; each new field round-trips through `planContentSchema`; the frequency choices are exactly the three above; an event card with date `TBD in May` is valid.
- [ ] **Step 2: Run them to confirm they fail.**
- [ ] **Step 3: Implement**, updating the editor fields so every new field renders with a tied label.
- [ ] **Step 4: Run** `npx vitest run src/lib/portal/plans/ src/components/portal/plans/` and the full suite. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(portal): plan questions match the 2027 Word form`

### Task 10: Admins enter a ministry's plan from its Word form

**Files:**
- Create: `supabase/migrations/20261220000300_portal_plan_entry.sql`, `src/test/pg/plan-entry.test.ts`
- Modify: `src/lib/portal/plans/detail.ts`, `actions.ts`, the editor shell and reader placeholder, `database.types.ts` and `database.aliases.ts`, and their tests

**Interfaces:**
- Database:
  - `save_plan_draft` also allows `portal.can_administer() and portal.session_aal2()` for any ministry with `writes_plan`.
  - `submit_plan` also allows the same admins. `plan_snapshots` gains `entered_for_ministry boolean not null default false`, true when the submitter is not that ministry's lead.
  - Everything else (refusals, revision checks, Final lock, audit) is unchanged. `create or replace` the two functions; keep `search_path = ''`.
- App:
  - `PlanViewer` gains `canEnter: boolean` (admin with aal2, not otherwise able to edit). `canEdit` and `canSubmit` become true for such admins under the same state rules as a lead.
  - The editor shows a banner when `canEnter`: `You’re entering this plan for {Ministry} from their Word form.`
  - Snapshot views expose `enteredForMinistry` and the submitter's name; the reader shows `Entered by {name} from the Word form`.
  - An admin without aal2 sees the plan read-only with the existing second-sign-in prompt pattern.

- [ ] **Step 1: Write the failing tests** (PGlite): an admin at aal2 who is not a member can save and submit for a planning ministry, and the snapshot has `entered_for_ministry = true`; the same admin at aal1 is refused with 42501; a lead's own submit has `entered_for_ministry = false`; an admin can't save for a ministry with `writes_plan = false` (55000); admin save on a Final plan is refused. App tests: `canEnter` true only for admins at aal2; the banner shows; the submit panel shows the button (not the lead-only hint) for an entering admin.
- [ ] **Step 2: Run them to confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run src/test/pg/ src/lib/portal/plans/ src/components/portal/plans/` and the full suite. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(portal): admins enter a ministry’s plan from its Word form`

