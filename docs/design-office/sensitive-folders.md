# Sensitive folders: Design Office record

**Design Office: not yet reviewed. No verdict.** This is a stub. The evidence pack is built and waiting for the heads and standards checks.

- Pieces: the Files tab with a locked card and the unlock screen states (locked, wrong code, paused, factor too new, no factor, record full, missing file), the unlocked banner, locked again; the super admin access record; the admin Sensitive switch; the two-step setup page with and without the one-day-wait line; the four authenticator alert emails.
- Every piece has a capture at 390 and 1440 px. Round 2 added dev preview routes for record full, missing file, the admin Folders table and the setup page (the last two have no live equivalent that runs without Supabase).
- Open machine-check items: "Copy setup key" (88x20 px) and "Sign out" (42 px) on the setup page are under the 44 px target size. No overflow, contrast or stranded-word failures.
- Approval marks (four emails, factorTooNew, recordFull, the members-only setup line): LEDGER.md entry "2026-12-16 17:24". Nothing else is marked approved.
- Heads: pending. Standards: pending. behuman: pending.
- Evidence (renders, email renders, machine checks, strings, brief) is in [`sensitive-folders/`](sensitive-folders/). Start with [`sensitive-folders/evidence.md`](sensitive-folders/evidence.md).
- Stamp: none yet. Nothing goes to Dwayne as final until the project ledger carries the Design Office line.
