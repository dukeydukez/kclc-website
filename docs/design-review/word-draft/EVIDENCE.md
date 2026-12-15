# The Word This Week: evidence pack, round 1

Captured December 15, 2026 on branch `feat/word-this-week` (local, not pushed). Round 1 previews at 23a28d8; pre-review fixes and re-captured renders in the commit after it. Status: **not yet reviewed**. The maker doesn’t judge or approve; the Design Office does.

## Pre-review fixes
House rule: no stranded words go into a review round. Before any reviewer saw the pack, three defects measured in the first capture were fixed. Nothing else in the design changed.

| Defect (first capture) | Fix | Now |
|---|---|---|
| Emails at 375: one word alone on the last line of the heading and of several paragraphs (“2026)”, “you.”, “transcript.”, “drafted”, “through.”) | In `word-drafts/email.ts` only: each heading, paragraph and flag is escaped first, then its last two words are joined with `&nbsp;`. The shared `templates.ts` and the other portal emails are unchanged; the plain-text versions are unchanged. | 0 issues in all three emails at 375 and 600 |
| “60:1-3” in the fixture flag broke at its hyphen in the emails | Flag rephrased: “Confirm the scripture reference matches the KJV wording: the quotes from Isaiah 60 (verses 1 to 3) and Matthew 5:15.” | No hyphen in the flags |
| Flags box border 1.33:1 against its fill (gold at 60%) | Border is now the navy token, as the plan-progress outline was | 15.30:1 on the pale gold fill, 16.13:1 on the off-white page |
| At 768 and 1440, “Watch the service” sat 12 px below the date and preacher (the link is a 44 px touch target, the other parts weren’t) | When there’s a video link, the date and preacher parts take the same 44 px height with centred text (`WordDraftReview.tsx` only; the shared `MetaLine` is unchanged) | All three parts’ text boxes measure top 184, bottom 203 at 1440 (236 / 255 at 768) |

Side effect at 375, where the link wraps to its own line: the date and preacher line is now 44 px tall, as the link’s line already was, so the meta block is a little taller than in the first capture.

Left as it is, on purpose: “manifestation.” alone on the last line of a list item in the Preview at 375. That’s the post’s own text drawn by the forum renderer (content, not layout); the thread page would wrap it the same way.

## Piece
Four screens and three emails in the KCLC staff portal, all in the existing design system (no new components, colours or type).

1. **“Ready for your OK” email.** Sent to the reviewer when the Mac job’s draft reaches the portal. Gold-rule frame with the Kingsway band, the post title as the heading, one line (“This week’s Word is drafted and ready for you.”), a short summary, the preacher, any flags under “Worth a look:”, and a gold **Review and post** button.
2. **Review page** `/portal/forum/drafts/[id]` (admin at two-step sign-in only). Eyebrow “The Word This Week”, heading “Review this week’s post”, a meta line (service date, preacher, Watch the service). Then, only when the job raised any, a pale gold **Check before posting** box with a navy border, listing the flags. Then the editable Title and Message beside a live **Preview** (side by side from 1024 px, stacked below that), then **Post to the forum** and **Skip this week**, and the footnote “Posting puts this in General under your name.” Skip asks once more, inline: “Skip this week? Nothing goes to the forum, and this draft can’t be posted later.” with **Yes, skip this week** and **Keep the draft**.
3. **Decided states** of the same page: heading “This week’s post” with an **Already posted** badge and **Open the thread**, or a **Skipped** badge and “Nothing goes to the forum for this week.” Nothing to press.
4. **Forum list**: a secondary **Drafts waiting (N)** button beside New thread, for an admin at two-step sign-in, only while a draft waits. It opens the newest waiting draft.
5. **“Still waiting” email**: the Tuesday 9 AM (Toronto) reminder, same body as the first email with the line “This draft is still waiting for your OK.”
6. **“Didn’t get drafted” email**: sent once if the job can’t produce a draft by Tuesday 23:00. Heading, the service date, the reason, and “Please check the Mac job.” No button.

## Brief
**Who:** Dwayne, as the admin reviewer, almost always on his phone, arriving from the email’s button. He’s signed in with two-step sign-in (admins act at aal2), so the page is his alone.

**The job:** read Monday’s draft of Sunday’s sermon notes, fix anything wrong, and press Post, or decide this week isn’t going out. Before automation he wrote these posts by hand in a Claude session (the December 14 posts). Now the writing happens on his Mac and he only judges it.

