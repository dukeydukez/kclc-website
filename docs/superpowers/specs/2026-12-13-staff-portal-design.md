# KCLC Staff Portal: Design

Date: December 13, 2026
Owner: Dwayne Holness (Director of Media & Communications)
Status: decisions in, waiting for Dwayne's final approval

## 1. Why this exists

At the December 13, 2026 all-staff meeting, Kingsway set its 2027 direction: three priorities (Manifest Growth, Manifest Provision, Manifest Impact), a theme for each month, one planning standard for every ministry, one shared rolling calendar, and a set meeting rhythm. Patrick's operations slides named the problem plainly: "inconsistent lead times, communication, approval routes and event ownership." The meeting's next steps included "finalize staff portal and calendar setup."

Right now, information moves through group chats, personal email and word of mouth. The portal gives staff and ministry leaders one private place for news, dates, files and conversation, so KCLC starts 2027 organized.

Success on January 1, 2027: an approved leader can sign in, see what's happening this week and this month, post an update for their ministry, put an event on the shared calendar, and find the file they need without asking anyone.

## 2. Who it's for

- **Phase 1 (now):** staff and ministry leaders, about 30 to 50 people. Many don't have a @kclcministries.org address, so any email address must work.
- **Later:** the wider congregation, added as a new role. Nothing in Phase 1 should block that.

## 3. Goals, non-goals, anti-goals

**Goals**
- Sign-up open to anyone, with entry only after an admin approves them.
- Secure sign-in that a non-technical volunteer can use on a phone.
- Ministry updates: a news channel for each ministry, plus a church-wide channel for leadership.
- A shared staff calendar that every ministry can add to, built around the 2027 themes and support teams.
- File library: upload and download documents, organized by ministry and church-wide folders.
- A forum for notes, thoughts, upcoming things and needs.
- Clean, professional, KCLC-branded, and fast on mobile.

**Non-goals (Phase 1)**
- Congregation accounts, giving, check-in or attendance tracking.
- Rebuilding Patrick's 2027 ministry planning form. His Microsoft Form goes out December 14. The portal tracks each ministry's plan status and holds the submitted file. A native form can come later if Operations wants it.
- Chat or real-time messaging. The forum is threaded, not live.
- A native mobile app. The portal is a mobile-friendly web page and can be added to a phone's home screen.

