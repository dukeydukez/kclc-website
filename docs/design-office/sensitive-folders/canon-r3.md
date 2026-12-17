# Design Canon review, round 3: sensitive folders (portal screens and four alert emails)

Reviewer: same fresh Canon reviewer as rounds 1 and 2. Read evidence.md "Real-device check" and "Fix round 2", strings.md (adminSwitchHintOff), docs/portal/LAUNCH-CHECKLIST.md line 166, the four iphone-*.png files (looked at iphone-locked-card.png and iphone-admin-folders-before-fix.png in full), and the four recaptured admin-folders-sensitive-switch-{on,off}-{390,1440}.png. Nothing edited.

## Result

Overall: one narrow fail left, #29, email half only. No BLOCK fails and no new failures.

**Scores:** Idea 4, Ownable 4, Copy 4, Surprise 4, Craft 4.

**Verdict: REVISE (one line of documentation).** Once the launch checklist line also asks for a visual check of the emails in a real mail app, #29 passes and this ships.

## #29 Real size on the real medium

| Half | Result | File and evidence |
|---|---|---|
| Portal screens | PASS | iphone-locked-card.png, iphone-access-record.png, iphone-admin-folders-before-fix.png, iphone-two-step-setup.png: Dwayne's own iPhone, Safari, Dec 16, 9:14 to 9:15 p.m. iphone-locked-card.png shows the lock card whole: code field, Unlock folder and record notice all readable, no sideways scroll. The check also found a real defect (the Sensitive hint showing under switch-off folders), which is what a device check is for. |
| Alert emails | FAIL | Not opened in any real mail app. The recorded follow-up (docs/portal/LAUNCH-CHECKLIST.md:166, approved by Dwayne) is a live hidden test after go-live. It tests delivery: the emails arrive through Resend, hold no code, secret or factor id, and the outbox rows are deleted. It does not ask anyone to look at how they render. |

Ruling on the follow-up: a post-launch live test is an acceptable place and time for the email check, since it needs the production sender and a real account. It does not yet answer #29, because the line checks delivery and contents, not appearance. The pack's own evidence shows why appearance needs a look: in emails/email-1-person-added-dark-390.png the navy band inverts to pale lilac and loses the lockup colours, and that was only an approximation. Fix, one line: extend the checklist item to say "open each of the four on iPhone Mail and Gmail, in light and dark, and check the header, the line wraps and the names". With that line in, treat #29 as PASS (documented follow-up, owner Dwayne, due at go-live).

## Admin-folders recaptures: anything new

admin-folders-sensitive-switch-off-390.png, -off-1440.png, -on-390.png, -on-1440.png.
- Fix works. The off hint ("Turn this on to limit it to this ministry's members and super admins, with their two-step code each time.") shows under Altar Call and Hospitality in the off captures. The on hint shows only under a folder with the switch on, and Hospitality in the on captures still shows the off line. The misleading "reads as locked" state is gone.
- #17 still passes at 1440: the switch stays in its Sensitive column.
- New, cosmetic only: at 390 the hint sits above the "Sensitive" switch, so "Turn this on" is read before the thing it points at. At 1440 the switch is beside it. Not a fail; if touched again, put the hint under the switch at 390.
- Machine checks per evidence.md: overflow, stranded words, hyphens, contrast (min 7.3:1) and tap targets pass on all four.

## Status after round 3

BLOCK 1 to 5: PASS. 6 to 13: all PASS. 14 to 30: all PASS except #29 (email half). #26 and #28 N/A. Round 1 fixes (#6, #9, #17, #19, #20, #21, #22) hold. Close passes unchanged: #3, #10, #19, #22, #23.

## Round 3 addendum

Read docs/portal/LAUNCH-CHECKLIST.md line 167 (commit 2a23ee6): "Render check (Design Office canon #29, owner Dwayne, due at go-live): open each of the four alert emails in iPhone Mail and in Gmail, in light and dark mode, and check the navy header and gold line, the line wraps and that names stay whole. Record the result in docs/design-office/sensitive-folders/evidence.md." It sits under the alert-email hidden test, has an owner and a due point, and names the medium, both modes and the three things to look at.

- #29: PASS. Portal half proved on Dwayne's iPhone (iphone-*.png). Email half is a documented, owned follow-up that asks for the right check.
- Overall: all 30 questions pass or are N/A (#26, #28). No fails left.
- Scores: Idea 4, Ownable 4, Copy 4, Surprise 4, Craft 4.
- Verdict: SHIP, on one condition: the render check on line 167 is done and recorded in evidence.md at go-live. If it finds the dark-mode header or any wrap broken, that reopens #22 and #29.