**Constraints**
- Nothing publishes without him pressing Post. The page must never look as if the post is already live.
- The worst outcome named in the spec: a misheard verse or invented quote going to staff under his name.
- Forum markdown subset only; post under 9,000 characters; title up to 120 characters, in the form “The Word This Week: <Message title> (<Month D, YYYY>)”.
- KCLC tokens (navy, burgundy, gold, off-white), Georgia display, Carlito body, existing `ui.tsx` components; Canadian English, curly apostrophes, no em dashes.
- Emails use the shared portal frame (`layout()`), inline styles only, light scheme.

**Audience feeling:** “I can trust this enough to post it, and I know exactly what to double-check.”
**Action:** read the flags, skim the preview, press Post (or Skip).

## Insight chain
Honest timing: this chain was written for this pack, after the screens were built (Tasks 2 to 6). The spec (December 15, 2026) set the shape: email button, edit in place, Post or Skip. The flags box and the skip question came from that spec and from code review during the build, not from a separate insight step.

- Why does Dwayne need a review page at all, if the job already writes to his brief? Because the job transcribes a live sermon, and the spec’s named failure is a misheard verse or invented quote going out under his name. A person has to be the last step.
- Why put the flags first, above the draft? Because on a phone he won’t reread 7,000 characters with the same care every Monday. The job knows where it was unsure (a name it heard, a verse it quoted); telling him those two or three spots turns “check everything” into “check these”.
- Why show the rendered preview beside the raw text, instead of only the text? Because the Message field shows markdown (`**bold**`, `- lists`), and what he’s approving is what staff will see. The preview uses the thread page’s own renderer, so it can’t drift from it.
- Why ask twice before Skip but not before Post? Because a skip can’t be undone (the draft can’t be posted later), while a posted thread can still be edited or removed through the forum’s own tools.

## The idea
**Monday’s Word arrives ready; Dwayne only has to check what the machine wasn’t sure of, then press Post.**

## Touchpoint map
| Order | Touchpoint | What Dwayne sees | Render |
|---|---|---|---|
| 1 | “Ready for your OK” email (Monday, when the draft lands) | Title, one line, summary, preacher, “Worth a look:” flags, **Review and post** | `email-ready-375.png`, `email-ready-600.png` |
| 2 | Review page, flags state | Flags box, Title and Message, Preview, Post and Skip | `review-flags-{375,768,1440}-{viewport,full}.png` |
| 2a | Review page, no flags | Same without the box | `review-waiting-{375,768,1440}-{viewport,full}.png` |
| 2b | Skip question open | Inline question, focus on “Yes, skip this week” | `skip-confirm-375.png`, `skip-confirm-375-viewport.png` |
| 2c | Forum list with a draft waiting (another way in) | **Drafts waiting (1)** beside New thread | `forum-drafts-waiting-{375,1440}-{viewport,actions}.png` |
| 3 | After Post: the forum thread | The thread itself is the existing thread page, unchanged. The review page’s Preview panel uses the same renderer and body component, so it stands in for the thread here. The posted state of the review page links to it. | `review-posted-{375,768,1440}-{viewport,full}.png` |
| 3a | After Skip | Skipped badge and line | `review-skipped-{375,768,1440}-{viewport,full}.png` |
| 4 | Tuesday 9 AM reminder, if still waiting | “Still waiting” email | `email-waiting-375.png`, `email-waiting-600.png` |
| 5 | Failure email, if no draft by Tuesday 23:00 | Heading, date, reason, “Please check the Mac job.” | `email-failed-375.png`, `email-failed-600.png` |

All three emails side by side as the dev preview shows them: `email-preview-page-1440.png`.

## Preview routes (dev only)
- `/portal/preview/forum/drafts?state=waiting|flags|posted|skipped`: the real `WordDraftReview` with fixture data, in the admin’s shell. Post and Skip are live buttons; the capture only opens the skip question and never presses Yes or Post.
- `/portal/preview/word-email`: the three emails from the real builders (`wordDraftEmail`, `wordDraftReminderEmail`, `wordDraftFailedEmail`), each in a sandboxed `srcDoc` frame, with its subject line, inside the admin’s shell. The capture opens each frame’s HTML on its own page to render it at 375 and 600.
- `/portal/preview/forum?as=admin&drafts=1`: the existing forum preview, now able to show **Drafts waiting (1)** (one new query flag).

Both new pages call `notFound()` in production; `preview.test.ts` covers every preview page and `word-email/page.test.tsx` checks these two by name.

