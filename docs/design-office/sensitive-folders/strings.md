# Sensitive folder strings (HEAD 2ee89ae)

Every user-facing string, verbatim from source. Paths are relative to the worktree `10_Active_Clients/kclc/kclc-website-sensitive-folders`.

Approval key: **APPROVED** = Dwayne approved the wording as written. Source: `10_Active_Clients/kclc/LEDGER.md`, entry "2026-12-16 17:24": "Locked folders: Dwayne approved the 4 authenticator alert emails and two portal messages as written; the one-day-wait setup line is shown only to sensitive-folder members." The entry does not name the two messages; they are `factorTooNew` and `recordFull` per the project lead. The setup line is shown only to sensitive-folder members and super admins (`showSensitiveWait`, `opensSensitiveFolders`). Everything else is **not marked approved**.

Round 2 note: two strings carry an invisible no-break space so the last word never strands. `unlock_refused` is "Refused: two-step new or\u00a0changed", and every alert email HTML paragraph binds its last two words. The wording is unchanged and the plain-text emails have none.

## Shared copy (src/lib/portal/files/sensitive.ts, SENSITIVE_COPY)
| Key | String | Approved |
|---|---|---|
| lockedTitle | This folder is locked | no |
| lockedBody(folderName) | Enter the 6-digit code from your authenticator app to open {folderName} for 15 minutes. | no |
| unlockButton | Unlock folder | no |
| recordNotice | Each time you open this folder or a file in it, we record your name and the time. Super admins can see that record. | no |
| wrongCode | That code didn’t work. Check your app and try again. | no |
| paused | Too many tries. Wait 15 minutes, then try again. | no |
| needsTwoStep | You need two-step sign-in to open this folder. | no |
| newFactorWait (the setup line) | A new or changed authenticator can’t open sensitive folders until a day after you set it up. | **APPROVED** (LEDGER 2026-12-16 17:24), for sensitive-folder members only (shown on TotpSetup only when `showSensitiveWait`, and on the no-factor card) |
| factorTooNew | Your two-step sign-in can’t open sensitive folders yet. If you set up or changed your authenticator in the last day, try again tomorrow. If you have more than one authenticator, ask a super admin to remove the extra one. If you didn’t make a change, tell a super admin. | **APPROVED** (LEDGER 2026-12-16 17:24) |
| setUpTwoStep | Set up two-step sign-in | no |
| unlockedBanner(until) | Unlocked until {h:mm a.m./p.m.} It locks again on its own. | no |
| lockNow | Lock now | no |
| lockedAgain | This folder locked again. Enter your code to keep going. | no |
| recordFull (preview ?state=record_full) | That’s as many files as one unlock allows. Lock the folder, then enter your code again to keep going. | **APPROVED** (LEDGER 2026-12-16 17:24) |
| cardHint | Needs your code | no |
| adminSwitchLabel | Sensitive | no |
| adminSwitchHint | Only this ministry’s members and super admins can open it, with their two-step code each time. Only super admins can change its members. | no |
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
- Folder name, ministry name, then cardHint (Needs your code). Padlock icon is decorative.

## Unlocked banner (src/components/portal/files/UnlockedBanner.tsx)
- unlockedBanner, button "Lock now", after lock: lockedAgain, error line: GENERIC or the server's message.

## Admin switch (src/components/portal/admin/PlanSwitch.tsx, FolderEditor.tsx)
- Label: Sensitive; help: adminSwitchHint; control is an on/off switch (role="switch").
- Failure: Something went wrong. Please try again. (or the server message), switch flips back.

## Access record (src/components/portal/admin/SensitiveAccessScreen.tsx, AdminFrame.tsx)
- Page title: Sensitive folder record (also the admin tab label)
- Intro: Every code attempt, open, view, download, upload and delete in a sensitive folder, newest first, 100 at a time. Times are Toronto time. Names are as they were at the time; the email under each name is the person’s sign-in email now.
- Filter: label "Folder", first option "All sensitive folders", button "Show"
- Columns: When, Who, What happened, Folder, File
- Empty cells: Email not on file; None
- Empty state: Nothing recorded yet.
- Paging button: Older
- Kind labels (src/lib/portal/files/sensitive.ts; the last has a no-break space before "changed"): Code attempt, Wrong code, Entered code, Opened folder, Viewed file, Downloaded file, Uploaded file, Deleted file, Locked, Refused: two-step new or changed

## Two-step setup page (src/app/portal/security/setup/page.tsx, src/components/portal/TotpSetup.tsx)
- Title: Set up two-step sign-in
- Intro: Each time you sign in, you’ll also enter a code from an app on your phone. It keeps the portal safe if your password ever gets out.
- Steps: 1. Open an authenticator app on your phone, such as Google Authenticator, Microsoft Authenticator or 1Password. 2. Scan this QR code, or type the setup key into the app. 3. Enter the 6-digit code the app shows.
- Finishing setup signs you out on other devices that haven’t done this step.
- Members only (**APPROVED**): A new or changed authenticator can’t open sensitive folders until a day after you set it up.
- Getting your code ready… / Copy setup key / Copied / Setup key / QR alt text: QR code for your authenticator app
- Submit: Turn on two-step sign-in

## The four alert emails (src/lib/portal/security-alerts/emails.ts) — all **APPROVED** (LEDGER 2026-12-16 17:24)
Dummy data: Odette Fraser, odette.fraser@kclc.test, December 16, 2026 at 3:42 p.m. The ledger and `docs/portal/LAUNCH-CHECKLIST.md:164` say "four alert emails" without listing them; the mapping below is the pack author's reading (person added, person removed, super admin changed, super admin unledgered). The super admin "removed" variant shares the changed template and is rendered as an extra.

1. Person, added. Subject: Two-step sign-in: a new authenticator was added. Heading: A new authenticator was added.
   Hi Odette Fraser, / On December 16, 2026 at 3:42 p.m., an authenticator app was added to your KCLC staff portal account. / For your safety, it can’t open sensitive folders until a day has passed. / If this was you, you don’t need to do anything. If this wasn’t you, tell a super admin right away.
2. Person, removed. Subject: Two-step sign-in: an authenticator was removed. Heading: An authenticator was removed.
   Hi Odette Fraser, / On December 16, 2026 at 3:42 p.m., an authenticator app was removed from your KCLC staff portal account. / If this was you, you don’t need to do anything. If this wasn’t you, tell a super admin right away.
3. Super admin, changed (added shown). Subject: Two-step sign-in changed: Odette Fraser. Heading: Two-step sign-in changed.
   On December 16, 2026 at 3:42 p.m., an authenticator app was added to the staff portal account of Odette Fraser (odette.fraser@kclc.test). / We’ve emailed them too. If they tell you it wasn’t them, treat their account as taken over.
   (Removed variant: "...was removed from the staff portal account of...".)
4. Super admin, unledgered. Subject: Two-step sign-in check: Odette Fraser. Heading: An authenticator the portal didn’t see added.
   The daily check found an authenticator app on the staff portal account of Odette Fraser (odette.fraser@kclc.test) that the portal has no record of being added. It was found on December 16, 2026 at 3:42 p.m. and can’t open sensitive folders until a day after that. / Ask Odette Fraser whether they added it. If they didn’t, treat Odette Fraser’s account as taken over.

Shared frame (src/lib/portal/email/templates.ts): "Kingsway" over "STAFF PORTAL", gold rule, 560 px column. Plain-text bodies are in `emails/*.txt`.
