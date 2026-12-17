# Screen and Motion review, round 2: sensitive folders (screens and four alert emails)

Reviewer: same standards reviewer as round 1, re-checking against the fix round 1 pack (HEAD 78f52fa). Read: evidence.md, strings.md, tab-order.json, web-vitals.json, email-checks.json, email-inbox-checks.json. Opened: locked-again, unlock (locked, paused, too-new, no-factor), setup (1440 and 390), access record (1440 and 390), unlocked and record-full banners, admin folders (390, 1440, tab-order overlay), and the emails (1, 3, 4, extra, inbox, dark). Nothing edited.

## Result (house format)

**BLOCK fails:** none. #4 N/A, #17 PASS, #18 N/A, #19 PASS.

**Other fails**
- NEW, Craft: `access-record-390.png` strands the word "up". "Folder: Intercession prayer requests and pastoral follow- / up" breaks at the hyphen, in both Pastor Marcus Reid rows. evidence.md reports 0 stranded for this capture (101 elements checked), so the widened script still misses a bold-label line.

**Round 1 items**
- #14 PASS. #20 PASS. Stranded "out." PASS. Split names PASS. 12 px privacy line PASS. Mid-word email break PASS.

**Pass:** 13, 14, 15, 16, 17, 19, 20. **N/A:** 1 to 12 and 18, same reasons as round 1.

**Scores:** Idea 4, Ownable 4, Copy 4, Surprise 4, Craft 4.

**Verdict: REVISE (small).** One fix: bind "follow-up" (or the whole folder name) in the access record at 390 and rerun the stranded check against `access-record-390.png`. Everything else clears.

---

## Appendix: re-checks with measured values

| Item | Verdict | Measured value, file |
|---|---|---|
| #14 locked-again dead end | PASS | `locked-again-390.png` and `locked-again-1440.png` now show the banner plus the full lock card: 6-digit field, "Unlock folder", record notice. Tab order Account > All folders > code > Unlock folder (`tab-order.json`, locked-again-390: 5 stops, 0 without a ring, 0 out of order; 1440: 3 stops). One action on screen. |
| #20 Web Vitals, production | PASS with caveat | `web-vitals.json`, 12 runs (6 screens x mobile and desktop, median of 3): max LCP 108 ms, max CLS 0, max INP 48 ms (Copy setup key), max TBT 10 ms. Limits 2500 ms, 0.1, 200 ms. Mobile used 390 x 844 with 4x CPU slowdown. Caveats stated in evidence.md: Playwright and PerformanceObserver, not Lighthouse; patched copy of the preview routes on localhost; no network throttling; fixture data, so real Supabase fetches are not in these numbers; copy predates the "tell Dwayne" wording. Fine for the gate, worth a field check after launch. |
| #20 keyboard, every screen | PASS | `tab-order.json`, 34 captures (17 screens x 2 widths): 0 stops without a focus ring, 0 stops under 44 px, `outOfOrder` empty on all. Numbered overlays e.g. `tab-order-admin-folders-sensitive-switch-on-390.png`. Admin switch now has the name "Sensitive folder: {folder}" in tab-order labels ("Sensitive folder: Alta", "Sensitive folder: Hosp"), which closes my round 1 empty-label note. Paused and too-new hide or disable the field, so the stop list shrinks (1 stop at 1440), which is correct. |
| Stranded "out." on setup intro | PASS | `setup-with-wait-line-1440.png` and `setup-without-wait-line-1440.png`: intro now ends "...if your password ever / gets out." (two words, SETUP_INTRO bound). 390 renders end "password ever gets out." on one line. |
| Split names | PASS | "Altar Call" whole on every unlock render (`unlock-locked-1440.png`: "...to open / Altar Call for 15 minutes."). Emails: "Odette Fraser" and "Odette Fraser's" whole in `email-3-admin-changed-added-390.png`, `email-4-admin-unledgered-1440.png`, `email-extra-admin-changed-removed-390.png`. Cost: a short, gappy first line at times (email 4 at 1440, "If they didn't, treat" then "Odette Fraser's account..."). Acceptable. |
| 12 px privacy line | PASS | Now body size, 14 px, 7.3:1 on white (evidence.md, strings.md recordNotice text-sm). Visible in `unlock-locked-390.png`, `unlock-no-factor-390.png`, `locked-again-390.png`. Wording is longer (3 lines at 390) and unapproved, marked NEW in strings.md; copy approval is not a screen-motion gate. |
| Mid-word email break | PASS | `access-record-1440.png`: "marcus.reid.pastoral.care@ / kclcministries.org", break after "@" only. `access-record-390.png`: whole address on one line, 0 overflow. |
| #17 contrast | PASS | evidence.md: lowest text ratio 6.67:1 ("3 files", `file-missing-1440.png`), 0 fails across 34 screens; emails min 9.5, 0 fails across 12. My samples: record-full line gold rgb 232,184,32 on navy rgb 19,21,55 about 9.5:1 (`file-record-full-390.png`); disabled Unlock button white on rgb 113,114,134 = 4.72 (`unlock-paused-390.png`). Dark-mode email approximation (`email-1-person-added-dark-390.png`): tagline rgb 120,72,0 on rgb 228,230,255 = 6.26:1. |
| #19 reduced motion | PASS | focus-and-motion.json re-run in fix round 1, per evidence.md: no animation, text unchanged over 2.5 s, transitions collapse under reduce. Record-full message and locked-again flip add no motion. |
| Overflow and taps | PASS | 0 of 34 screens overflow; 0 taps under 44 px; mid-width folders runs at 700, 768, 1024, 1280 added to the spec. |

## New findings

| Finding | Where | Weight |
|---|---|---|
| Stranded "up" after the hyphen break in "follow-up" | `access-record-390.png`, Folder line, two rows; the one-folder view is clean | FAIL, Craft, small fix |
| Email 1 differs by reader: 1 (with one-day-wait line) and 1b (without) | `emails/email-1-person-added-390.png`, `email-1b-person-added-no-sensitive-line-390.png` | PASS. 1b reads cleanly, no stranded words. |
| Dark-mode approximation turns the navy lockup pale lilac and the gold tagline amber | `emails/email-1-person-added-dark-390.png` | Note only. Approximation, not a real client; brand colour is lost in forced dark but body text stays legible, and the email declares light colour-scheme. |
| Admin folders card layout now holds up to 1280 px, table at 1440 with a "Sensitive" column | `admin-folders-sensitive-switch-on-1440.png` and `-390.png` | PASS. Switch visible, hint under the folder name, accessible name set. |
| Record full now sits in the unlocked banner beside Lock now, gold line on navy | `file-record-full-390.png` | PASS. Reachable, one context. |
| Paused shows a clock time ("Try again after 8:17 p.m.") and disables the field | `unlock-paused-390.png` | PASS. NEW copy, not approved. |
| "ask Dwayne" and "tell Dwayne" in emails 1, 2 and the too-new message | `emails/email-1-person-added-390.png`, `unlock-factor-too-new-390.png` | Not a screen-motion question. Recorded in strings.md as Dwayne's decision of Dec 16 20:00. |