**Fixtures** (`src/app/portal/preview/forum/drafts/fixtures.ts`): the real December 13, 2026 portal post (`kclc/sermon-notes/2026-12-13-year-of-establishment/portal-post.md`, 7,412 characters), copied word for word. It contains no em dashes, so nothing was replaced. Its straight apostrophes were made curly (’), because the repo’s copy test (`src/test/apostrophes.test.ts`) fails on straight apostrophes anywhere under `src/app/portal`. Its straight double quotes are unchanged. Title “The Word This Week: Illuminate (December 13, 2026)”, the message title taken from that folder’s `the-word-this-week.md`. Two invented flags:
- “Check the spelling of a name heard in the sermon: “Pastor Dennis” (last week’s preacher) came from the transcript.”
- “Confirm the scripture reference matches the KJV wording: the quotes from Isaiah 60 (verses 1 to 3) and Matthew 5:15.” (Rephrased before review; see Pre-review fixes.)

The email summary and the failure reason (“The service video had no captions yet, so there was no transcript to draft from.”) are also invented.

## Measurements
All from `scripts/design-review-word-draft.cjs` against `next dev` (Next.js dev indicator hidden), 2x renders. Raw data: `report.json`, `cwv.json`.

### Contrast (WCAG, at 375, each colour composited over every background behind it)
| Element | Ratio | Colours | Needs |
|---|---|---|---|
| Back link “All threads” | 9.72:1 | burgundy on off-white | 4.5:1 |
| Eyebrow “The Word This Week” (12 px semibold caps) | 9.72:1 | burgundy on off-white | 4.5:1 |
| Heading | 16.13:1 | navy on off-white | 3:1 |
| Meta line, “Watch the service” link | 9.72:1 | burgundy on off-white | 4.5:1 |
| Flags heading “Check before posting” | 15.30:1 | navy on pale gold `#f4efda` | 3:1 |
| Flag text | 14.79:1 | dark text on pale gold | 4.5:1 |
| Flags box border (non-text) | 15.30:1 on its fill, 16.13:1 on the page | navy on pale gold; navy on off-white | 3:1 |
| Field label “Title” | 17.65:1 | navy on white | 4.5:1 |
| Title and Message text | 17.06:1 | dark text on white | 4.5:1 |
| Preview eyebrow | 9.72:1 | burgundy on off-white | 4.5:1 |
| Preview title | 16.13:1 | navy on off-white | 3:1 |
| Preview body text | 15.60:1 | dark text on off-white | 4.5:1 |
| Preview body link | 9.72:1 | burgundy on off-white | 4.5:1 |
| Button “Post to the forum” | 17.65:1 | white on navy | 4.5:1 |
| Button “Skip this week” | 17.65:1 | navy on white | 4.5:1 |
| Footnote “Posting puts this…” | 6.67:1 | grey `#555566` on off-white | 4.5:1 |
| Badge “Already posted” | 17.65:1 | white on navy | 4.5:1 |
| Link “Open the thread” | 10.63:1 | burgundy on white | 4.5:1 |
| Badge “Skipped” | 6.67:1 | grey on off-white | 4.5:1 |
| Skipped line | 7.30:1 | grey on white | 4.5:1 |
| Skip question | 16.13:1 | navy on off-white | 4.5:1 |
| Button “Yes, skip this week” | 17.65:1 | navy on white | 4.5:1 |
| Button “Keep the draft” (quiet) | 9.72:1 | burgundy on off-white | 4.5:1 |
| Forum “Drafts waiting (1)” | 17.65:1 | navy on white | 4.5:1 |
| Email band “Kingsway” | 17.65:1 | white on navy | 3:1 |
| Email band “STAFF PORTAL” (11 px bold) | 9.50:1 | gold on navy | 4.5:1 |
| Email heading and body | 17.65:1 | navy on white | 4.5:1 |
| Email button “Review and post” | 9.50:1 | navy on gold | 4.5:1 |

### Stranded words and overflow (shared `checkInPage`)
- Review page: 0 issues at 768 and 1440 in every state, and 0 in the posted and skipped states at 375. At 375, 1 in the waiting and flags states (and with the skip question open): “manifestation.” alone on the last line of a list item inside the Preview (“The reality of darkness is the context of manifestation.”). That is content, not layout: the post’s own text, drawn by the forum renderer. Left as it is.
- Forum list with Drafts waiting: 0 at 375 and 1440.
- Emails: 0 issues in all three at 375 and at 600 (after the pre-review fixes; the first capture had 9 at 375). The invented summary still contains “Isaiah 60:1-3”; it didn’t break at either width.
- Meta line baseline: the date, preacher and “Watch the service” text boxes share one top and bottom at 768 and 1440 (`report.json`, `metaLine`).
- No page scrolls sideways at any width.

