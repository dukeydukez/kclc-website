-- KCLC staff portal (Phase 2): the super admin church role, part 1 of 2.
--
-- Postgres won't let a transaction use an enum value it added itself ("unsafe
-- use of new value"), and each migration file runs in one transaction. So the
-- value gets its own file and commits first; 20261215001500 then uses it
-- (helpers, policies, guards and the bootstrap promotion). Push both, in order.
--
-- 'super_admin' sorts first, so generated types list the roles from most to
-- least access.

alter type public.church_role add value if not exists 'super_admin' before 'admin';
