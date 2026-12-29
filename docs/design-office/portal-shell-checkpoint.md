# Design Office evidence pack: KCLC staff portal shell, home, sign-in (checkpoint round 1)

Status: checkpoint before Tasks 11-14 reuse the UI kit. Not a launch SHIP; the launch SHIP runs in Task 15 on every screen.

## Piece
A private, signed-in web app at kclcministries.org/portal for Kingsway Community Life Centre staff and ministry leaders (about 20-60 people at launch, congregation later). Screens under review: the portal shell (desktop sidebar, mobile bottom tab bar), the home page (filled and empty states), and sign-in. Daily-use tool, not a campaign.

## One-page brief
- **Truth:** KCLC is one church running many ministries off scattered WhatsApp threads, emails and a paper calendar; 2027 is planned around twelve named monthly themes (Jan Consecration ... Dec Prophetic) and four quarterly blackout Sundays. Source: Dec 13, 2026 staff presentation; plan in docs/superpowers/specs/2026-12-13-staff-portal-design.md.
- **Insight chain:** Leaders miss dates. Why? The schedule lives in five places. Why? No single place feels official. Why? Nothing the church owns says "this is the house calendar." Why does that matter? Leaders trust what comes from the house, not from a thread. So the portal has to feel like the church's own room, not a SaaS dashboard: the month's theme first, then the week.
- **Audience feeling (first second):** "This is ours, and I know what's happening this week."
- **Action:** check this week, open an update, propose an event.
- **Idea (one sentence):** Open every week on the month's theme, the way a bulletin opens on Sunday.
- **Touchpoint map (the screens are the touchpoints):** Home (theme hero, 12-month strip, this week with Manifest priority chips) → Calendar (Task 11: filter by priority, propose event) → Propose event (Task 11: theme and priority chosen at entry) → Updates (Task 14: church-wide and ministry posts) → Files (Task 13: Brand & Media) → Account (sign out, 2FA, calendar feed). The theme and the three Manifest priorities are the thread through every screen.
- **Constraints:** KCLC public-site palette and type (navy #131537, burgundy #6B2640, gold #E8B820, off-white #F5F5F0; Georgia display, Calibri/Segoe body); KCLC logo fixed; KJV scripture labelled "(KJV)"; Canadian English, no em dashes; WCAG AA; no transition-all, no default Tailwind blue/indigo.
- **Routes:** no three-route exploration was run. The kit extends the approved public site's system. Reviewers should judge it as a UI system and say plainly if that's not enough.

## Renders (real size, Playwright, fixture data via dev-only preview route)
docs/screenshots/portal/
- home-1440.png, home-1440-fold.png, home-390.png, home-390-fold.png (filled)
- home-empty-1440*.png, home-empty-390*.png (no data / fresh install)
- sign-in-1440*.png, sign-in-390*.png
Context = the screen itself (desktop browser, phone). No device mockups.

## Measured contrast (WCAG ratios)
navy text on gold 9.50 · white on gold 1.86 (fails; must never be used) · white on navy 17.65 · off-white on navy 16.13 · subtext #555566 on off-white 6.67, on white 7.30 · form border #7C7D8F on white 4.05 · burgundy on white 10.63.
Mobile tab targets 56 px; desktop nav 44 px; safe-area insets applied. Motion: transform/opacity only.

## Open decision for reviewers
Primary button colour. Sign-in uses gold with navy text; the new shared kit (src/components/portal/ui.tsx) uses navy with white text. One must win before four more screens are built on the kit.

## Facts and consent
All names/events on the home renders are fixture data, not real people. No photography. Theme names from the staff presentation.