### Keyboard (Tab from the top of the flags state at 375)
1. Skip to content
2. Kingsway (home)
3. Account
4. ← All threads
5. Watch the service (opens in a new tab)
6. Title field
7. Message field
8. Formatting help (disclosure)
9. Watch the service on YouTube (link inside the Preview)
10. Post to the forum
11. Skip this week
12. to 16. Bottom tab bar: Home, Updates, Calendar, Files, More
17. Leaves the page, then wraps to Skip to content.

The flags list has no Tab stop (plain text). Focus renders: `tab-focus-title-375.png`, `tab-focus-post-375.png`. Opening Skip moves focus to **Yes, skip this week** (measured: `button#word-draft-skip-yes`); “Keep the draft” returns focus to Skip this week (built and tested in Task 5).

### Mobile Core Web Vitals (production build)
**Method.** 375 × 812, 4x CPU slowdown, 150 ms RTT, 1.6 Mbps down, 3 runs each. The preview pages call `notFound()` in production, and the proxy sends any portal page without a session (and without Supabase settings) to sign-in. So, for this run only: the two gates were lifted on disk and the proxy was given an early pass-through for exactly these two paths. Then `npx next build --webpack` and `next start -p 3124`. After measuring, `git checkout src/proxy.ts` and the two page files were restored from copies; `git status` showed none of them changed, and `npx next build --webpack` ran clean again. None of the patch is in any commit. INP is the slowest of the measured interactions (Event Timing, the same data `web-vitals` uses); TBT is long tasks after first paint.

Measured at 23a28d8, before the pre-review fixes. Those fixes change two Tailwind classes on the review page and the email HTML only (no script), and CWV wasn’t re-run for them.

| Page | LCP | CLS | TBT | INP |
|---|---|---|---|---|
| Review, flags state (open Skip, Keep the draft, type in Title) | 1,016 to 1,032 ms | 0 | 69 to 82 ms | 64 to 80 ms |
| Review, posted state | 988 to 996 ms | 0 | 120 to 137 ms | not measured (nothing to press) |
| Email preview page | 984 to 992 ms | 0 | 121 to 125 ms | not measured |

LCP equals first paint on every run. The preview pages render the shell without a session, so these numbers cover the page’s own content and the shared shell, not a signed-in Supabase round trip.

### Other facts
- Page length at 375 (flags state): 6,975 CSS px. Post and Skip sit below the whole form and the whole Preview.
- At 375 the Title field shows “The Word This Week: Illuminate (Decemb” and clips the rest; the full title shows in the Preview.
- The Message field is 14 rows and shows raw markdown.
- Motion: none added.
- Tests: full suite 3,087 passing (258 files) after the pre-review fixes; `npx tsc --noEmit -p .` clean; eslint clean on the new and changed source files. The capture script fails the repo’s `no-require-imports` lint rule, as the earlier `design-review-*.cjs` scripts do.

## Facts sources
- Who reviews, the email address, the publish rules, the anti-goals and the timing (Monday 10:00 to Tuesday 23:00 job, Tuesday 9 AM reminder): `docs/superpowers/specs/2026-12-15-word-this-week-design.md` and `docs/superpowers/plans/2026-12-15-word-this-week.md`; reminder clock in `src/lib/portal/word-drafts/schedule.ts` and `vercel.json`.
- Email copy and subjects: `src/lib/portal/word-drafts/email.ts` (subjects in `report.json`: “Ready for your OK: The Word This Week: Illuminate (December 13, 2026)”, “Still waiting: …”, “This week’s Word didn’t get drafted (December 13, 2026)”).
- Page copy: `src/components/portal/forum/WordDraftReview.tsx`, `WordDraftForm.tsx`, `ForumScreen.tsx`.
- Post text: the December 13, 2026 portal post named above. No photos, no new claims; preview names in the forum list are the existing invented cast.

## Open items
- **Design Office review** has not run. Nothing here is approved.
- **Real-phone check**: not done. Dwayne opening a real email on his iPhone and following the button.
- **Live thread render**: not captured; the posted state links to the real forum route, which a preview fixture id can’t open. The Preview panel uses the same renderer.
- **Post text apostrophes**: the hand-written December 14 post used straight apostrophes; the fixture shows them curly (see Fixtures). The review page doesn’t convert them, so a real draft shows whatever the Mac job writes; this pack didn’t check the job’s output.
- **Forum preview change**: `?drafts=1` was added to the existing forum preview so the Drafts waiting button could be captured.
