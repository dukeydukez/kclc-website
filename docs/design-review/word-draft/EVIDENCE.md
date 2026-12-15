# The Word This Week: evidence pack, round 3

Captured December 15, 2026 on branch `feat/word-this-week` (local, not pushed). Round 1 previews at 23a28d8, pre-review fixes at 7bf8b6c. Round 2 code at b4b0adf and cf43141. Round 3 code at 5bf555d, round 3 polish at a571374; every render in this folder was recaptured after a571374. Status: round 3 SHIP from the Design Office; the polish round is **not yet reviewed or stamped**. The maker doesn’t judge, approve or stamp; the Design Office does.

## Round 3 polish
Round 3 came back SHIP from all three seats (all 4s, gates pass), with five polish notes before the stamp. Code at a571374.

| Note | Change | Where to see it |
|---|---|---|
| The second Show me’s focus ring is a square that cuts through “Isaiah 60, verses” on the line above | The 44 px button keeps its hit area and negative margins, but draws no outline itself; the ring (2 px navy, 2 px offset) goes on an inner label span. Measured at 375: button 347 to 391, label 359 to 379, so the ring runs 355 to 383 around a 24 px line. | `show-me-returned-375.png`, `show-me-back-focus-375.png` (`report.json` `showMe.ring`) |
| 18 px white strip above the sidebar in `skip-confirm-1440-viewport` | **Capture artifact, not overscroll.** A probe found no nested scroller and the sidebar at top 0 throughout; the page was still smooth-scrolling (scrollY 726, settling at 736) when the shot was taken. Shot mid-scroll, the top rows are white; after waiting for scrollY to hold for 5 frames they’re navy. The capture now waits for the scroll to settle after every `scrollIntoViewIfNeeded`. No product code changed for this. | `skip-confirm-1440-viewport.png` |
| Below 1024 px the actions come before the Preview in the DOM | The DOM order is now fields, Preview, actions at every width, so a screen reader meets them in the order they’re seen on a phone. The bar still sticks above the tab bar (375: 658 to 755, tab bar at 755). From 1024 px the fields stick at the top and the actions stick right under them, offset by the fields’ measured height; the fields keep the actions’ height free below them, so at the end of a page in a short window (1440 × 760) both move up together instead of overlapping. Tab from Title at 375 is unchanged: Message 285 to 639 and Formatting help 598 to 642 end above the bar at 658; Post is in the bar. | `edit-open-375-tab-{1,2,3}.png`, `sticky-actions-{375,768,1440}.png`, `review-*` |
| The focus handler finds the header by `header.sticky` | The shell’s mobile header carries `data-portal-header`; the handler looks that up. A shell test pins the attribute. | no visual change |
| Re-run CWV for the flags state | Done with the same temporary patch; numbers below. | `cwv.json` |

## Round 3: changes per reviewer
Round 2 came back REVISE from all three seats (Murray, Canon, Screen-motion): Idea, Ownable, Copy and Surprise 4 each, Craft 3 each; every gate and BLOCK question passed. The notes came to the maker as one list of nine Craft items, not split by seat, so each row below names the whole panel.