**Anti-goals (a failure even if it technically works)**
- Leaders don't use it because sign-in is a hassle, so information drifts back to group chats.
- Someone gets in who shouldn't, or someone who left the team keeps access.
- Sensitive personal or pastoral information (children's details, counselling notes) ends up stored in the portal.
- It looks like a generic template and not like Kingsway.

## 4. Constraints

- **Deadline:** usable by January 1, 2027, about 18 days away, across Christmas and Watch Night (December 31).
- **Existing site:** Next.js 16 / React 19 / Tailwind v4 / TypeScript, deployed on Vercel (Corex Creative team, project `kclc-website`), repo github.com/dukeydukez/kclc-website. It has no database or user accounts today. It already uses Resend (email), Vercel Blob (public uploads for /announcements), Cloudflare Turnstile (bot checks), Zod and Vitest.
- **Brand:** navy #131537, burgundy #6B2640, gold #E8B820, off-white #F5F5F0 (site tokens in `globals.css`). Every visual must pass Design Office before launch.
- **Maintenance:** one volunteer (Dwayne) plus Claude. Keep the moving parts few and well-known.
- **Privacy:** contact details of real people. Canadian organization, so personal information falls under PIPEDA. Store data in Canada where possible.

## 5. Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| **A. Build into kclcministries.org** with Supabase (auth, Postgres, private file storage) | Fully branded, fits the 2027 structure, grows to the congregation. Most work, and we maintain it. | **Chosen by Dwayne, December 13, 2026** |
| B. Google Workspace (private Site, shared Drive, Calendar, Groups) | Fast and free, but everyone needs a Google account. Approval is only sharing permissions, Groups is a clunky forum, and it looks assembled. | Rejected |
| C. Off-the-shelf church platform (Planning Center, ChurchSuite) | Ready-made features, but a monthly cost, their branding, and a workflow shaped around their product. | Rejected |

## 6. What gets built

### 6.1 Where it lives
- At **kclcministries.org/portal**, inside the existing Next.js app. Noindexed, kept out of the public nav, linked from the footer as "Staff Portal".
- My call: a path, not a subdomain. It keeps one deploy and one codebase, and the brand comes free.

### 6.2 Accounts, approval and security
- **Sign-up:** name, email, phone (optional), ministry or ministries they serve in, role they hold (free text), and a password. A Turnstile check guards the form. The email must be verified before the request reaches the queue.
- **Approval queue:** new requests land as `pending`. Admins get an email (Resend) and see the request in /portal/admin.
  - **Approve:** the admin sets a role and ministries, and the person gets a "you're in" email.
  - **Decline:** the person gets a polite email.
  - **Suspend:** at any time, to remove access when someone steps down.
- **Roles are in two layers** (my call, modelled on Planning Center's per-product permissions and ChurchSuite's per-module levels).
  - **Church-wide role,** one per person:
    - **Admin:** approves people, manages ministries, rooms and folders, moderates everything.
    - **Leadership:** pastors and operations. Can post to the church-wide channel, approve calendar events and see leadership-only content.
    - **Staff:** everyone else who is approved.
    - **Member:** reserved for the congregation phase.
  - **Ministry role,** set for each ministry a person belongs to:
    - **Lead:** posts updates, manages that ministry's events and files, and sees the ministry's leaders-only items.
    - **Team:** reads, uploads and proposes events for that ministry.
  - One person can be Lead of Youth and Team in Worship.
- **Sign-in:** email and password, with an emailed magic-link option for people who forget passwords.
  - Two-factor sign-in (authenticator app) is **required for Admin and Leadership** and optional for others.
  - Like Planning Center, the requirement takes effect from a set date, so leaders get a week's notice before it's enforced.
- **Idle sign-out:** after 12 hours of no activity on shared devices, or 30 days on a device the person marked as trusted. ChurchSuite uses 2 hours, which is too strict for volunteers on phones. My call.
- **Database-level protection:** every table carries row-level security. The database itself refuses reads from anyone not signed in and approved, even if a page has a bug.
- **Sessions:** secure, HTTP-only cookies. Sign-out everywhere on suspension.
- **Audit log:** approvals, role changes, suspensions and file deletions are recorded with who did it and when.
- **Rate limits** on sign-up, sign-in and uploads.

### 6.3 Home (dashboard)
- **This month's 2027 theme**, with its Manifest priority framing.

  | Month | Theme |
  |---|---|
  | January | Consecration |
  | February | Love & Missions |
  | March | Life Management |
  | April | Relationship |
  | May | Health |
  | June | Evangelism |
  | July | Faith |
  | August | Family |
  | September | Outreach |
  | October | Leadership |
  | November | Worship |
  | December | Prophetic |

- **This week on the calendar.**
- The latest church-wide announcements and the newest ministry updates.
- **Quick links:** the announcement request form (/announcements), the email signature tool (/signature), the 2027 planning form, the brand assets folder.
- The next quarterly all-staff dates: January 31, April 25, July 25 and October 31, 2027 (proposed, pending pastoral confirmation; editable by admins).

### 6.4 Ministry updates
- Each ministry has a page with its updates feed, its files and its upcoming events.
- There's also a **Church-wide** channel that only Leadership and Admin can post to.
- **A post has:**
  - a title and a body (simple formatting, links);
  - optional attachments (they go into the ministry's file library);
  - an optional tag: one of the three Manifest priorities.
- Posts can be pinned by leads or admins. Edits are marked "edited".
- The **ministry list** is managed by admins in the portal and seeded from the list Dwayne provides.

### 6.5 Staff calendar
- **An event has:**
  - a title, a date and time (or all-day), and an optional repeat (weekly or monthly);
  - **a location:** Main church area, Off-site or Online. Admins can add spaces later.
  - the owning ministry and a named owner;
  - the monthly theme, filled in automatically from the date;
  - a Manifest priority, tagged by hand. The 2027 slides don't link months to priorities.
  - the support teams needed: Operations, Events, Media, Administration;
  - a status: Proposed, Confirmed or Declined;
  - **visibility:** Staff only, Leadership only, or Public. Public is unused in Phase 1 and ready for the website calendar.
- **Who can do what (my call):**
  - Any approved person can propose an event for a ministry they belong to.
  - Ministry Leads can edit their own ministry's events.
  - Leadership and Admin approve, and one approval is enough.
  - **Changing the date, time or location of a Confirmed event puts it back to Proposed.** This is Planning Center's rule, so approvals stay honest.
- **Booking clashes:** if the main church area is already taken at overlapping times, the person sees a warning naming the other event. They can still submit, and the approver decides. Confirmed events win.
- **Blackout dates:** admins mark church-wide dates where no other events can be proposed, such as Easter Sunday, Watch Night and the quarterly all-staff meetings. Planning Center calls these blockouts.
- **Views:** a month grid, an agenda list, and a "Waiting for approval" queue for Leadership. Filters for ministry, location, support team and status.
- **Calendar subscription:** each person gets a private calendar feed link (.ics) for Google or Apple Calendar. It's read-only and resettable, and can be filtered by ministry. Leadership-only events never appear in Staff feeds.
- **Lead-time nudge:** events that need Media or Events support and are less than 21 days out are flagged. This reflects the "plan before it's urgent" direction. Neither reference platform has this. My call on 21 days; easy to change.

### 6.6 File library
- **Folders:** one per ministry, plus church-wide folders: Templates & Forms, Brand & Media, Policies, 2027 Vision, Meeting Notes.
- **Upload:** PDF, Office documents, images, audio and short video, up to 50 MB each. Files are stored in a **private** storage bucket and downloaded through short-lived signed links, never public URLs.
- Each file shows who uploaded it, when, and its size.
- **Every folder has a visibility level:** All staff, Leadership only, or This ministry only. Most folders are All staff.
  - Planning Center does the same with leader-only and member resources.
  - ChurchSuite's files open to anyone with the link, with no sign-in. We deliberately don't do that.
- **Who can do what (my call):**
  - Ministry members upload to their ministry's folder. Leads and admins delete.
  - Church-wide folders accept uploads from Leadership, Admin and ministry leads (December 14, 2026). Leadership-only folders stay with Leadership and Admin.
- Search by file name.

### 6.7 Forum (Phase 2, first week of January)
- **Categories:** General, Prayer & Needs, Ideas, Upcoming, Help & Questions.
- Threads with replies, and attachments on posts.
- Admins can lock, pin or remove.
- **Guidance line on Prayer & Needs:** don't post anyone's private details without permission.

### 6.8 2027 plan tracker (Phase 2)
- One row per ministry, showing its status: Not started, Initial, Revised, Final. This matches the stages in Patrick's form.
- Shows the date of the last change and the plan file uploaded.
- Ministry leads update their own row. Leadership and Admin see the whole board.
- Links out to Patrick's Microsoft Form.

### 6.9 Notifications
- **Email (Resend) in Phase 1, only for:**
  - a new sign-up waiting (to admins);
  - approved or declined (to the person);
  - a church-wide announcement (to everyone, with an opt-out).
- A weekly digest email (the week ahead, plus new updates) is Phase 2, sent Monday mornings.

## 7. What I'd add that wasn't asked for

These go into the build only if Dwayne agrees. They're listed so nothing gets missed.

1. **Leader directory:** who leads which ministry and how to reach them. It's a small build and it's the most-asked question in any church office.
   - It's opt-in, field by field.
   - Privacy defaults to a "Contact me" button that relays a message by email, so phone numbers and addresses aren't exposed.
2. **Weekly digest email:** most leaders won't log in daily, and the digest brings them back.
3. **Offboarding checklist:** when a leader steps down, an admin suspends them in one click, and their ministry's files stay put.
4. **A portal access policy,** one page, approved by the pastors, covering:
   - who gets access;
   - what not to store (children's information, pastoral or counselling notes, banking details);
   - how long accounts stay active.
5. **Public calendar on kclcministries.org:** confirmed events flagged "public" feed the website automatically. The meeting asked for this, and the field is already in the design.

## 7a. Reference platforms: Planning Center and ChurchSuite

Dwayne's direction on December 13, 2026: use both as reference only, not as the platform. This is what we take and what we leave.

| Take | From | Where it lands |
|---|---|---|
| Per-ministry roles on top of a church-wide role | Both | §6.2 |
| Two-factor required for admins, enforced from a set date | Planning Center | §6.2 |
| Room clash warning, approver decides, blackout dates | Planning Center | §6.5 |
| Reschedule resets approval to Proposed | Planning Center | §6.5 |
| Separate visibility (staff / leadership / public) on one event record | Both | §6.5 |
| Personal calendar feeds filtered by ministry | Both | §6.5 |
| Folder visibility, private storage | Planning Center, and the opposite of ChurchSuite's public links | §6.6 |
| Opt-in directory: each person picks which contact fields others see, with a "Contact me" relay instead of exposing details | Both | §7, item 1 |
| Weekly digest email | Planning Center | §6.9, §7 |

**Leave out at this size:** check-ins and kiosks, giving, song and service planning, rota swaps, public booking pages for outside groups, real-time chat, a native app.

**One thing neither platform has that KCLC asked for:** a discussion forum. Ours stays in Phase 2.

## 8. Technology calls (builder's, stated for the record)

- **Supabase** for authentication, the Postgres database, row-level security and private storage:
  - **Canada (Central) region.**
  - Start on the free tier during the build. Move to the paid plan (about $25 USD/month) before launch so the project never pauses.
- **`@supabase/ssr`** for server-side sessions in the Next.js App Router. Confirm the current API with Context7 before writing code.
- **Existing tools stay:** Resend for email, Turnstile for bot checks, Zod for validation, Vitest for tests. Vercel Blob stays for /announcements only.
- **New environment variables** are added in Vercel for Production and Preview, and filed in the central env register.
- **Sign-in check:** a proxy (formerly middleware) redirects signed-out visitors away from /portal. Row-level security remains the real guard.

## 9. Rollout

| When | What |
|---|---|
| Dec 14–20 | Supabase project, schema and security rules, sign-up/approval/sign-in, roles, design comps through Design Office |
| Dec 21–27 | Home, ministry updates, calendar, file library |
| Dec 28–30 | Security review, test with 3–5 leaders (Dwayne picks), fixes, Design Office SHIP |
| Dec 31 | Live; Dwayne approves the first accounts |
| Jan 4–8 | Forum, plan tracker, weekly digest |
| Jan 31 | Quarterly all-staff: show it to the whole team |

Nothing goes live or gets announced without Dwayne's go-ahead. Pushes to main follow the repo's normal rules.

## 10. Left to the builder
- Database schema, table and column names, and the exact row-level security policies.
- Page layouts and components, within the brand and through Design Office.
- Rich-text approach for posts (keep it simple: Markdown or a light editor).
- How the overlap check and theme auto-fill are computed.
- Test strategy (unit tests for rules and permissions, end-to-end tests for sign-up → approval → sign-in → post).

## 11. Decisions from Dwayne (December 13, 2026)
1. **December 31 scope is approved.** It covers:
   - accounts and approval;
   - Home;
   - ministry updates;
   - the calendar with booking and approval;
   - the file library;
   - the opt-in directory.

   The forum, the plan tracker, the weekly digest and the public website calendar follow in the first week of January.
2. **Everything sits under KCLC's own accounts:**
   - the Supabase project and its paid plan;
   - the email sending domain.

   Portal emails send from a kclcministries.org address. That needs DNS records at stableserver.net.
3. **Event approval:** both Operations (Patrick) and the pastors hold the Leadership role. Any one of them can approve.
4. **One bookable space:** the main church area. The room list collapses to "Main church area", "Off-site" and "Online". Clash checks apply only to the main church area. Admins can still add spaces later.

   Dwayne is gathering the ministries and their leads.
5. **Leadership-only content at launch:** board and finance material, and meeting notes. Everything else defaults to All staff.

### Inputs still needed before or during the build (not design decisions)
- The ministry list and leads, from Dwayne.
- The names and emails of the Leadership group (the pastors and Patrick), and anyone besides Dwayne who should be an Admin.
- Access to DNS at stableserver.net, for the email domain records.
- A KCLC-owned login for creating the Supabase project, and a payment card for the paid plan.

## 12. Calls made by Claude (check while reading)
- A path (/portal), not a subdomain.
- Two-layer roles: church-wide plus per ministry.
- Any member of a ministry can propose that ministry's events. Leads edit them. Leadership and Admin approve.
- Church-wide folders accept uploads from Leadership, Admin and ministry leads (December 14, 2026). Leadership-only folders stay with Leadership and Admin.
- Manifest priority is tagged by hand on events, not inferred from the month.
- Idle sign-out after 12 hours, or 30 days on trusted devices.
- The 21-day lead-time flag.
- Patrick's planning form is not rebuilt. The portal tracks status and holds the submitted file.
- Supabase in the Canada (Central) region.
