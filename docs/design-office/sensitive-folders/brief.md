# Sensitive folders: one-page brief

**Purpose.** Altar call and intercession lists are pastoral records. A super admin marks a ministry folder "Sensitive". After that, only that ministry's members and super admins can open it, and only for 15 minutes after entering a fresh code from their own authenticator app. Every attempt, open, view, download, upload, delete and lock is recorded by name, and super admins can read the record.

**Audience.** Church staff and ministry leads, many not technical, often on a phone at 390 px. Super admins read the record and flip the switch. Nobody here is meant to learn the security model; they need to know the folder is locked, what to type, and why a refusal happened.

**The one-sentence idea.** Guard the altar call lists with the one code staff already carry. A locked folder asks for that code, says plainly what it records, and locks itself again.

**Why, in three steps**
1. Altar call and intercession lists name people on the worst day of their year, and a lead's password alone is the only thing between them and a stranger.
2. Staff already carry an authenticator code for sign-in, so asking for it again, each time, adds a lock without teaching anyone a new tool.
3. A short window (15 minutes) that closes itself, plus a named record super admins can read, means an open phone or a borrowed login does limited harm and leaves a trail.

**Ingredients**
- The authenticator code the person already uses (their own factor, checked on the server).
- A 15-minute unlock that ends by itself, with Lock now beside it.
- A record of every attempt, open, view, download, upload, delete and lock, by name and time.
- Five tries per 15 minutes, then a stated pause.
- A one-day wait before a new or changed authenticator can open a sensitive folder.
- Email alerts when an authenticator is added or removed.
- Toronto clock times, brand navy and gold, burgundy for refusals.

**Facts and sources**
| Fact | Source |
|---|---|
| Unlock window is 15 minutes | src/lib/portal/files/sensitive.ts:6 (SENSITIVE_UNLOCK_MINUTES) |
| 5 code attempts per person per 15 minutes, then a 15-minute pause | sensitive.ts:14 and :17; enforced in the database, not the client |
| A new or changed authenticator can't open sensitive folders for 24 hours | sensitive.ts newFactorWait and factorTooNew; migration sensitive_factor_ready |
| 200 view, download, upload and delete rows per unlock, then "record full" | sensitive.ts:64 (log_sensitive_access, error 54000) |
| Only members of that ministry and super admins can open; pending, declined and suspended people match nothing | docs/superpowers/plans/2026-12-16-sensitive-folders.md:5 and :20 |
| Only super admins change a sensitive ministry's members | docs/portal/ACCESS-POLICY.md:62 |
| Only super admins read the record, at second-step level; nobody can edit it; kept 24 months | docs/security/SECURITY-PLAN.md:104 |
| Altar call and intercession lists are the one exception to the pastoral-notes rule and go only in a sensitive folder | docs/portal/ACCESS-POLICY.md:25 |
| Access policy approved by the pastors December 16, 2026 | docs/portal/ACCESS-POLICY.md:1 |
| Authenticator-change alert emails go to the person and the other super admins; wording approved by Dwayne December 16, 2026 | docs/portal/LAUNCH-CHECKLIST.md:164 |
| Brand: navy #131537 and gold in the shell, burgundy for accents and refusals | src/lib/portal/email/templates.ts:14-16; component classes |
| Times shown in Toronto time | SensitiveAccessScreen.tsx, sensitive.ts formatLockTime |
