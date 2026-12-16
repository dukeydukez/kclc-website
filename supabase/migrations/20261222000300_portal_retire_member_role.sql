-- KCLC staff portal: retire the `member` church role.
--
-- The portal is for approved staff only, never volunteers or congregation
-- members (Dwayne, December 13 and 16, 2026). No rule in the database or the
-- app ever told `member` apart from `staff`, so the role only invited the
-- wrong people in.
--
-- Postgres can't drop a value from an enum that columns use, so
-- public.church_role keeps 'member' as a dead value and:
--   1. Any profile still holding 'member' becomes 'staff'. Their access doesn't
--      change (it was the same as staff). audit_profile_change writes one
--      'profile.church_role' row per person moved, { from: member, to: staff },
--      with no actor, so the move is on record. This can't fail on live data:
--      staff need no two-step date and can't trip guard_last_admin.
--   2. A check constraint refuses 'member' from every writer from now on,
--      the service role and the migration role included.
-- The app stops offering it too (src/lib/portal/admin/schema.ts and
-- src/components/portal/admin/format.ts).

update public.profiles set church_role = 'staff' where church_role = 'member';

alter table public.profiles
  add constraint profiles_church_role_not_member check (church_role <> 'member');
