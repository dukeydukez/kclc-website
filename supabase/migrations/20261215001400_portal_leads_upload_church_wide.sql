-- KCLC staff portal: ministry leads may upload into church-wide folders.
--
-- Decision from the church's admin: a lead of any ministry can add files to a
-- church-wide folder. Replaces portal.can_upload_to from 20261214000200.
--
-- Who can upload now
--   * Church-wide folder (ministry_id null):
--       visibility 'all'        -> leadership and admins, or a lead of any
--                                   ministry (approved, ministry_members.role = 'lead');
--       visibility 'leadership' -> leadership and admins only. A lead can't see
--                                   these folders, and the rule stays tight in
--                                   its own right: the lead branch applies to
--                                   'all' folders only.
--   * Ministry folder: a member of that ministry, or leadership. Unchanged.
--   * A plain team member of a ministry still can't upload church-wide.
--   * Nothing else moves: deletes still need a lead of the folder's ministry or
--     an admin (portal.can_manage_folder), and folder visibility is untouched.
--
-- portal.can_see_folder is still checked first, so every branch also needs the
-- folder to be visible to the caller. The storage insert policy and the files
-- insert policy both call this function, so this one change covers both.
-- Same language, security definer, empty search_path and stable as before, and
-- the same grants: callable by authenticated and service_role, not by anon.

create or replace function portal.can_upload_to(folder uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.folders f
    where f.id = folder
      and portal.can_see_folder(f.id)
      and case
            when f.ministry_id is null then
              portal.is_leadership()
              or (
                f.visibility = 'all'
                and exists (
                  select 1
                  from public.ministry_members m
                  join public.profiles p on p.id = m.profile_id
                  where m.profile_id = (select auth.uid())
                    and m.role = 'lead'
                    and p.status = 'approved'
                )
              )
            else portal.is_member(f.ministry_id) or portal.is_leadership()
          end
  )
$$;

revoke all on function portal.can_upload_to(uuid) from public, anon, authenticated, service_role;
grant execute on function portal.can_upload_to(uuid) to authenticated, service_role;
