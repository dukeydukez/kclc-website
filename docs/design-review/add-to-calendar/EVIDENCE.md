# Add to calendar and the portal clock: evidence pack, round 5

Captured December 15, 2026 on branch `feat/portal-add-to-calendar` (through 9fe1af5, local, not pushed). Status: round 3 came back SHIP from the Idea head and screen-motion; canon was REVISE pending a real-phone check, now done (below). One copy line changed after that check. The maker doesn't judge or approve.

## Piece
Two small additions inside the KCLC staff portal. This isn't a campaign.

1. **Add to your calendar** card on every event page (below Details, above Actions). There are two secondary buttons, **Google Calendar** (opens Google's create-event page prefilled, in a new tab) and **Apple or Outlook** (downloads a one-event `.ics` file). A help line follows: "It’s a copy, so if the event changes, your calendar won’t. To keep every staff event current, use the calendar link on your account page." A proposed event shows, in semibold navy directly under the card title and before the buttons (so it’s read and tabbed to first): "This event isn’t approved yet. If it’s declined, delete it from your calendar." The link goes to `/portal/account#calendar-link`, the existing private subscription feed. A repeating event shows, above the buttons in the same semibold navy (after the proposed warning when both apply): "On a phone, tap Apple or Outlook to get every date. Google adds only the first one." Its help line then opens "Apple or Outlook adds every date in the series." Declined events get no card.
2. **Portal clock**, in Toronto time. In the desktop sidebar it sits under the Kingsway wordmark: the date as an eyebrow (12 px, semibold, tracked caps, white/70), then the time in Georgia display at 24 px, white, tabular numerals. In the phone top bar the time alone (14 px regular, white/60, so it reads as information, not a link) sits left of Account. It turns over exactly on the minute, refreshes when a tab comes back into view, isn't an ARIA live region, and renders nothing until mounted (no server/browser mismatch).

Two What’s New entries announce them (render: `whats-new-entry-{375,1440}.png`): "Add an event to your own calendar" and "See the time at a glance".

## One-page brief
About 60 approved KCLC staff use the portal, mostly on phones. Dwayne asked for both on December 15, 2026: "I want to be able to add a single calendar event to my personal calendar" and "add a clock somewhere so someone can see the time".

**Insight chain, add to calendar:**
- Staff live in their own phone calendar, not the portal. Why does that matter?
- Because an event they can't see on their phone at 6 pm doesn't exist for them, and they miss it or text someone to ask. Why not just the subscription feed?
- Because the feed is all-or-nothing and takes setup. Most people want *this one* rehearsal or meeting, now, in one tap. Why tell them about the feed anyway?
- Because a one-time copy goes stale when an event moves, and the people who rely on it most are the ones who'd be caught out. The help line names the trade-off and points to the fix.

**Insight chain, clock:**
- Staff plan by the church's clock: services, rehearsals, deadlines in Toronto time. Why show it in the portal?
- Because the portal is where they check what's next, and "what's next" means nothing without "what time is it now". Why Toronto, not device time?
- Because the calendar shows Toronto times. A clock that agrees with the calendar is the one that helps, and staff are in Toronto anyway.

**Audience feeling:** "That's in my calendar now," and on any screen, "I know where I am in the day."
**Action:** tap a button; glance at the clock.
**Constraints:** KCLC tokens only (navy, burgundy, gold, white); Georgia display, Carlito/Calibri body; tap targets at least 44 px; no `transition-all`; Canadian English, no em dashes; curly apostrophes in UI; staff only (RLS decides what each person can download).

## Idea
**Put the church's schedule into the day each staff member already runs by.**

## Touchpoints
| Where | What staff see | Job |
|---|---|---|
| Event page card | Google Calendar, Apple or Outlook, help line | Copy this one event into their own calendar |
| Account page feed (existing) | Private subscription link | Keep every event current; the card points here |
| Sidebar and top bar clock | Toronto date and time | Know where they are in the church's day |
| What’s New | Two entries | Tell staff both exist |

## Renders (all in this folder; 2x device scale)
- Event page: `event-375-full.png`, `event-768-full.png`, `event-1440-full.png`; with the card in view: `event-{375,768,1440}-viewport-card.png`.
- Card close-ups: `card-375.png`, `card-768.png`, `card-1440.png`.
- Clock in context (Home): `home-{375,768,1440}-viewport.png`; close-ups: `clock-{375,768,1440}-closeup.png`.
- Keyboard focus on the first card button (card shot taken while focused): `focus-375-google.png`, `focus-1440-google.png`.
- Repeating event (weekly worship team rehearsal, `?kind=repeating`): `repeating-{375,1440}-full.png`, `repeating-card-{375,1440}.png`, focused: `focus-{375,1440}-repeating.png`.

Preview note: the preview Home is pinned to Monday, January 4, 2027 for its content, while the clock reads the real time (Tuesday, December 15). Live, both read today. The red "N" bubble at the bottom left is the Next.js dev indicator, not part of the portal.

## Measurements (`report.json`)
- **Contrast (WCAG):** button labels 17.65:1, account link 10.63:1, proposed warning 17.65:1, help line 7.3:1 (14 px regular), sidebar date eyebrow 8.99:1 (12 px semibold on navy), sidebar time 17.65:1 (24 px), phone bar time 6.93:1 (14 px regular, white/60 on navy; AA needs 4.5:1).
- **Stranded words and overflow** (shared checker from `design-review-whats-new.cjs`): 0 issues on the event page and Home at 375, 768 and 1440, and on the repeating event at 375 and 1440.
- **Layout shift (CLS, browser layout-shift entries, dev server):** Home 0.0005 at 375 and 0.0002 at 1440; event page 0 at both. Round 1 found 0.045 on Home at 375: before the web font loaded, the wider fallback font wrapped "Staff Portal  Beta" onto two lines next to the reserved clock box, and the header jumped from 84 to 68 px. Fix: that line is now `whitespace-nowrap`. Frame-by-frame traces show nothing moves when the clock mounts (the clock box keeps its size before mount).
- **Repeating event:** Google link: `recur=RRULE:FREQ=WEEKLY;UNTIL=20270429` with `ctz=America/Toronto`, `dates=20270303T190000/20270303T210000`. The .ics uses `UNTIL=20270430T035959Z`, the last second of April 29 in Toronto (EDT), as RFC 5545 requires for a time-zoned start.
- **Keyboard:** Tab reaches "Google Calendar (opens in a new tab)", then "Apple or Outlook (downloads a calendar file)", then the account-page link, in reading order. The focus ring is the portal's standard navy outline; see the focus shots.
- **Tap targets:** both buttons use the shared `buttonClass` (min-height 44 px).
- **Motion:** none added. The clock swaps text once a minute with no animation.
- **Captions:** no video.
- **Production speed (round 3):** `next build` then `next start`, Chrome emulating a phone at 375 px with Lighthouse's mobile throttling (4x CPU slowdown, 150 ms round trip, 1.6 Mbps down), three runs per page. Interactions: a tap on the card's help text, then two Tab presses.

  | Page | LCP (runs) | CLS | INP |
  |---|---|---|---|
  | Home | 1020, 980, 992 ms | 0 | 40, 40, 32 ms |
  | Event | 960, 968, 964 ms | 0 | 32, 32, 32 ms |

  All are inside the "good" thresholds (LCP under 2.5 s, CLS under 0.1, INP under 200 ms). Method note: production serves no preview pages and the real pages need a staff sign-in, so for this run only the preview gate was lifted by a temporary local edit (three lines, never committed, reverted, then a clean build passed). Measured with the browser's own Performance APIs, not the Lighthouse CLI, which isn't installed here.
- **Real phone (Dwayne's iPhone, Safari, December 15, 2026, over local Wi-Fi to the dev server):** bar time "9:09 AM" next to Account reads clearly; Google Calendar on a one-off event opened prefilled (title with "(Proposed)", Friday, March 19, 2027, 6:30 to 9:30 PM, Main sanctuary). On a repeating event, Google's phone sheet showed "Does not repeat": Google's mobile page ignores the repeat in the link. Desktop Chrome on the same link showed "Weekly on Wednesday". Not tested on the phone: the Apple or Outlook download (the preview event is a fixture; needs a real event after deploy).
- **Dev console:** four `PortalEnvError` logs (What’s New unread, shell admin, plans and "me" checks) because the preview has no Supabase environment, plus Vercel Analytics blocked by the local CSP. Both predate this branch; none is a hydration error from the clock.

## Round 1 defects and what changed
| Defect | Fix |
|---|---|
| Proposed events could be copied with no warning | Semibold navy line on proposed events |
| Help copy long and passive | Rewritten: "This is a one-time copy. If the event changes, your calendar won’t." |
| Download button didn't say it downloads | Screen-reader text "(downloads a calendar file)" |
| Bar time looked like a link | Dropped to white/60, regular weight |
| Clock could shift the header | Box keeps size before mount; wordmark line no longer wraps (CLS above) |
| No repeating-event proof | Preview fixture and shots, Google `recur` captured |
| Clock missing at 768/1440; focus ring not shown at 375 | Recaptured |
| Idea not one sentence | Rewritten above |

## Round 2 defects and what changed
| Defect | Fix |
|---|---|
| "One-time copy" beside "every date" read as one date; two sentences opened with "This" | Line is now "It’s a copy, so if the event changes, your calendar won’t." for single and repeating events alike (tests pin both) |
| Proposed warning came after the buttons in reading and Tab order | Moved under the card title, above the buttons (test pins the order); `card-*`, `focus-*` recaptured |
| LCP and INP not measured | Production run above |
| No real-phone check | Done by Dwayne (above) |

## Found in the phone check, and fixed
| Finding | Fix |
|---|---|
| Google on a phone saves only the first date of a series | Repeating events now say "On a phone, Google adds only the first date, so use Apple or Outlook." What's New says the same |
| Desktop Google showed "until Apr 30" for an April 29 end (it reads the UTC UNTIL by its UTC date) | The Google link now sends the plain Toronto date (`UNTIL=20270429`); Dwayne re-checked: "until Apr 29, 2027". The .ics keeps the exact UTC form RFC 5545 requires |

## Facts and consent
No claims, numbers or photos. Event content is the existing preview fixture (fictional). No people's likeness is added.

## Round 4 defects and what changed
| Defect | Fix |
|---|---|
| Phone line sat below the buttons, so phone users could tap Google first | Moved above the buttons in semibold navy: "On a phone, tap Apple or Outlook to get every date. Google adds only the first one." Proposed warning first when both apply; tests pin both orders |
| Help line opened "This adds every date", false on a phone | Now "Apple or Outlook adds every date in the series. It’s a copy, so…" |
| What’s New advice in brackets, "for those" vague | "For a repeating event on a phone, use Apple or Outlook: Google adds only the first date." Render supplied |

## Still open after deploy
The Apple or Outlook download on a real event, on an iPhone. Phone users of repeating events now depend on it, so it's checked and logged in the ledger before staff are pointed to the feature.