| Note (seat) | Change | Where to see it |
|---|---|---|
| 1. On a phone, Edit the text gives no sign it opened, and the fields open behind the sticky bar (all three) | The button carries the same ▸ marker as Formatting help, turned down when open, and its label becomes **Hide the text**. Opening scrolls the fields panel to the top of the screen, under the header. Focus moves to Title only when it was opened from the keyboard; a tap leaves focus on the button. Measured at 375 × 812: Title 128 to 194, Message 285 to 639, bar from 658. | `edit-closed-375-viewport.png`, `edit-open-375-viewport.png`, `edit-open-375-keyboard.png` (focus on Title) |
| 2. Prove the 2-row Title at 375 (all three) | Title wraps “The Word This Week: Illuminate (December 13, 2026)” over 2 rows, 66 px tall. A 120-character title grows the field to 114 px (4 rows) with nothing scrolled out of sight; the field grows with its text where the browser supports `field-sizing`, and keeps 2 rows where it doesn’t. | `edit-open-375-title.png`, `edit-open-375-title-120.png` |
| 3. The thread shows “Keisha Campbell-Richards” while the page promises “under your name” and “by you” (all three) | No fixture change was needed: the thread’s `author_id` was already the viewing admin, and Keisha Campbell-Richards is that admin’s name in every preview. The forum always prints the author’s name, never “you”, so the posted thread reads as it will for the admin who presses Post. A new test pins it (`fixtures.test.ts`: the word thread’s author id and name equal the preview admin’s). | `thread-word-posted-{375,1440}-{viewport,full}.png` |
| 4. Hide “Posting puts this in General under your name.” while the skip question is open (all three) | Hidden at every width while the question is open (0 footnotes counted at 375 and 1440). | `skip-confirm-375-viewport.png`, `skip-confirm-375.png`, `skip-confirm-1440-viewport.png` |
| 5. Show me lands focus on a one-letter mark “R” (all three) | The quote’s marks sit in one focusable box (`tabindex=-1`, named “Flagged quote: …” with the full quote) and focus goes to it. The bold “R” stays bold inside it. One box, one border, measured as 1 mark for the first quote. | `show-me-after-375.png`, `show-me-after-second-375.png` |
| 6. A way back after the quote (all three) | **Back to the checks** follows the highlighted quote. It returns focus to the next flag’s Show me, or to the flags box after the last flag. Measured: Tab from the quote reaches it; Enter lands on the second Show me; from the second quote it lands on the flags box. | `show-me-back-focus-375.png`, `show-me-returned-375.png` |
| 7. Empty sidebar clock in review-skipped-1440-viewport (all three) | **Capture timing, not a hydration bug.** The clock renders only after mount. A probe loaded the skipped, flags and posted states and saw the clock appear about 1.3 s in every time, with no hydration warning in the console. The round 2 shot was taken before that. The capture now waits for the clock’s `<time>` element before every shot; no product code changed for this. | `review-skipped-1440-viewport.png` and every other 1440 render |
| 8. At 1440 the sticky actions float over an empty form column about 900 px wide (all three) | The fields and the actions now travel together in one sticky column beside the Preview, so Post and Skip sit right under the fields wherever the page is scrolled (actions measured 714 to 786 of 900). Message is capped to the window height from 1024 px so the column always fits. | `sticky-actions-1440.png`, `review-*-1440-viewport.png`, `tab-focus-title-1440.png` |
| 9. Tab from an open Title field to Post at 375 with the bar present; the focused field must stay above the bar (all three) | The first capture showed Formatting help under the bar after Tab (top 670, bar 658): the browser doesn’t scroll a control that’s still inside the window, and the shell only clears its own tab bar. Now, below 1024 px, a focused field in the panel is lifted 16 px clear of the actions bar, never pushing its top under the header. Measured from Title: Message 285 to 639, Formatting help 598 to 642, Post in the bar; every stop clear. | `edit-open-375-tab-1.png` (Message), `edit-open-375-tab-2.png` (Formatting help), `edit-open-375-tab-3.png` (Post) |

## Round 2: changes per reviewer
Round 1 came back REVISE (Murray I3 O4 C3 S3 C3, Idea-as-verb and Hook-with-payoff gates failed; Canon I4 O4 C3 S3 C2; Screen-motion I4 O4 C3 S4 C3; no BLOCK failures). What changed, by the note it answers:

