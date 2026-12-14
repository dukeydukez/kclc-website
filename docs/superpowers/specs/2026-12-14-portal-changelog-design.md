# What's new in the portal: design (short)

Approved approach: A, chosen by Dwayne on December 14, 2026.

## Why
Staff ask Dwayne for features. When one ships, they should see it landed, and see that it came from their request. Today portal changes only reach staff if someone writes a church Update, and those get buried among church news.

## Goals
- One page listing portal changes, newest first, in plain language.
- Credit the person who asked: "Requested by Celine Robb".
- Staff notice when there's something new: the same gold dot as the other sections, and a line on the Home card.
- A clear place to ask for a feature.

## Non-goals
- An editor inside the portal. Entries ship with each release (approach B was not chosen).
- Bug-fix logs and technical notes. Only changes staff would notice go in.
- Email announcements. The weekly digest could pick this up later.

## Anti-goals
Jargon ("RLS", "migration", "refactor"), entries nobody would notice, and naming someone without their having asked.

## Approaches considered
- **A. Entries written with each release (chosen).** A list in the code, updated as part of every deploy. There's nothing for Dwayne to type: he says who asked and the entry gets written. It changes only on deploy, which is when features change anyway.
- **B. A super-admin form.** Entries can be added at any time. It needs a table, permissions, a form and tests, and it only pays off for changes made outside the normal build flow.
- **C. A "Portal" label on Updates.** The least work, but it keeps the mixing-with-church-news problem.

## Design
- **Page:** `/portal/changes`, titled "What's new in the portal", with the eyebrow "Staff portal" and the theme line like other sections.
  - Entries are grouped by date, newest first.
  - Each entry has a short title, one or two sentences on what you can now do and where, an optional "Requested by <name>", and an optional "Try it" link to the place in the portal.
- **Entries:** a typed list in `src/lib/portal/changes/entries.ts` of `{ date, title, body, requestedBy?, href? }`. A test checks the dates are valid, the list is sorted, and the copy has no em dashes.
- **Unread dot:** add `changes` to the `portal_section` enum in one small migration. Visiting the page marks it seen through the existing mark-seen path. "New" means any entry dated after your last visit.
  - The dot appears on the nav link and on More on phones, using the same rules as today, gold-deep on white surfaces included.
- **Nav:** a "What's new" link at the end of the sidebar sections. On phones it sits in the More sheet.
- **Home card:** when there are unseen entries, the "New since your last visit" card shows one line, "Portal: <latest title>", linking to the page.
- **Ask for a feature:** a button on the page, "Ask for a feature", opens a new forum thread in Ideas (`/portal/forum/new?category=ideas`). A line under it reads: "Tell us what would make the portal easier. If we build it, you’ll see it here."
- **Seed entries:** the staff-visible changes shipped so far:
  - unread dots and the Home card;
  - forum search;
  - portal search;
  - super admins can tidy forum posts;
  - clickable web addresses and forum reactions;
  - profile pictures;
  - Follow Kingsway links;
  - Beta badge.

  Each is dated to the day it went live, with requesters only where Dwayne names them.
- **Release workflow:** every future feature deploy adds an entry in the same commit. The plan includes a checklist line for it.

## Left to the builder
The exact layout within existing portal patterns, the preview route, and test structure. The Design Office review applies before ship.
