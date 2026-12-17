# Sensitive folder strings (fix round 1, base 4a15deb)

Every user-facing string, verbatim from source. Paths are relative to the worktree `10_Active_Clients/kclc/kclc-website-sensitive-folders`.

Approval key: **APPROVED** = Dwayne approved the wording as written. Source: `10_Active_Clients/kclc/LEDGER.md`, entry "2026-12-16 17:24": "Locked folders: Dwayne approved the 4 authenticator alert emails and two portal messages as written; the one-day-wait setup line is shown only to sensitive-folder members." The entry does not name the two messages; they are `factorTooNew` and `recordFull` per the project lead. The setup line is shown only to sensitive-folder members and super admins (`showSensitiveWait`, `opensSensitiveFolders`). Everything else is **not marked approved**. LEDGER "2026-12-16 21:11": Dwayne approved recordNotice, paused(until) and the "Unlocked with code" label, and kept "tell Dwayne" even in emails about his own account.

Fix round 1 changes. New copy that nobody has approved is marked **NEW, not approved**. Two decisions by Dwayne are recorded in `10_Active_Clients/kclc/LEDGER.md`, entry "2026-12-16 20:00": (a) "tell a super admin" becomes "tell Dwayne" in emails 1 and 2 and in factorTooNew, including "ask a super admin to remove the extra one" becoming "ask Dwayne to remove the extra one"; emails 3 and 4 go to super admins and are unchanged; (b) email 1 carries the one-day-wait line only for an approved super admin or an approved member of a ministry that has a sensitive folder. That answer is frozen in the outbox row when the alert is queued (migration 20261226000200), like the name.

Round 2 note: two strings carry an invisible no-break space so the last word never strands. `unlock_refused` is "Refused: two-step new or\u00a0changed", and every alert email HTML paragraph binds its last two words. The wording is unchanged and the plain-text emails have none.