| Note (who) | Change | Where to see it |
|---|---|---|
| Flags tell him to check but don’t take him there; the idea has no verb (Murray) | A flag can carry a quote from the post (`{ text, quote }`; plain strings still work, no migration). Each quoted flag gets **Show me**, which highlights the first match in the Preview in a pale gold mark with a navy border and moves focus to it. The button only appears when the quote is in the rendered post (matched ignoring whitespace and quote style), decided on the server, so it can’t appear for nothing or shift the layout. Flags box capped at 70ch. Both fixture flags quote the December 13 post. | `show-me-before-375.png`, `show-me-after-375.png`, `show-me-after-second-375.png` |
| Post and Skip sit 6,975 px down on a phone (Murray, Screen-motion) | Below 1024 px the actions are a sticky bar above the bottom tab bar (in the page flow, so it never covers the last content). From 1024 px they’re sticky in the form column, starting right under the fields; the empty white card column is gone. | `sticky-actions-{375,768,1440}.png`, `review-*-viewport.png` |
| On a phone he edits before he’s read anything (Canon, Murray) | Below 1024 px Title and Message sit behind **Edit the text** (a button with `aria-expanded`, closed by default). Only that button sits above the Preview, so the post is the first thing read. It opens by itself on a field error and focus goes to the first field in error. Side by side from 1024 px, as before. | `edit-closed-375-viewport.png`, `edit-open-375-viewport.png`, `edit-open-375-full.png` |
| The Preview doesn’t look like the post it becomes (Canon) | Preview is now the thread page’s white card with a `line` token ring, labelled **Preview: not posted yet**. Its links have `tabindex=-1` (no Tab stops) but still open on click. | `review-*`, `thread-word-posted-*` |
| The Title field clips the title on a phone (Canon) | Title is a 2-row textarea that wraps; a pasted line break becomes a space and Enter adds nothing. | `edit-open-375-viewport.png`, `tab-focus-title-1440.png` |
| The skip question lands focus on the destructive answer; quiet button looks lesser; no focus ring in the captures (Screen-motion, Canon) | Focus lands on **Keep the draft**. Both answers use the secondary button. The question is opened from the keyboard in the capture so the ring shows. | `skip-confirm-375-viewport.png`, `skip-confirm-375.png` |
| Decided states don’t say when or who (Canon) | “Posted December 14 at 10:12 AM by you” (Toronto time from `decided_at`, the decider’s name from `profiles` through the session client; “you” when it’s the viewer). Skipped uses the same pattern. A new RLS test shows another admin at aal2 can read the decider’s name. | `review-posted-*`, `review-skipped-*` |
| Emails lead with the house label, not the message (Murray, Canon) | Headings are now “Illuminate is ready for your OK” and “Illuminate is still waiting for your OK” (fallback “This week’s Word is …”). The full title stays in the subject and in a body line, its date bound with non-breaking spaces. The failure email adds “Nothing goes to the forum this week unless you post it yourself.” and an **Open the forum** button. | `email-*-{375,600}.png`, `email-*-375-dark.png` |
| Copy: straight quotes, “60:1-3” (Canon) | Fixture post and email summary use curly double quotes; verse ranges are written out (“Isaiah 60, verses 1 to 3 (KJV)”, “Genesis 1, verses 2 to 3”). The forum renderer is unchanged. | all review and email renders |
| No live thread in the pack (Canon) | The forum thread preview has a `?state=word` fixture: the posted December 13 post as a General thread by the admin, no replies. | `thread-word-posted-{375,1440}-{viewport,full}.png` |

Other changes made while capturing, for the record: the **Show me** buttons carry negative vertical margins so their 44 px target doesn’t stretch the line, and each flag’s last two words are bound so no word sits alone before **Show me**. **Show me** focuses the mark before scrolling, because a focus call during the smooth scroll cut it short and left the quote under the action bar. A quote that crosses bold or italics becomes several marks; only the end marks close the border, so it reads as one box.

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

1. **“Ready for your OK” email.** Sent to the reviewer when the Mac job’s draft reaches the portal. Gold-rule frame with the Kingsway band, the heading “<Message title> is ready for your OK” (“Illuminate is ready for your OK”), the full post title, a short summary, the preacher, any flags under “Worth a look:”, and a gold **Review and post** button.
2. **Review page** `/portal/forum/drafts/[id]` (admin at two-step sign-in only). Eyebrow “The Word This Week”, heading “Review this week’s post”, a meta line (service date, preacher, Watch the service). Then, only when the job raised any, a pale gold **Check before posting** box with a navy border, listing the flags; a flag that quotes the post has **Show me**, which highlights the quote in the Preview. Then the live **Preview: not posted yet** card, with Title and Message beside it from 1024 px, or behind **Edit the text** above it below 1024 px. **Post to the forum**, **Skip this week** and the footnote “Posting puts this in General under your name.” stay in reach: a sticky bar on phones, sticky in the form column from 1024 px. Skip asks once more, inline: “Skip this week? Nothing goes to the forum, and this draft can’t be posted later.” with **Yes, skip this week** and **Keep the draft** (focus on Keep).
3. **Decided states** of the same page: heading “This week’s post” with an **Already posted** badge, “Posted December 14 at 10:12 AM by you” and **Open the thread**; or a **Skipped** badge, “Skipped … by …” and “Nothing goes to the forum for this week.” Nothing to press.
4. **Forum list**: a secondary **Drafts waiting (N)** button beside New thread, for an admin at two-step sign-in, only while a draft waits. It opens the newest waiting draft.
5. **“Still waiting” email**: the Tuesday 9 AM (Toronto) reminder, headed “<Message title> is still waiting for your OK”.
6. **“Didn’t get drafted” email**: sent once if the job can’t produce a draft by Tuesday 23:00. Heading, the service date, the reason, “Nothing goes to the forum this week unless you post it yourself.”, “Please check the Mac job.” and an **Open the forum** button.
7. **The posted thread** (round 2 render): the December 13 post as staff see it in General.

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
**Shrink Monday’s review from rereading the whole post to checking the spots the job doubted.**

