# Design Canon review, round 1: sensitive folders (portal screens and four alert emails)

Reviewer: fresh Canon standards reviewer. Evidence read: brief.md, evidence.md, strings.md, machine-checks.json, focus-and-motion.json, emails/email-checks.json, all 36 portal PNGs and all 10 email PNGs (390 and 1440).

## Result in the Canon output format

**BLOCK fails (Q1 to 5): none.** Concept stands.

**Other fails**
- #6 FAIL: emails are shown only as bare HTML pages (emails/email-*-390.png, -1440.png). No inbox or phone mock, so no proof the four near-identical "Two-step sign-in: ..." subjects stand out among neighbours.
- #9 FAIL: locked-again-390.png and locked-again-1440.png say "Enter your code to keep going" but show no code field and no button. The only exit is "All folders". The next step isn't clear.
- #17 FAIL: admin-folders-sensitive-switch-on-1440.png. The Sensitive switch sits at about x 760, aligned to none of the table columns (816, 937, 1133) and to no stated rule.
- #19 FAIL: setup-with-wait-line-390.png. Serif headings, Lato body and a monospace setup key make three faces. The mono has a functional reason (I/1/O/0) but none is documented.
- #20 FAIL: unlock-locked-390.png. The recordNotice, the line the brief says must be plain, is 12 px grey, the smallest text on the card (machine-checks.json, size 12). Body is 14 px.
- #21 FAIL: emails/email-3-admin-changed-added-390.png and email-extra-admin-changed-removed-390.png. The no-break binding pushes "Odette" onto the previous line and splits her name ("Odette / Fraser (email)."). access-record-1440.png breaks marcus.reid.pastoral.care@kcl / cministries.org mid-domain.
- #22 FAIL: colour is shown on light only. No dark-mode or mail-client render of the navy and gold email header.
- #29 FAIL: every PNG is a Chromium 390 px viewport, not a physical phone or a real mail client. (Memory notes Dwayne's phone checks are still open.)

**Pass:** 1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 13, 14, 15, 16, 18, 23, 24, 25, 27, 30. N/A: 26, 28.
Close passes: #3 (ownable load rides on the palette, crest, "Manifest Growth" line and Altar Call/Intercession vocabulary; the padlock card itself is generic), #10 (padlock restates "This folder is locked"; the body carries the action), #12, #13 (see notes).

**Scores:** Idea 4, Ownable 4, Copy 4, Surprise 3, Craft 3.

**Verdict: REVISE.** Two fails in the Idea/Copy group (#6, #9) also trip the "two or more = rework" gate. #6 is an evidence gap, #9 is a real gap.

Fixes: (1) show the code field or a "Enter code" button under the locked-again banner, or capture the real re-render if one exists; (2) mock the four emails in an inbox list and in Gmail/Apple Mail, light and dark; (3) set the record notice at 14 px; (4) stop bindEnd splitting names, bind first name to surname instead; (5) allow the email address to break at "@" or "." rather than mid-word; (6) align the admin switch to a column or stack it with the hint; (7) record the mono-key reason in the brief; (8) phone test on a real device.

## Question by question

| # | Result | File and evidence |
|---|---|---|
| 1 BLOCK | PASS | brief.md: "A locked folder that asks for the one code you already carry, says plainly what it records, and locks itself again." No colour, font or placement. |
| 2 BLOCK | PASS | brief.md facts table: altar call and intercession lists as pastoral records, 15-minute unlock, pastors' approval Dec 16, 2026. unlock-locked-390.png shows Altar Call / Intercession. |
| 3 BLOCK | PASS (close) | Covering the Kingsway crest, setup-with-wait-line-390.png still carries "Manifest Growth · Manifest Provision · Manifest Impact"; unlock screens carry Altar Call, Intercession and the navy/gold/burgundy set. A rival church would have to rework them. The lock card shape alone is generic. |
| 4 BLOCK | PASS | unlock-locked-*.png: one message (enter code), one button. Emails: one event, one instruction each. |
| 5 BLOCK | PASS | brief.md audience need: locked, what to type, why a refusal happened. Covered by unlock-wrong-code, -paused, -factor-too-new, -no-factor, file-record-full, file-missing. Gap on "locks again" is logged under #9. |
| 6 | FAIL | Portal context is real (files-library-locked-card-390.png: padlock plus burgundy "Needs your code" separates the Altar Call card from its neighbours). Emails: no inbox mock, subjects share a prefix. |
| 7 | PASS | Expected a bare code prompt; got an honest "we record your name and the time" line on the card (unlock-locked-390.png). |
| 8 | PASS | No wit present, nothing forced. |
| 9 | FAIL | locked-again-390.png and -1440.png: instruction with no field or button. Also unlock-paused-*.png: disabled button, "Wait 15 minutes" with no clock time, while the unlocked banner does show one. |
| 10 | PASS (close) | Padlock and "This folder is locked" repeat each other (unlock-locked-390.png); the body line adds what to do, and the library card icon plus "Needs your code" divide the work well. |
| 11 | PASS | "This folder is locked", "A new authenticator was added": each states the point staff need. |
| 12 | PASS (close) | Every number traces to strings.md sources (15 min, 5 attempts, one-day wait, 200 rows). Four emails and three messages are marked APPROVED. Note: recordNotice says "open this folder or a file", but the record also logs code attempts, uploads and deletes (access-record-1440.png). Understates, not overpromises. Also email 1 tells any person about sensitive folders, while the in-portal wait line is limited to members (approved as written; flag for Dwayne). |
| 13 | PASS (close) | Plain wording. "Entered code" in the record (access-record-1440.png) next to "Code attempt" and "Wrong code" is ambiguous; "Correct code" would read better. Unapproved string. |
| 14 | PASS | Each element has a job. Close: the identical Sensitive hint repeats under every ministry folder (admin-folders-sensitive-switch-on-390.png). |
| 15 | PASS | unlock-locked-1440.png: heading, field, button, notice. unlocked-banner-1440.png: banner, title, files. |
| 16 | PASS | Cards and banner separate cleanly at thumbnail size. |
| 17 | FAIL | admin-folders-sensitive-switch-on-1440.png: switch floats off-grid. Rest of the portal holds the 312 px left edge. |
| 18 | PASS | Size and weight steps are clear. Min contrast 6.67:1 (machine-checks.json). |
| 19 | FAIL | Three faces on the setup page; mono reason undocumented. Emails use two (Georgia, Calibri/Arial fallback). |
| 20 | FAIL | Record notice 12 px (unlock-locked-390.png). Measure and leading are fine. |
| 21 | FAIL | Curly apostrophes are correct, no widows (stranded = 0). Defects: split name in email 3 and extra at 390; mid-domain address break in access-record-1440.png. |
| 22 | FAIL | Light only. Emails not checked in dark mode or a mail client. |
| 23 | PASS (close) | Navy = shell/action, gold = lock and highlight, burgundy = accent and refusal (brief.md). Burgundy also carries links and Delete, which dilutes "refusal". |
| 24 | PASS (close) | No mood imagery or stock. Padlock is a functional state sign; crest is client-specific. |
| 25 | PASS | Dummy people and .test addresses declared in evidence.md. QR is a labelled fixture. |
| 26 | N/A | No new mark. Crest is existing identity. |
| 27 | PASS | Four emails share one frame and differ in body; screens share one card system. |
| 28 | N/A | No chart. Access record table is plain, newest first. |
| 29 | FAIL | Chromium viewport captures only (evidence.md). No device or mail-client check. Tap targets all 44 px or more; focus rings solid 2 px; reduced-motion verified (focus-and-motion.json). |
| 30 | PASS | No trend effect. |