## Shared copy (src/lib/portal/files/sensitive.ts, SENSITIVE_COPY)
| Key | String | Approved |
|---|---|---|
| lockedTitle | This folder is locked | no |
| lockedBody(folderName) | Enter the 6-digit code from your authenticator app to open {folderName} for 15 minutes. | no |
| unlockButton | Unlock folder | no |
| recordNotice | Each time you try a code, open this folder, open or download a file, or add or delete one, we record your name and the time. Super admins can see that record. | **APPROVED** (LEDGER 2026-12-16 21:11) (was: "Each time you open this folder or a file in it, ..."; now body size, text-sm) |
| wrongCode | That code didn’t work. Check your app and try again. | no |
| paused(until) | Too many tries. Try again after {h:mm a.m./p.m.} (Toronto time, same format as the banner; e.g. "Too many tries. Try again after 3:45 p.m.") | **APPROVED** (LEDGER 2026-12-16 21:11). The code field and the button are both disabled while paused. |
| needsTwoStep | You need two-step sign-in to open this folder. | no |
| newFactorWait (the setup line) | A new or changed authenticator can’t open sensitive folders until a day after you set it up. | **APPROVED** (LEDGER 2026-12-16 17:24), for sensitive-folder members only (shown on TotpSetup only when `showSensitiveWait`, and on the no-factor card) |
| factorTooNew | Your two-step sign-in can’t open sensitive folders yet. If you set up or changed your authenticator in the last day, try again tomorrow. If you have more than one authenticator, ask Dwayne to remove the extra one. If you didn’t make a change, tell Dwayne. | Wording approved (LEDGER 2026-12-16 17:24); "super admin" to "Dwayne" by Dwayne (LEDGER 2026-12-16 20:00) |
| setUpTwoStep | Set up two-step sign-in | no |
| unlockedBanner(until) | Unlocked until {h:mm a.m./p.m.} It locks again on its own. | no |
| lockNow | Lock now | no |
| lockedAgain | This folder locked again. Enter your code to keep going. | no |
| recordFull (preview ?state=record_full) | (wording unchanged; now shown in the unlocked banner beside Lock now, not under one file) That’s as many files as one unlock allows. Lock the folder, then enter your code again to keep going. | **APPROVED** (LEDGER 2026-12-16 17:24) |
| cardHint | Needs your code | no |
| adminSwitchLabel | Sensitive (visible label in the stacked card and the table column header) | no |
| adminSwitchName(folderName) | Sensitive folder: {folderName} (the switch's accessible name; no visible text) | **NEW, not approved** |
| adminSwitchHint (switch on) | Only this ministry’s members and super admins can open it, with their two-step code each time. Only super admins can change its members. | no |
| adminSwitchHintOff (switch off) | Turn this on to limit it to this ministry’s members and super admins, with their two-step code each time. | **APPROVED** by Dwayne, kclc/LEDGER.md entry 2026-12-16 21:16 ("switch-off hint"), after his iPhone check |
| membersLocked | Only a super admin can change who’s on this ministry. | no |

## Unlock screen (src/components/portal/files/SensitiveUnlock.tsx)
- "← All folders" (back link)
- Eyebrow: the ministry name in caps (fixture: INTERCESSION)
- Heading: lockedTitle; body: lockedBody
- Field label: 6-digit code
- Client check (INVALID): Enter the 6-digit code from your authenticator app.
- Fallback (GENERIC): Something went wrong. Please try again.
- Button: Unlock folder; footer: recordNotice
- No-factor card: needsTwoStep, newFactorWait, button "Set up two-step sign-in"

## Server refusals (src/lib/portal/files/unlock.ts, actions.ts)
- SIGNED_OUT: Your session has ended. Sign in again to continue.
- INVALID: Enter the 6-digit code from your authenticator app.
- NOT_FOUND (folder): We couldn’t find that folder.
- GENERIC: Something went wrong. Please try again.
- NOT_FOUND (file, the "missing file" state, preview ?state=missing): We couldn’t find that file.
- NO_PREVIEW: This file can’t be previewed. Download it instead.
- LEAD_ONLY: Only the ministry lead or an admin can delete this file.
- BAD_PATH: That upload doesn’t match this folder. Please try again.
- NO_SENSITIVE_ATTACH: Files in a locked folder can’t be attached to an update.

## Library card (src/components/portal/files/LibraryScreen.tsx)
- Folder name, ministry name (each kept whole with no-break spaces), then cardHint (Needs your code). Padlock icon is decorative.

## Unlocked banner (src/components/portal/files/UnlockedBanner.tsx)
- unlockedBanner, button "Lock now", the recordFull notice beside Lock now when it applies, error line: GENERIC or the server's message. After lock (or at lockAt) it shows lockedAgain and then the full unlock card (heading, code field, Unlock folder, recordNotice), with no back link.

## Admin switch (src/components/portal/admin/PlanSwitch.tsx, FolderEditor.tsx)
- In the Folders table: a "Sensitive" column holds only the switch (accessible name "Sensitive folder: {folder name}", described by the adminSwitchHint paragraph kept under the name field). Up to 1280 px the table stacks into cards with the visible label "Sensitive" beside the switch.
- Failure: Something went wrong. Please try again. (or the server message), switch flips back.

## Access record (src/components/portal/admin/SensitiveAccessScreen.tsx, AdminFrame.tsx)
- Page title: Sensitive folder record (also the admin tab label)
- Intro: Every code attempt, open, view, download, upload and delete in a sensitive folder, newest first, 100 at a time. Times are Toronto time. Names are as they were at the time; the email under each name is the person’s sign-in email now.
- Filter: label "Folder", first option "All sensitive folders", button "Show"
- Columns: When, Who, What happened, Folder, File
- Empty cells: Email not on file; None
- Empty state: Nothing recorded yet.
- Paging button: Older
- Kind labels (src/lib/portal/files/sensitive.ts; the last has a no-break space before "changed"): Code attempt, Wrong code, Unlocked with code (**APPROVED**, LEDGER 2026-12-16 21:11; was "Entered code"), Opened folder, Viewed file, Downloaded file, Uploaded file, Deleted file, Locked, Refused: two-step new or changed

## Two-step setup page (src/app/portal/security/setup/page.tsx, src/components/portal/TotpSetup.tsx)
- Title: Set up two-step sign-in
- Intro: Each time you sign in, you’ll also enter a code from an app on your phone. It keeps the portal safe if your password ever gets out. (No-break space between "gets" and "out."; no change to the words.)
- Steps: 1. Open an authenticator app on your phone, such as Google Authenticator, Microsoft Authenticator or 1Password. 2. Scan this QR code, or type the setup key into the app. 3. Enter the 6-digit code the app shows.
- Finishing setup signs you out on other devices that haven’t done this step.
- Members only (**APPROVED**): A new or changed authenticator can’t open sensitive folders until a day after you set it up.
- Getting your code ready… / Copy setup key / Copied / Setup key / QR alt text: QR code for your authenticator app
- Submit: Turn on two-step sign-in

## The four alert emails (src/lib/portal/security-alerts/emails.ts) — approved as written (LEDGER 2026-12-16 17:24); emails 1 and 2 changed by Dwayne (LEDGER 2026-12-16 20:00)
Dummy data: Odette Fraser, odette.fraser@kclc.test, December 16, 2026 at 3:42 p.m. The ledger and `docs/portal/LAUNCH-CHECKLIST.md:164` say "four alert emails" without listing them; the mapping below is the pack author's reading (person added, person removed, super admin changed, super admin unledgered). The super admin "removed" variant shares the changed template and is rendered as an extra.

1. Person, added. Subject: Two-step sign-in: a new authenticator was added. Heading: A new authenticator was added.
   Hi Odette Fraser, / On December 16, 2026 at 3:42 p.m., an authenticator app was added to your KCLC staff portal account. / For your safety, it can’t open sensitive folders until a day has passed. / If this was you, you don’t need to do anything. If this wasn’t you, tell Dwayne right away.
   The "For your safety..." paragraph is sent only to an approved super admin or an approved member of a ministry that has a sensitive folder. Everyone else gets the same email without that paragraph (`emails/email-1b-person-added-no-sensitive-line.*`).
2. Person, removed. Subject: Two-step sign-in: an authenticator was removed. Heading: An authenticator was removed.
   Hi Odette Fraser, / On December 16, 2026 at 3:42 p.m., an authenticator app was removed from your KCLC staff portal account. / If this was you, you don’t need to do anything. If this wasn’t you, tell Dwayne right away.
3. Super admin, changed (added shown). Subject: Two-step sign-in changed: Odette Fraser. Heading: Two-step sign-in changed.
   On December 16, 2026 at 3:42 p.m., an authenticator app was added to the staff portal account of Odette Fraser (odette.fraser@kclc.test). / We’ve emailed them too. If they tell you it wasn’t them, treat their account as taken over.
   (Removed variant: "...was removed from the staff portal account of...".)
4. Super admin, unledgered. Subject: Two-step sign-in check: Odette Fraser. Heading: An authenticator the portal didn’t see added.
   The daily check found an authenticator app on the staff portal account of Odette Fraser (odette.fraser@kclc.test) that the portal has no record of being added. It was found on December 16, 2026 at 3:42 p.m. and can’t open sensitive folders until a day after that. / Ask Odette Fraser whether they added it. If they didn’t, treat Odette Fraser’s account as taken over.

In the HTML only, whole personal names are bound with no-break spaces ("Odette Fraser" never splits) and the last two words of each paragraph are bound unless the last word is over 20 characters (a long email stays free). The plain-text bodies have none.

Shared frame (src/lib/portal/email/templates.ts): "Kingsway" over "STAFF PORTAL", gold rule, 560 px column. Plain-text bodies are in `emails/*.txt`.

Fix round 2 (no wording changed): the paused code field is now styled as disabled (grey fill, grey border, not-allowed cursor). The paused time stays "now plus 15 minutes", since the refusal carries no timestamp; `pauseEnds` documents this and is tested across the daylight-saving changes. The HTML emails now ship a dark-mode rule (`color-scheme: light dark`); plain-text bodies are untouched. In the access record, hyphenated words stay on one line and the last two words of a folder name are bound with a no-break space.

The hint under each folder follows the switch's live state: adminSwitchHint while on, adminSwitchHintOff while off.