Honest note: this sentence was rewritten after the round 1 review, which failed the Idea-as-verb gate. The round 1 sentence was “Monday’s Word arrives ready; Dwayne only has to check what the machine wasn’t sure of, then press Post.” The Show me change above is what makes the new sentence true on the page: each doubt now leads to its spot.

## Touchpoint map
| Order | Touchpoint | What Dwayne sees | Render |
|---|---|---|---|
| 1 | “Ready for your OK” email (Monday, when the draft lands) | Title, one line, summary, preacher, “Worth a look:” flags, **Review and post** | `email-ready-375.png`, `email-ready-600.png` |
| 2 | Review page, flags state | Flags box, Title and Message, Preview, Post and Skip | `review-flags-{375,768,1440}-{viewport,full}.png` |
| 2a | Review page, no flags | Same without the box | `review-waiting-{375,768,1440}-{viewport,full}.png` |
| 2b | Skip question open (from the keyboard) | Inline question, focus ring on “Keep the draft” | `skip-confirm-375.png`, `skip-confirm-375-viewport.png` |
| 2d | Show me | First flag’s quote highlighted in the Preview, focus on it; then the second | `show-me-before-375.png`, `show-me-after-375.png`, `show-me-after-second-375.png` |
| 2e | Edit the text (phone) | Fields closed, then open | `edit-closed-375-viewport.png`, `edit-open-375-{viewport,full}.png` |
| 2f | Actions in reach | Sticky bar mid-page at 375 and 768; sticky in the form column at 1440 | `sticky-actions-{375,768,1440}.png` |
| 2c | Forum list with a draft waiting (another way in) | **Drafts waiting (1)** beside New thread | `forum-drafts-waiting-{375,1440}-{viewport,actions}.png` |
| 3 | After Post: the forum thread | The December 13 post as a live General thread, from the forum thread preview (`?state=word&as=admin`) | `thread-word-posted-{375,1440}-{viewport,full}.png` |
| 3b | Review page after Post | “Posted December 14 at 10:12 AM by you”, Open the thread | `review-posted-{375,768,1440}-{viewport,full}.png` |
| 3a | After Skip | Skipped badge, “Skipped December 14 at 10:12 AM by Elena Rossiter”, and the line | `review-skipped-{375,768,1440}-{viewport,full}.png` |
| 4 | Tuesday 9 AM reminder, if still waiting | “Still waiting” email | `email-waiting-375.png`, `email-waiting-600.png` |
| 5 | Failure email, if no draft by Tuesday 23:00 | Heading, date, reason, “Nothing goes to the forum this week unless you post it yourself.”, “Please check the Mac job.”, **Open the forum** | `email-failed-375.png`, `email-failed-600.png` |
| 1–5 | Emails with dark mode emulated | `prefers-color-scheme: dark` at 375. Emulation only: the emails use inline light styles, so they render the same; real mail apps may invert colours on their own, which this doesn’t show. | `email-{ready,waiting,failed}-375-dark.png` |

All three emails side by side as the dev preview shows them: `email-preview-page-1440.png`.

## Preview routes (dev only)
- `/portal/preview/forum/drafts?state=waiting|flags|posted|skipped`: the real `WordDraftReview` with fixture data, in the admin’s shell. Post and Skip are live buttons; the capture only opens the skip question and never presses Yes or Post.
- `/portal/preview/word-email`: the three emails from the real builders (`wordDraftEmail`, `wordDraftReminderEmail`, `wordDraftFailedEmail`), each in a sandboxed `srcDoc` frame, with its subject line, inside the admin’s shell. The capture opens each frame’s HTML on its own page to render it at 375 and 600.
- `/portal/preview/forum?as=admin&drafts=1`: the existing forum preview, now able to show **Drafts waiting (1)** (one new query flag).
- `/portal/preview/forum/thread?state=word&as=admin` (round 2): the existing thread preview with one new state, the posted December 13 Word.

