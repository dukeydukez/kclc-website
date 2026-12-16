# Alert feature strings (HEAD 65d41f7)

Paths are relative to the worktree `10_Active_Clients/kclc/kclc-website-notifications`.

## Home card (src/components/portal/push/PushOptInCard.tsx)
- :61 Card title: Get alerts on your phone
- :68 Know when your event is approved or someone replies to you.
- :79 Button: Turn on alerts / Turn alerts back on (lost)
- :84 Button (quiet): Not now
- Error line (:70-74): shows `device.error` (see error strings below)

## Add to Home Screen guide (src/components/portal/push/AddToHomeScreenGuide.tsx)
- :7 On iPhone, alerts come through the KCLC Staff app on your Home Screen.
- :10-11 Tap the Share button [icon].
- :13 Tap Add to Home Screen and leave Open as Web App on.
- :14 Open KCLC Staff from your Home Screen and sign in.
- :16 Alerts need iOS 16.4 or later.

## Denied help (src/components/portal/push/DeniedHelp.tsx)
- :6 Alerts are blocked for KCLC Staff. To allow them, open Settings > Notifications > KCLC Staff and turn on Allow Notifications.
- :7 Alerts are blocked in this browser. To allow them, open this site’s settings (the icon beside the address), allow notifications, then reload the page.

## Account > Alerts section
src/components/portal/account/AccountScreen.tsx
- :58 Section title: Alerts
- :62-63 We couldn’t load your alert settings. Please refresh the page.
- :143 (existing, relevant to sign-out) On a shared or church device, sign out when you’re done.

src/components/portal/push/PushSettingsSection.tsx
- :211 Checking this device…
- :218 Alerts need iOS 16.4 or later. You’ll keep getting email.
- :220 This browser can’t show alerts.
- :225-226 Get a buzz on this device when your event is decided, someone replies to you, or a new update goes out. Alerts never show what was written.
- :229 Turn on alerts / Turn alerts back on
- :19 New updates and announcements
- :20 Replies in forum threads you’re in
- :21 Your event is approved or declined
- :22 Comments and reviews on your ministry’s plan
- :23 A new staff sign-up is waiting (super admins only)
- :26-27 Staff birthdays / Alerts you on the morning of a staff birthday. Names show in the portal, never on your lock screen.
- :251 Send me a test
- :254 Turn off on this device
- :106 Your devices
- :113 This device (badge)
- :120 Remove (+ sr-only: " <label>, added <date>")
- :16 Test sent: Sent. It should arrive in a few seconds.
- :15 Something went wrong. Please try again.
- Label wording: iPhone, iPad, Android, Mac, Windows, Other (src/lib/portal/push/device-label.ts:1)
- Quiet hours line, src/lib/portal/push/quiet-hours.ts:50-52: Alerts wait from 9 p.m. to 7 a.m., and on Sundays from 9 a.m. to 1 p.m., then arrive together.

## Server error copy (src/lib/portal/push/actions.ts:14-23, also usePushDevice.ts:24)
- Something went wrong. Please try again.
- Your session has ended. Sign in again to continue.
- That device couldn’t be saved. Try again.
- You have 10 devices with alerts. Remove one first.
- You’ve sent three tests this hour. Try again later.

## Sign-out
src/components/portal/SignOutButton.tsx:26-75 adds behaviour only (forgets this device's alert row on sign out); no new visible copy found. The visible note is AccountScreen.tsx:143 above.

## Lock-screen wording table (src/lib/portal/push/payload.ts:50-61, shared bodies :47-48)
| Key | Title | Body |
|---|---|---|
| updates:new | New update in KCLC Staff | Open the app to read it. |
| forum_replies:new | New reply in a thread you’re in | Open the app to read it. |
| event_decisions:approved | Your event was approved | Open the app for the details. |
| event_decisions:declined | Your event needs a look | Open the app for the details. |
| plan_reviews:comment | New comment on your ministry plan | Open the app to read it. |
| plan_reviews:final | Your ministry plan was marked final | Open the app for the details. |
| plan_reviews:reopened | Your ministry plan was reopened | Open the app for the details. |
| admin_signups:new | A new staff sign-up is waiting | Open the app to review it. |
| birthdays:new | A staff birthday today | Open the app to send your wishes. |
| birthdays:new (n>1, payload.ts:82) | <n> staff birthdays today | Open the app to send your wishes. |
| test:new | Alerts are on | This is the test you asked for. |

## Worker fallback (public/portal-sw.js:5)
- Title: KCLC Staff; Body: Open the app to see what's new. (straight apostrophe, unlike every other string; flag for the copy pass)
