# Design Canon review, round 2: KCLC portal "What’s new in the portal"

Reviewer: fresh Design Canon standards reviewer (not the maker). Evidence read: portal-changes.md, EVIDENCE.md, contrast.json, widow-check.json (flags: []), and renders changes-populated-1440, changes-populated-375-slice1, changes-empty-375-viewport-with-tabbar, home-whatsnew-portal-375-viewport-with-tabbar, icon-changes-4x.

## BLOCK (1 to 5): all pass
| # | Result | Evidence |
|---|---|---|
| 1 BLOCK | PASS | "The portal answers back: what staff ask for comes back as a dated line on one page, with the next ask one tap away." No colour, font or placement. Round 1 note fixed. |
| 2 BLOCK | PASS | Brief cites about 60 approved staff, phone use, church culture of in-person feedback, Dwayne's Dec 14 credit ruling. Header theme line "Manifest Growth · Manifest Provision · Manifest Impact" is KCLC's. |
| 3 BLOCK | PASS (close) | Logo covered, the theme line and staff-specific entries (Follow Kingsway, Super admins, Photos card on church Drive) still tie it to KCLC. Without the theme line it is generic. |
| 4 BLOCK | PASS | One message, what changed. Ask button is the brief's paired step. |
| 5 BLOCK | PASS (risk) | Credit removal is a written, defensible reframe. The "you asked" half is carried only by the header ask line, since no marker is built (pending client). |

## Idea and copy (6 to 13)
| # | Result | Evidence |
|---|---|---|
| 6 | PASS | 375 phone renders in context; gold dot on More/nav and the Home "New in the portal" row are the noticing devices. |
| 7 | FAIL | Still a standard changelog list. No element the viewer didn't expect. The "You asked" marker (the r1 suggestion) is not built. |
| 8 | PASS | No wit, nothing forced. |
| 9 | PASS | "Ask for a feature" and "Try it" read instantly (seen at 375 and 1440). |
| 10 | PASS | Ask line, title and body each add something. |
| 11 | PASS (close) | Bodies now state the benefit ("let people know what you think, without writing a whole reply"). Some titles still name a feature ("Search the forum"). |
| 12 | PASS | Dates now first-staff-visible commit times, listed in EVIDENCE.md; order matches (17:39 down to 08:51). Entry fact-checks are the maker's claim; I could not re-verify against source. |
| 13 | PASS | Plain staff language. |

One fail in 6 to 13 (#7), under the two-fail rework line.

## Craft (14 to 30)
| # | Result | Evidence |
|---|---|---|
| 14 | PASS | Each element has a job. |
| 15 | PASS | H1, Ask button, then date and cards (1440 and 375). |
| 16 | PASS | White cards on offwhite, clear. |
| 17 | PASS | Single column, 312 to 1080 at 1440, equal card padding. |
| 18 | PASS | H1 36/30 Georgia vs 16 px body; ratios 6.67 to 17.65. |
| 19 | PASS | Georgia plus Carlito, KCLC tokens. |
| 20 | PASS | Body measured in the 1440 render at about 65 characters a line (for example "Images in Files now show a small preview, and a Photos card at the end of the" is 77 incl. spaces; wraps earlier on most cards, 65ch cap visible). Close; check the Image thumbnails card. |
| 21 | PASS | widow-check.json flags empty across 9 runs; "live." widow gone (empty state now "New portal features will be listed here."). Curly apostrophes correct. |
| 22 | PASS | Dots checked on navy (9.50) and white (4.07, above the 3:1 non-text floor). |
| 23 | PASS | Gold = unread, burgundy = eyebrow, navy = action. |
| 24 | PASS | No images, N/A. |
| 25 | PASS | No people or testimonials. |
| 26 | PASS | Megaphone at 4x reads as a megaphone, with the dot clear of it; the spinner reading is gone. Still thin at 20 px; acceptable. |
| 27 | PASS | Home Portal row matches the card's other rows. |
| 28 | N/A | No data. |
| 29 | OPEN (pre-launch, client-owned) | Playwright emulation only. Real-phone check is recorded as Dwayne's pre-launch item. Not passed. Closes the day he checks it. |
| 30 | PASS | No trend used. |

Signed-in Core Web Vitals: also a pre-launch item, outside Canon, recorded as open.

## Round 1 fails
| R1 fail | R2 status |
|---|---|
| #7 Surprise | NOT fixed (marker ruled out pending client) |
| #20 measure | Fixed (65ch) |
| #21 "live." widow | Fixed (0 flags) |
| #26 spinner icon | Fixed (megaphone) |
| #29 real phone | Open, pre-launch, client-owned |
| Home row mismatch | Fixed (card reads CHANGES[0]; render shows "React to forum posts", the page's first entry) |
| Date confirmation | Fixed (commit times logged) |
| "Try it" accessible names | Fixed ("Try it: <title>", 8 stops recorded) |

## Remaining defects
1. #7: nothing unexpected on the page. Options: build the unnamed "You asked" marker if Dwayne approves, or the Head of Idea and Campaign rules an accepted exception for a utility screen.
2. #29: real-phone check open until Dwayne does it.
3. Minor: some titles name a feature, not a benefit (#11). Not a fail.
4. Minor: check #20 on the "Image thumbnails" card at 1440, which runs long.

## Scores
Idea 4, Ownable 4, Copy 4, Surprise 3, Craft 4 (Craft holds only if #29 closes before launch).

## Verdict
REVISE, narrowly. Surprise is 3, so the "every score 4 or higher" gate is not met. Everything else is fixed. Ship path: a ruling on #7 from the head of Idea and Campaign, and Dwayne's real-phone check before launch.