Both new pages call `notFound()` in production; `preview.test.ts` covers every preview page and `word-email/page.test.tsx` checks these two by name.

**Fixtures** (`src/app/portal/preview/forum/drafts/fixtures.ts`): the real December 13, 2026 portal post (`kclc/sermon-notes/2026-12-13-year-of-establishment/portal-post.md`), word for word except for copy rules: apostrophes and double quotes made curly (round 1 apostrophes, round 2 quotes), and the two verse ranges written out (“Isaiah 60, verses 1 to 3 (KJV)”, “Genesis 1, verses 2 to 3”). Title “The Word This Week: Illuminate (December 13, 2026)”. Two invented flags, each quoting the post:
- “Check the spelling of a name heard in the sermon: “Pastor Dennis” (last week’s preacher) came from the transcript.” Quote: “Respond: Pastor Dennis, last week”.
- “Confirm the scripture matches the KJV wording: Isaiah 60, verses 1 to 3, and Matthew 5:15.” Quote: “Arise, shine; for thy light is come”.

Invented too: the email summary, who decided (“you” for posted, Elena Rossiter from the forum fixture cast for skipped), the decision time (December 14 at 10:12 AM) and the failure reason.

## Measurements
All from `scripts/design-review-word-draft.cjs` against `next dev` (Next.js dev indicator hidden), 2x renders. Raw data: `report.json`, `cwv.json`.

### Contrast (WCAG, at 375, each colour composited over every background behind it)
| Element | Ratio | Colours | Needs |
|---|---|---|---|
| Back link “All threads”, eyebrow, “Watch the service” | 9.72:1 | burgundy on off-white | 4.5:1 |
| Heading | 16.13:1 | navy on off-white | 3:1 |
| Flags heading | 15.30:1 | navy on pale gold `#f4efda` | 3:1 |
| Flag text | 14.79:1 | dark text on pale gold | 4.5:1 |
| **Show me** (round 2) | 9.21:1 | burgundy on pale gold | 4.5:1 |
| Flags box border (non-text) | 15.30:1 | navy on pale gold | 3:1 |
| **Edit the text** (round 2) | 17.65:1 | navy on white | 4.5:1 |
| Field label, Title and Message text | 17.65:1, 17.06:1 | navy, dark text on white | 4.5:1 |
| Preview eyebrow “Preview: not posted yet” (round 2) | 10.63:1 | burgundy on white | 4.5:1 |
| **Preview card ring** (round 2, non-text) | 3.70:1 | `line` token `#7c7d8f` on off-white | 3:1 |
| Preview title / body / link (now on white) | 17.65:1 / 17.06:1 / 10.63:1 | navy, dark text, burgundy on white | 3:1 / 4.5:1 / 4.5:1 |
| **Highlighted quote text** (round 2) | 14.20:1 | dark text on the gold tint `#f8eabc` | 4.5:1 |
| **Mark border** (round 2, non-text) | 14.69:1 on the tint, 17.65:1 on the card | navy | 3:1 |
| **Back to the checks** (round 3) | 10.63:1 | burgundy on white | 4.5:1 |
| Buttons “Post to the forum” / “Skip this week” | 17.65:1 | white on navy / navy on white | 4.5:1 |
| Action bar top border (decorative, not a control) | 1.61:1 | silver on white | none claimed |
| Footnote “Posting puts this…” (now on the white bar) | 7.30:1 | grey on white | 4.5:1 |
| Badge “Already posted”, link “Open the thread” | 17.65:1, 10.63:1 | | 4.5:1 |
| **Decided lines** “Posted …” / “Skipped …” (round 2) | 17.06:1 | dark text on white | 4.5:1 |
| Badge “Skipped”, Skipped line | 6.67:1, 7.30:1 | grey | 4.5:1 |
| Skip question; “Yes, skip this week”; “Keep the draft” (both secondary now) | 17.65:1 each | navy on white | 4.5:1 |
| Forum “Drafts waiting (1)” | 17.65:1 | navy on white | 4.5:1 |
| Email band “Kingsway” / “STAFF PORTAL” | 17.65:1 / 9.50:1 | white, gold on navy | 3:1 / 4.5:1 |
| Email heading and body | 17.65:1 | navy on white | 4.5:1 |
| Email buttons “Review and post”, “Open the forum” | 9.50:1 | navy on gold | 4.5:1 |
| Emails, dark mode emulated | same as above | inline light styles don’t change | |

