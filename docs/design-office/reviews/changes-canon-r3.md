# Design Canon review, round 3: KCLC portal "What’s new in the portal"

Reviewer: fresh Design Canon standards reviewer (not the maker). Evidence read: portal-changes.md, EVIDENCE.md (Round 2 Fix B section), contrast.json, widow-check.json (flags: []), renders changes-populated-1440 and changes-populated-375-slice1. Commit cfeafc8, pack 140eb8b.

## BLOCK (1 to 5): all pass
| # | Result | Evidence |
|---|---|---|
| 1 | PASS | Unchanged idea sentence, no layout in it. |
| 2 | PASS | Brief facts unchanged; the new line uses the brief's own insight (staff asks must visibly come back). |
| 3 | PASS (close) | Theme line plus "3 of these began as staff ideas" now tie it to this church's staff culture; stronger than r2. |
| 4 | PASS | One message. The day line supports it, not a second claim. |
| 5 | PASS | The "you asked, it's here" half of the brief is now on the page (day line at 375 and 1440), with credit still removed per Dwayne's Dec 14 ruling. Round 2 risk closed. |

## Idea and copy (6 to 13)
| # | Result | Evidence |
|---|---|---|
| 6 | PASS | Unchanged. |
| 7 | PASS (close) | Name the element: the day line. A viewer expects a dated list; they get "3 of these began as staff ideas." It adds meaning, not decoration. Quiet (14 px subtext), so the surprise is modest. |
| 8 | PASS | No wit; nothing forced. |
| 9 | PASS | CTA unchanged and clear. |
| 10 | PASS | Day line adds a fact the entries don't repeat. |
| 11 | PASS | The line itself is a promise to staff: asking leads somewhere. |
| 12 | PASS (flag) | Count is a claim and needs a source. Pack says three entries carry `asked: true`, one being this page itself. Question for the maker/client: confirm each of the three began as a staff ask (the page itself included). Unverified by me. |
| 13 | PASS | Plain wording. |

## Craft (14 to 30)
| # | Result | Evidence |
|---|---|---|
| 14 | PASS | Day line has a job. |
| 15 | PASS | Order holds: H1, Ask, date, day line, cards. |
| 16 to 19 | PASS | Unchanged; no new face. |
| 20 | PASS | Day line is one short line; entry bodies still 65ch (1440 render). |
| 21 | PASS | widow-check.json flags empty across the re-shot runs; day line is one line at 375. Curly apostrophes intact. |
| 22 | PASS | New line checked on offwhite: #555566 on #f5f5f0, 6.67:1, 14 px (contrast.json, 375/768/1440). |
| 23 | PASS | Subtext colour reused, no new colour. |
| 24, 25 | PASS | No images. |
| 26 | PASS | Megaphone unchanged. |
| 27 | PASS | Home row matches. |
| 28 | N/A | |
| 29 | OPEN (pre-launch, client-owned) | Real-phone check. Not passed. |
| 30 | PASS | No trend. |

Signed-in Core Web Vitals: open, client-owned, pre-launch.

## Round 2 fails
| R2 item | R3 status |
|---|---|
| #7 Surprise | Fixed (day line) |
| #29 | Still open, client-owned |

## Remaining defects
1. #12: confirm the three "staff idea" entries are true, including the page's own entry. A false count would break trust, the page's whole point.
2. The new self-entry carries a placeholder 23:59 time the controller must set at release. Check it before launch; it sits first in the list, so a wrong time is visible.
3. The self-entry says "start a new thread in Ideas"; confirm Ideas exists and the button leads there.
4. #29 and Core Web Vitals, pre-launch.

## Scores
Idea 4, Ownable 4, Copy 4, Surprise 4, Craft 4 (Craft holds only if #29 closes before launch).

## Verdict
SHIP, conditional: on #12 confirmation (items 1 to 3) and the client-owned real-phone check before launch. No GATE or BLOCK failures.
