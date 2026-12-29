# Design Office review, round 2: screen and motion standard, KCLC staff portal Phase 2 (HEAD 1b825fe)

I'm the round 1 reviewer (`phase-2-screen-motion-r1.md`), rechecking my own list against `screen-motion.md`. I didn't make the work.

## What I checked

I read the pack's "Design Office round 1: fix wave 1" section and opened the raw files myself:
- all 12 Lighthouse JSONs;
- `phase-2-keywalk.json`, every stop on all 11 routes;
- `phase-2-measure.json`, regenerated at 04:56 with the new strands column;
- the `<head>` of `digest-staff.html`.

Renders I opened:
- admin Ministries, full page at 390;
- the digest (staff) at 390, fold;
- new thread at 390, fold.

**Discipline row:** Website (Q14 to 17, 19, 20). The email is held to 15 to 17. Q1 to 13 and Q18 are N/A.

**Unreviewed (still pending in the pack):**
- `/events`, filled and empty (Task 10);
- the admin digest preview (Task 8).

## Verdict

**BLOCK items: none failed.**
- **#17 PASS.** The worst text is still the disabled "Save member" at 4.68:1, and disabled controls are exempt. Everything else is 6.67:1 or better, and the email is 7.3:1. Every focus indicator clears 3:1; the lowest is 5.47:1.
- **#19 PASS.** Phase 2 adds no motion since round 1. The two transitions carry `motion-reduce:transition-none`, and nothing flashes.

**#20 PASS (lab), with a condition.**
- **Lighthouse.** I confirmed all 12 JSONs. Forum, thread `?state=attachments`, plans and offboard `?state=done` each score Performance 100 and Accessibility 100. LCP is 753 to 754 ms, CLS is 0 and TBT is 13 to 20 ms.
- **Best Practices is 92 to 96.** Every route loses points to the off-Vercel `/_vercel/insights` 404. Thread and plans also log an `inspector-issues` entry for the Zod CSP probe. Neither is a design defect.
- **Keyboard walks.** I confirmed every walk at 390:
  - 11 routes, 226 stops, and every walk leaves the document;
  - no traps, and no stop without an indicator;
  - 0 stops hidden under the bar;
  - the tightest clearance above the tab bar is 5 px, on the new-thread message box.
- **e2e.** The pack reports 123 passed and 0 failed with no stop caps, plus the scrim test. I accept that as reported; I didn't re-run it.
- **The condition:** rerun Lighthouse on the Vercel preview before the pilot.

**#15 PASS.**
- The admin controls measure 44 px: admin Ministries now reports no tap target under 44 at 390 or 1440.
- "Add ministry" is the navy primary.
- The sub-nav sits in two rows of three (I saw it in the render).
- The email band now carries the Kingsway lockup in Georgia and gold.
- One off-token value remains: the default focus ring (defect 1 below). It passes contrast, so it doesn't fail the question.

**Other passes:**
- **#14:** forum and plans now carry the theme line under the h1, and each still has one action above the fold.
- **#16:** the email band now matches the portal masthead, so the one touchpoint outside the portal is ownable too.

**Scores:** Idea 4 · Ownable 4 · Copy 4 · Surprise 4 · Craft 4

**Verdict: SHIP on the screen and motion standard.** Every BLOCK passes, all five scores are 4, and every round 1 defect is fixed. Defects 1 to 3 below are minor and don't hold the stamp.

## My round 1 defects

| # | Status | Evidence I checked |
|---|---|---|
| 1 Lighthouse, keyboard, e2e | Fixed (lab) | Lighthouse JSONs and keywalk JSON, as above |
| 2 Admin controls under 44 px | Fixed | Measure: no taps under 44 on admin Ministries; the render shows 44 px inputs, selects and buttons |
| 3 "Edit details" 20 px | Fixed | Off the tap list; the render shows a 44 px row |
| 4 Gold "Add ministry" | Fixed | Navy in the render; the other admin primaries follow through the shared class |
| 5 "Audit log" alone on a row | Fixed | 3x2 grid in the render, each link 44x44 |
| 6 Email head and lang | Fixed | `<html lang="en">`, title, and `color-scheme` / `supported-color-schemes` set to light, all in the HTML |
| 7 Email band | Fixed | "Kingsway" in Georgia over gold "STAFF PORTAL", in the 390 render |
| 8 Mixed link styles | Fixed | Item titles are bold and underlined |
| 9 Raw Markdown hint | Fixed | The hint is in plain words, with the syntax behind "Formatting help" |
| More-sheet scrim | Confirmed | e2e scrim test (as reported) |

## Open defects (minor)

| # | Route | Width | Defect | Fix |
|---|---|---|---|---|
| 1 | "Skip to content" on every route; admin sub-nav links (Approvals, People, Ministries, Folders, Key dates, Audit log) | 390 and 1440 | 47 stops show the browser's default 1 px blue ring (rgb 0,95,204, offset 1 px). It's 5.47:1, so it passes, but it's off-token next to the navy 2 px ring on 102 other stops. | Add `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy` to the skip link and the AdminNav link class. On the navy bar, the skip link uses the gold ring, as the masthead links do. |
| 2 | `/portal/preview/forum/new?category=prayer-and-needs` | 390 | The message box clears the tab bar by only 5 px when focused. It's visible, but it's the tightest stop in the walk. | Add `scroll-padding-bottom` equal to the tab bar height plus 16 px, so focused fields land at least 16 px clear. Use the same fix Phase 1 used, if its value is smaller. |
| 3 | Keyboard walk | 1440 | Only 390 was walked. Phase 1 walked both widths. | Run `keywalk.mjs` at 1440 on forum, thread `?as=admin` and admin Ministries, and log it in the pack. |

**Noted, not mine to rule (canon's lane):** the digest at 390 breaks "Palm / Sunday (blackout)" across two lines. A non-breaking space inside the key date label would fix it.

## Open conditions before the pilot
- Lighthouse rerun on the Vercel preview.
- Real-phone check.
- Real inbox test: Gmail on iPhone, Outlook on Windows, including the Calibri fallback.
- KJV verses.