### Stranded words and overflow (shared `checkInPage`)
- Review page: 0 issues at 768 and 1440 in every state; 0 in the posted and skipped states at 375. At 375, 1 in the waiting and flags states (also with the skip question and Edit the text open): “manifestation.” alone on the last line of a Preview list item. That’s the post’s own text drawn by the forum renderer, and the live thread (`thread-word-posted-375`) wraps it the same way. Left as it is.
- Flags: 0 (each flag’s last two words are bound; the first capture this round had “transcript.” alone).
- Forum list: 0 at 375 and 1440. Live thread: 0 at 1440, the same “manifestation.” at 375.
- Emails: 0 in all three at 375 and 600.
- Meta line: date, preacher and “Watch the service” share top 184 / bottom 203 at 1440 and 236 / 255 at 768.
- No page scrolls sideways at any width.
- Full-page renders at 375 and 768 show the sticky bar where the viewport ended when the shot was taken (mid-page). That is how a full-page capture draws a sticky element; the viewport and `sticky-actions-*` shots show it in place.

### Sticky actions (measured, `report.json` `sticky`)
- 375 × 812, scrolled mid-page: bar 658 to 755, tab bar starts at 755. The bar sits on the tab bar, not under it.
- 768 × 900: bar 746 to 843, tab bar at 843.
- 1440 × 900: actions held at 24 px from the top of the viewport, in the form column.

### Keyboard
**375, flags state** (`report.json` `tab.375`): Skip to content, Kingsway, Account, ← All threads, Watch the service, Show me (Respond: Pastor Dennis, last week), Show me (Arise, shine; for thy light is come), Edit the text, Post to the forum, Skip this week, then the tab bar (Home, Updates, Calendar, Files, More), then out and back to Skip to content. The fields aren’t stops until Edit the text opens them; the Preview’s links aren’t stops.

**1440, flags state** (`tab.1440`): the sidebar (15 stops), ← All threads, Watch the service, the two Show me buttons, Title, Message, Formatting help, Post to the forum, Skip this week, then out.

Focus renders: `tab-focus-post-375.png`, `tab-focus-post-1440.png`, `tab-focus-title-1440.png`. Skip opened with Enter: focus on `button#word-draft-skip-no` “Keep the draft”, `:focus-visible` true, ring visible in `skip-confirm-375-viewport.png`. Show me with Enter: focus on the quote’s box (round 3; `report.json` `showMe`), page scrolled so the quote is mid-screen above the bar, then Tab to Back to the checks.

**375, fields open, Tab from Title** (round 3, `report.json` `edit.tabToPost`): Message (285 to 639) and Formatting help (598 to 642) both end above the bar’s top at 658; the next stop is Post to the forum, inside the bar.

Capture note: in `next dev`, the file watcher sometimes refreshed the page while the script wrote PNGs, which drops a highlight. The script waits and presses Show me again until the mark is there (this run: no retry recorded in `report.json`). In a direct test, one press highlighted every time.

### Mobile Core Web Vitals (production build)
**Method.** 375 × 812, 4x CPU slowdown, 150 ms RTT, 1.6 Mbps down, 3 runs each. The preview pages call `notFound()` in production, and the proxy sends any portal page without a session (and without Supabase settings) to sign-in. So, for this run only: the two gates were lifted on disk and the proxy was given an early pass-through for exactly these two paths. Then `npx next build --webpack` and `next start -p 3124`. After measuring, `git checkout src/proxy.ts` and the two page files were restored from copies; `git status` showed none of them changed, and `npx next build --webpack` ran clean again. None of the patch is in any commit. INP is the slowest of the measured interactions (Event Timing, the same data `web-vitals` uses); TBT is long tasks after first paint.

Round 2, measured after cf43141 with the same temporary patch (both preview gates lifted, early proxy pass-through for the two paths), production build on port 3124. Then `git checkout src/proxy.ts`, both page files restored from copies, `git status` clean for `src/`, no `TEMP CWV` left in `src/`, and `npx next build --webpack` ran clean again.

