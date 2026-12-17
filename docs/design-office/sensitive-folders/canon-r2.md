# Design Canon review, round 2: sensitive folders (portal screens and four alert emails)

Reviewer: same fresh Canon reviewer as round 1. Read evidence.md (fix round 1, inbox, dark-mode and tab-order sections), strings.md, and the recaptured PNGs for every round 1 failure. Nothing edited.

## Result

Overall: not yet SHIP. Seven of the eight round 1 failures are fixed. One remains (#29, real-device check). No new failures. No BLOCK fails.

**Scores:** Idea 4, Ownable 4, Copy 4, Surprise 4, Craft 4 (held at 4, not 5, until #29 closes).

**Verdict: REVISE.** One fix, and it is evidence only: run the screens on a physical phone and the four emails in a real mail app, then record it in evidence.md.

## Round 1 failures re-checked

| # | Result | File and evidence |
|---|---|---|
| 6 | PASS | emails/email-1-person-added-inbox-390.png (and the other five -inbox-390.png files): inbox row with sender, subject and preview, then the opened message. Close: the subject truncates at "a new authenticator w…" and all four share the "Two-step sign-in" prefix, so the differentiator sits at the end of the line. |
| 9 | PASS | locked-again-390.png shows the banner plus the full lock card with code field and Unlock folder. unlock-paused-390.png now says "Try again after 8:17 p.m." (clock time, matching the banner). file-record-full-390.png puts the instruction beside Lock now. |
| 17 | PASS | admin-folders-sensitive-switch-on-1440.png: the switch sits in its own "Sensitive" column header between Name and Who can see it, aligned to the header. Hint sits under the name field. |
| 19 | PASS (close) | evidence.md, "Mono font on the setup key": the key is typed by hand and the mono separates 0/O and 1/l. A function reason, not brand character, but stated and defensible. setup-with-wait-line-390.png still shows three faces. |
| 20 | PASS | unlock-locked-390.png: record notice now body size (evidence.md: text-sm, 7.3:1). Reads at about 14 px. |
| 21 | PASS | emails/email-3-admin-changed-added-390.png: "account of Odette Fraser" holds together, address on its own line. access-record-1440.png: address breaks after "@" ("marcus.reid.pastoral.care@ / kclcministries.org"). Stranded check widened and still 0. |
| 22 | PASS (close) | emails/email-1-person-added-dark-390.png: text stays readable, but the navy band turns pale lilac and the gold line turns dark amber, so the lockup loses its brand colours. evidence.md admits it is an inversion approximation and no contrast check ran on dark renders. The check now exists; the lockup weakness is a known trade-off, not a fail. |
| 29 | FAIL | evidence.md: still 390 px Chromium emulation, an inbox mock and a CPU-throttled Playwright run. No physical phone, no real mail client. Tab order, focus rings and web vitals are good additions but are not a real-medium check. brief.md says staff use phones; this is the audience's medium. |

## New failures

None found. Checks made on the new renders:
- Copy changes ("tell Dwayne" in emails 1 and 2 and factorTooNew; email 1 sensitive line members and super admins only; "Unlocked with code"; recordNotice now lists code attempts, opens, downloads, uploads and deletes). The earlier honesty and ambiguity notes (#12, #13) are resolved. The record notice and the paused message are NEW and not approved by Dwayne; that is an approval matter, not a Canon failure.
- unlock-factor-too-new-390.png has no field or button, by design. The only next steps are wait or ask Dwayne; no contact route is shown. Acceptable for the audience, who know Dwayne.
- unlocked-banner-390.png and file-record-full-390.png: the INTERCESSION eyebrow sits about 12 px under the banner, tighter than other gaps. Cosmetic, not a fail.

## Full 30-question status after round 2

BLOCK 1 to 5: PASS. Idea and copy 6 to 13: all PASS. Craft 14 to 30: all PASS except #29 FAIL. #26 and #28 N/A.

Close passes carried over: #3 (ownable load rides on palette, crest, tagline and ministry vocabulary), #10 (padlock restates the heading, the body carries the action), #19, #22, #23 (burgundy also carries links and Delete).
