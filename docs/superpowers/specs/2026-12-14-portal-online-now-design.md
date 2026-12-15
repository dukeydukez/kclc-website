# "Online now" for admins: design

Approved by Dwayne, Dec 14, 2026. Research: docs/research/2026-12-14-supabase-realtime-presence.md

## Why
Admins want to see which staff have the portal open right now. Dwayne: "only admins and super admin can see online. I don't think it's needed for everyone".

## Goals
- Admins and super admins see a green dot on online people in the Directory, and an "Online now" row on Home.
- Every approved staff member with the portal open appears online, unless they turn it off.
- "Show me as online" switch in Account, on by default. Copy: "Admins can see when you’re in the portal. A tab left open in the background still counts for up to 10 minutes." After a successful save a polite line reads "Saved. Admins can see you’re online." or "Saved. You’re hidden from admins."

## Non-goals and anti-goals
- No "last seen" times, no history, no online counts stored anywhere.
- Non-admins see nothing new except the Account switch.
- Never shows pending, rejected or offboarded accounts.

## Approaches considered
1. **Supabase Realtime Presence, private channel (chosen).** Live, nothing stored, permissions in RLS. Verified in Realtime source that non-readers can still announce themselves.
2. Heartbeat column (`last_seen_at`) polled by admins. Always works, but stores activity times. Kept as the fallback if the live check fails.
3. Presence on a public channel with UI hiding. Rejected: anyone signed in could read the list.

## Decided
- Channel `portal:online`, `private: true`, presence key = profile id (one entry per person across tabs/devices).
- RLS on `realtime.messages` per the research table. Uses `portal.is_approved()`, `portal.is_admin()`, `portal.is_super_admin()`, `portal.mfa_satisfied()`. No broadcast write for anyone.
- Setting stored as `profiles.show_online boolean not null default true`, editable by the owner only (existing profile update guard must allow it).
- Opted-out people never call `track()`. Untrack after 10 minutes with the tab hidden; track again on return.
- Payload: `{}` or a timestamp only. Names and photos come from Directory data.
- Home row: admins only, up to 6 faces plus "+N", each showing a first name and linking to the person in the Directory; "+N" links to `/portal/directory?online=1`, the Directory filtered to online people (admin-only toggle). Faces are in name order, so "+N" hides the later names alphabetically. Hidden when nobody else is online.
- Directory dot: green with a white ring on the avatar, plus visually-hidden text "Online" for screen readers. Colour from KCLC tokens (needs a green token if none exists; Design Office checks contrast).
- A "What's new" entry ships in the same commit, written for staff: the Account switch and what admins see.
- Supabase dashboard: turn off Realtime "Allow public access" (Dwayne approves the settings change).

## Left to the builder
Hook shape, component split, test approach for the presence client (mock the channel).

## Release
DB push first (migration: column + policies), then main. Design Office SHIP before release. Live check with a non-admin account after release.