| Page | LCP | CLS (load / after interacting) | TBT | INP |
|---|---|---|---|---|
| Review, flags state (Show me, open Skip, Keep the draft, open Edit the text, type in Title) | 1,012 to 1,024 ms | 0 / 0 | 122 to 127 ms | 56 to 104 ms |
| Review, posted state | 1,000 to 1,008 ms | 0 / 0 | 118 to 126 ms | not measured (nothing to press) |
| Email preview page | 992 to 996 ms | 0 / 0 | 109 to 149 ms | not measured |

Round 3 polish, measured after a571374 the same way (same temporary patch, production build on 3124). Then `git checkout src/proxy.ts`, both page files restored from copies, `git status src/` clean, no `TEMP CWV` in `src/`, and `npx next build --webpack` ran clean again.

| Page | LCP | CLS (load / after interacting) | TBT | INP |
|---|---|---|---|---|
| Review, flags state (same interactions) | 1,016 to 1,072 ms | 0 / 0 | 136 to 160 ms | 72 to 96 ms |
| Review, posted state | 1,004 to 1,024 ms | 0 / 0 | 92 to 172 ms | not measured |
| Email preview page | 988 to 992 ms | 0 / 0 | 97 to 131 ms | not measured |

TBT moves a lot between runs of the same page (the posted state, which round 3 barely touched, ranged 92 to 172 ms), so the flags-state rise of about 20 ms over round 2 is within that spread.

Round 1 (23a28d8) for comparison: flags state LCP 1,016 to 1,032 ms, CLS 0, TBT 69 to 82 ms, INP 64 to 80 ms. The flags-state TBT rose by about 50 ms with the new client code (quote matching, disclosure); the posted state and email page sit where round 1 had them.

LCP equals first paint on every run. The preview pages render the shell without a session, so these numbers cover the page’s own content and the shared shell, not a signed-in Supabase round trip.

### Other facts
- Page length (flags state): 6,447 CSS px at 375 (6,975 in round 1), 4,406 at 1440. Post and Skip are on screen at every scroll position below 1024 px, and from the end of the fields at 1440.
- Title is a 2-row textarea; at 375 the whole title shows once Edit the text is open.
- Motion: the page’s existing smooth scroll carries Show me to the quote (it follows the reduced-motion rule already in `globals.css`). Nothing else animates.
- Tests: full suite 3,133 passing (259 files) after a571374 (3,130 after 5bf555d, 3,120 after cf43141); `npx tsc --noEmit -p .` clean; eslint clean on the changed source files. The capture script fails the repo’s `no-require-imports` rule, as the earlier `design-review-*.cjs` scripts do.

## Facts sources
- Who reviews, the email address, the publish rules, the anti-goals and the timing (Monday 10:00 to Tuesday 23:00 job, Tuesday 9 AM reminder): `docs/superpowers/specs/2026-12-15-word-this-week-design.md` and `docs/superpowers/plans/2026-12-15-word-this-week.md`; reminder clock in `src/lib/portal/word-drafts/schedule.ts` and `vercel.json`.
- Email copy and subjects: `src/lib/portal/word-drafts/email.ts` (subjects in `report.json`: “Ready for your OK: The Word This Week: Illuminate (December 13, 2026)”, “Still waiting: …”, “This week’s Word didn’t get drafted (December 13, 2026)”).
- Page copy: `src/components/portal/forum/WordDraftReview.tsx`, `WordDraftForm.tsx`, `ForumScreen.tsx`. Quote matching: `src/lib/portal/word-drafts/quote.ts`. Decided time and name: `src/lib/portal/word-drafts/load.ts`.
- Post text: the December 13, 2026 portal post named above. No photos, no new claims; preview names in the forum list are the existing invented cast.

## Open items
- **Design Office**: round 3 came back SHIP from all three seats; the polish round above hasn’t been reviewed or stamped. The maker doesn’t stamp.
- **Real-phone check** (go-live item for Dwayne, per the ruling; not part of this pack): open a real email on his iPhone, follow the button, try Show me, Edit the text and the sticky bar with his thumb, and check the bar against the iPhone home indicator.
- **Inbox check** (go-live item for Dwayne, per the ruling; not part of this pack): the three emails in his real mail apps, including dark mode; this pack only emulates `prefers-color-scheme`.
- **Mac job output**: flags with quotes depend on the job writing `{ text, quote }` with text copied from its own draft. This pack uses fixtures; the job’s real output wasn’t checked.
- **Preview changes outside the new pages**: `?drafts=1` on the forum preview (round 1) and `?state=word` on the thread preview (round 2).
