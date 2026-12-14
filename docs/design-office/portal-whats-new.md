# Design Office evidence pack: KCLC staff portal, What's New, forum search and portal search

Status: not yet reviewed. Built on branch `feat/portal-whats-new` (local, not pushed), HEAD 9645550 (round 2: fixes from round 1 in 0ceec49 and 9645550, re-shot evidence in bc0f49c). The maker doesn't judge or approve.

## Piece
Four things in one round, all daily-use tool screens inside the staff portal. Not a campaign.
1. **Unread dots**: a small gold dot on Updates, Calendar and Forum in the desktop sidebar and the phone tab bar, plus a dot on More when a section inside it has news. A dot clears when you open that section.
2. **The Home card "New since your last visit"**: up to three new items (update, event, thread) with a stamp, "and N more", a "Mark all as seen" button, and "You're all caught up." when there's nothing new.
3. **Forum search**: a search field on the forum list. When a search is active, a visible "Threads matching “q”" heading and a Clear search link appear, plus a "No threads match “q”." empty state.
4. **Portal search**: a search box on the Home card that stays visible when you're all caught up. It leads to `/portal/search`, with results grouped as Updates, Events and Forum (up to 10 each), a "See all forum results" link, and too-short, nothing-matches and error states.

## One-page brief
About 60 approved KCLC staff use the portal, most of them on a phone and only a few times a week. Their honest question when they open it is "what did I miss since Sunday?" Until now the answer meant tapping through three sections.

**Insight chain:**
- Staff don't check the portal often. Why?
- Because opening it doesn't tell them whether anything changed. Why does that matter?
- Because a tool that might have nothing new feels like a chore, so they wait for someone to text them instead. Why?
- Because the church already runs on word of mouth, and the portal only wins when it's quicker than asking a person.

So the portal has to answer "what's new for me" in the first second, and "where was that thing" in the second.

**Audience feeling:** caught up at a glance, with nothing to hunt for.
**Action:** open the one new thing, or search for what they half-remember.
**Constraints:** KCLC tokens only (navy, gold, burgundy, offwhite, subtext, silver); Georgia display and Carlito/Calibri body; tap targets of at least 44px; no `transition-all`; Canadian English, no em dashes; KJV for scripture (none in this round).

## Idea
No new idea. The round carries Phase 1's passed idea sentence, as Phase 2 and the pictures round did:

**Frame every staff task with the month's theme, so planning reads as part of the year Kingsway set together.**

What's New adds one supporting ingredient: the portal tells you what changed since you were last here, in KCLC's gold, so "together" also means "kept up to date". The gold dot echoes the gold accent the portal already uses for the current-section marker. The maker didn't add a theme line anywhere new.

| Touchpoint | How it carries the idea, or why it doesn't | Render |
|---|---|---|
| Home card | Sits under Home's existing theme greeting, in the same white card style as the other Home cards. Search box below the items | `home-items-*`, `home-overflow-*`, `home-caught-up-*` |
| Unread dots | Shell furniture, no theme. A gold dot that isn't colour-only: each dotted link has an sr-only "new" label | `home-unread-dots-*`, `nav-focus-dotted-*` |
| Forum search | Forum list keeps its theme line under the h1 (Phase 2); search sits under the category tabs | `forum-search-results-*`, `forum-search-nomatch-*` |
| Portal search page | A utility page: no theme line, the same call as the settings pages in Phase 2 | `search-results-*`, `search-too-short-*`, `search-nothing-matches-*`, `search-error-*` |

## Renders and machine checks
Every screenshot (33, at 375, 768 and 1440) is in `docs/design-review/whats-new/`, listed in its `EVIDENCE.md`.
- The stranded-word and overflow check found zero flags in 30 runs (`widow-check.json`).
- Dev-server proof (curl 200s) and the capture method are recorded there too.

Known gaps:
- Chrome only.
- Fixture data.
- No real-phone check yet. Canon #29 stays with Dwayne, as in earlier rounds.

## Facts and consent
No claims, numbers or photos of people. All names and titles in the renders are preview fixtures.

## Source
- Plan: `docs/superpowers/plans/2026-12-14-whats-new-panel.md`.
- Components: `src/components/portal/home/WhatsNew.tsx`, `src/components/portal/search/`, `src/components/portal/forum/ForumScreen.tsx` and the PortalShell/PortalFrame nav.
- Tokens: `src/app/globals.css`.
