# Portal social links (short design)

Approved by Dwayne, December 14, 2026 ("yes, build it after the fixes").

## Intent
Staff can reach Kingsway's public social accounts from inside the portal.

## Design
- A small "Follow Kingsway" row with three icon links: Instagram (instagram.com/kclcministries), Facebook (facebook.com/kclcministries), YouTube (youtube.com/@KingswayCommunityLifeCentre).
- Desktop: bottom of the sidebar, above Sign out. Mobile: inside the More sheet.
- Each link opens in a new tab (`target="_blank" rel="noopener noreferrer"`), has an accessible name ("Kingsway on Instagram", etc.), and a 44 px tap target.
- One shared list of links (moved out of `src/components/Footer.tsx`) used by both the public footer and the portal.

## Approaches
- Icons in the shell (picked): always there, costs no space on any screen.
- A card on the portal home: only seen on one screen, competes with the work.
- A link to the public /connect page: an extra hop, leaves the portal.

## Non-goals
No follower counts, feeds or embeds: third-party scripts stay out of the portal (CSP).

## Constraints
Canadian English, no em dashes; no transition-all; no default blue; preview fixtures unchanged; Design Office round with the profile pictures screens.
