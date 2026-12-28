-- KCLC staff portal: Super Admin "View as", part 2 (read paths follow
-- portal.viewer_id()). Spec: docs/superpowers/specs/2026-12-27-portal-view-as-design.md,
-- section 3. GENERATED from the live catalogue on 2026-12-27 by
-- scripts/view-as-inventory.mjs, then reviewed by hand. Don't edit by hand:
-- change the generator's rules or hand classifications and run
--   npm run gen:view-as
-- which rewrites this file and supabase/view-as-inventory.json (the checked
-- inventory src/test/pg/view-as-fidelity.test.ts holds the schema to).
--
-- 1. Functions (18): every portal/public function whose source reads
--    auth.uid() and is stable or immutable is recreated from its latest
--    definition (pg_get_functiondef) with each auth.uid() replaced by
--    portal.viewer_id(). Same signatures, so grants and comments carry over.
--    Volatile functions are writes and keep auth.uid() (59 kept in all).
--    Hand classifications:
--      swap portal.my_badge_count(): volatile only because it is plpgsql;
--        read-only badge RPC granted to authenticated (brief).
--      keep portal.badge_counts(uuid[]): auth.uid() appears only in a
--        comment; counts for the profile ids it is given (my_badge_count
--        passes the viewer).
--      keep portal.under_upload_cap(): write-only: used only in insert with
--        check (portal_forum_insert, portal_avatars_insert).
--      keep portal.has_delete_ticket(text): write-only: used only in the
--        delete policy portal_files_sensitive_delete.
--      keep portal.viewer_id(), portal.is_viewing(), portal.my_view_state(),
--        portal.start_view_as(uuid), portal.end_view_as(text): view-as
--        itself.
-- 2. Policies (4): every SELECT or ALL policy in public, portal,
--    storage and realtime whose using clause reads auth.uid() gets that clause
--    with portal.viewer_id() instead. An ALL policy with no with check of its
--    own would otherwise use the new using for inserts and updates too, so it
--    also gets with check (<its original using>). Insert, update and delete
--    policies and every with check are left as they are: writes are refused
--    while viewing (part 3) and keep judging the real caller.
--    Held back on auth.uid():
--      public.calendar_feeds calendar_feeds_own: the row holds the person's
--        calendar feed token, a secret of theirs (spec anti-goal); while
--        viewing the super admin sees only their own feed row.
--      public.push_prefs push_prefs_select_own: the person's notification
--        preferences, hidden while viewing (spec section 6), held like
--        calendar_feeds; while viewing the super admin sees only their own
--        prefs.
--      public.push_subscriptions push_subscriptions_select_own: the person's
--        push devices (spec anti-goal; outside view-as a super admin can't
--        read them either); while viewing the super admin sees only their own
--        devices.
--
-- Not viewing, viewer_id() is auth.uid(), so nothing changes for anyone.
-- Sensitive folders stay closed while viewing without a rule of their own:
-- current_unlock() keys on the profile and the session, and the viewed
-- person's unlocks belong to their sessions, never the super admin's.

-- 1 ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION portal.can_approve_plans()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.profiles p
    where p.id = (select portal.viewer_id())
      and p.status = 'approved'
      and p.approves_plans
      and p.church_role in ('leadership', 'admin', 'super_admin')
  )
$function$;

CREATE OR REPLACE FUNCTION portal.can_upload_to(folder uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.folders f
    where f.id = folder
      and portal.can_see_folder(f.id)
      and (not f.sensitive or portal.current_unlock(f.id) is not null)
      and case
            when f.ministry_id is null then
              portal.is_leadership()
              or (
                f.visibility = 'all'
                and exists (
                  select 1
                  from public.ministry_members m
                  join public.profiles p on p.id = m.profile_id
                  where m.profile_id = (select portal.viewer_id())
                    and m.role = 'lead'
                    and p.status = 'approved'
                )
              )
            else portal.is_member(f.ministry_id) or portal.is_leadership()
          end
  )
$function$;

CREATE OR REPLACE FUNCTION portal.current_unlock(p_folder uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select u.id
  from public.sensitive_unlocks u
  where u.profile_id = (select portal.viewer_id())
    and u.session_id = portal.current_session_id()
    and u.folder_id = p_folder
    and u.unlocked_at >= now() - portal.sensitive_unlock_window()
  order by u.unlocked_at desc
  limit 1
$function$;

CREATE OR REPLACE FUNCTION portal.has_file_ticket(path text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.sensitive_access_log l
    where l.actor_id = (select portal.viewer_id())
      and l.storage_path = path
      and l.unlock_id = portal.current_unlock(portal.path_folder(path))
      and l.at >= now() - interval '2 minutes'
      and l.kind in ('view', 'download')
  )
$function$;

CREATE OR REPLACE FUNCTION portal.has_read_ticket(path text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.sensitive_access_log l
    where l.actor_id = (select portal.viewer_id())
      and l.storage_path = path
      and l.unlock_id = portal.current_unlock(portal.path_folder(path))
      and l.at >= now() - interval '2 minutes'
      and l.kind in ('upload', 'delete')
      and not exists (select 1 from public.files fi where fi.storage_path = path)
  )
$function$;

CREATE OR REPLACE FUNCTION portal.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.profiles p
    where p.id = (select portal.viewer_id())
      and p.status = 'approved'
      and p.church_role in ('super_admin', 'admin')
  )
$function$;

CREATE OR REPLACE FUNCTION portal.is_approved()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.profiles p
    where p.id = (select portal.viewer_id()) and p.status = 'approved'
  )
$function$;

CREATE OR REPLACE FUNCTION portal.is_lead(ministry uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.ministry_members m
    join public.profiles p on p.id = m.profile_id
    where m.ministry_id = ministry
      and m.profile_id = (select portal.viewer_id())
      and m.role = 'lead'
      and p.status = 'approved'
  )
$function$;

CREATE OR REPLACE FUNCTION portal.is_leadership()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.profiles p
    where p.id = (select portal.viewer_id())
      and p.status = 'approved'
      and p.church_role in ('super_admin', 'admin', 'leadership')
  )
$function$;

CREATE OR REPLACE FUNCTION portal.is_member(ministry uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.ministry_members m
    join public.profiles p on p.id = m.profile_id
    where m.ministry_id = ministry
      and m.profile_id = (select portal.viewer_id())
      and p.status = 'approved'
  )
$function$;

CREATE OR REPLACE FUNCTION portal.is_super_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.profiles p
    where p.id = (select portal.viewer_id())
      and p.status = 'approved'
      and p.church_role = 'super_admin'
  )
$function$;

CREATE OR REPLACE FUNCTION portal.mfa_satisfied()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
    or (
      not exists (
        select 1 from public.profiles p
        where p.id = (select portal.viewer_id())
          and p.status = 'approved'
          and p.church_role in ('super_admin', 'admin', 'leadership')
          and coalesce(p.mfa_required_from, '-infinity'::date)
              <= (now() at time zone 'America/Toronto')::date
      )
      and not exists (
        select 1
        from public.ministry_members m
        join public.profiles p on p.id = m.profile_id
        join public.folders f on f.ministry_id = m.ministry_id and f.sensitive
        where m.profile_id = (select portal.viewer_id())
          and p.status = 'approved'
      )
    )
$function$;

CREATE OR REPLACE FUNCTION portal.my_access()
 RETURNS TABLE(status public.account_status, church_role public.church_role, mfa_required_from date, email_announcements boolean, email_digest boolean, details_answered_at timestamp with time zone, sensitive_member boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.status, p.church_role, p.mfa_required_from, p.email_announcements, p.email_digest,
         p.details_answered_at,
         p.status = 'approved' and exists (
           select 1
           from public.ministry_members m
           join public.folders f on f.ministry_id = m.ministry_id and f.sensitive
           where m.profile_id = p.id
         )
  from public.profiles p
  where p.id = (select portal.viewer_id())
$function$;

CREATE OR REPLACE FUNCTION portal.my_badge_count()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select portal.viewer_id());
begin
  if v_uid is null or not portal.is_approved() or not portal.mfa_satisfied() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return coalesce((select b.badge from portal.badge_counts(array[v_uid]) b), 0);
end;
$function$;

CREATE OR REPLACE FUNCTION portal.my_details()
 RETURNS TABLE(preferred_name text, birthday_month smallint, birthday_day smallint, birth_year smallint, details_answered_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.preferred_name, p.birthday_month, p.birthday_day, p.birth_year, p.details_answered_at
  from public.profiles p
  where p.id = (select portal.viewer_id())
    and portal.is_approved()
    and portal.mfa_satisfied()
$function$;

CREATE OR REPLACE FUNCTION portal.my_show_online()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.show_online
  from public.profiles p
  where p.id = (select portal.viewer_id())
$function$;

CREATE OR REPLACE FUNCTION portal.opened_in_unlock(folder uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.sensitive_access_log l
    where l.actor_id = (select portal.viewer_id())
      and l.folder_id = folder
      and l.kind = 'folder_open'
      and l.unlock_id = portal.current_unlock(folder)
  )
$function$;

CREATE OR REPLACE FUNCTION portal.profile_contact(p_profile uuid)
 RETURNS TABLE(email text, phone text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with caller as (
    select (select portal.viewer_id()) as id,
           portal.is_super_admin() as super_admin
  )
  select
    case when p.directory_show_email or p.id = c.id or c.super_admin then p.email end,
    case when p.directory_show_phone or p.id = c.id or c.super_admin then p.phone end
  from public.profiles p, caller c
  where p.id = p_profile
    and portal.is_approved()
    and portal.mfa_satisfied()
    and (p.status = 'approved' or p.id = c.id or c.super_admin)
$function$;

-- 2 ---------------------------------------------------------------------------
alter policy profiles_select on public.profiles
  using (((id = ( SELECT portal.viewer_id() AS uid)) OR (( SELECT portal.is_approved() AS is_approved) AND (status = 'approved'::public.account_status)) OR ( SELECT portal.is_super_admin() AS is_super_admin)));

alter policy section_visits_select_own on public.section_visits
  using (((profile_id = ( SELECT portal.viewer_id() AS uid)) AND ( SELECT portal.is_approved() AS is_approved)));

alter policy portal_avatars_select on storage.objects
  using (((bucket_id = 'portal-avatars'::text) AND ( SELECT portal.is_approved() AS is_approved) AND ( SELECT portal.mfa_satisfied() AS mfa_satisfied) AND ((portal.avatar_path_owner(name) = ( SELECT portal.viewer_id() AS uid)) OR ( SELECT portal.is_admin() AS is_admin) OR (EXISTS ( SELECT 1
   FROM public.profiles p
  WHERE ((p.id = portal.avatar_path_owner(objects.name)) AND (p.status = 'approved'::public.account_status)))))));

alter policy portal_forum_select on storage.objects
  using (((bucket_id = 'portal-files'::text) AND ((EXISTS ( SELECT 1
   FROM public.forum_attachments a
  WHERE (a.storage_path = objects.name))) OR ((owner_id = (( SELECT portal.viewer_id() AS uid))::text) AND portal.can_see_thread(portal.forum_path_thread(name)))) AND ( SELECT portal.mfa_satisfied() AS mfa_satisfied)));
