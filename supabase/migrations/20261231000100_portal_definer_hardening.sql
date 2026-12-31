-- Definer hardening: four LOW findings from the review of the SECURITY DEFINER
-- functions authenticated can execute.
--
-- L1. Existence oracles. Four helpers answered any signed-in caller about any
--     path, folder or ministry. They stay executable (RLS policies, invoker
--     triggers and the app call them as the user) but now answer only callers
--     who could see the thing anyway:
--     * portal.folder_is_sensitive(folder): the real answer for the service
--       role and other trusted callers (no API role on the JWT), inside a
--       trigger, for admins and super admins, for anyone who can see the
--       folder, and for a lead of its ministry (can_manage_folder lets leads
--       manage their ministry's folders). Null for everyone else, so a hidden
--       folder and a missing one look the same. A null folder (forum paths)
--       stays false. Every policy uses it as `not folder_is_sensitive(x) or
--       ...`, so null fails closed; the guard triggers keep the real answer
--       through pg_trigger_depth().
--     * portal.ministry_has_sensitive_folder(ministry): the same callers,
--       with ministry members in place of folder viewers. Null otherwise.
--     * portal.file_row_exists(path): approved callers only, as before (false
--       otherwise), and then only for paths in a folder they can see, a forum
--       thread they can see, or as an admin. Null otherwise: both storage
--       delete policies use `not file_row_exists(name)`, so null keeps the
--       object.
--     * portal.upload_too_old(path): approved callers who can see the path's
--       folder, and trusted callers. Null otherwise; the one policy that uses
--       it reads `not upload_too_old(...)`, so null refuses.
-- L2. portal.set_plan_approver: an admin can't change their own approval.
--     Super admins still can.
-- L3. portal.log_admin_event: authenticated loses EXECUTE, so a signed-in
--     admin can't write arbitrary audit rows. Its audit entries now come from
--     where the work happens:
--     * ministry.rename and ministry.archive: written by a new definer trigger
--       on public.ministries (portal.audit_ministry_change), with the same
--       detail the app wrote, only when the name or archived flag changes.
--     * digest.manual_send: written by the server through the service-role
--       client, actor taken from the verified session, refused while viewing.
--     * profile.avatar_set / profile.avatar_removed: portal.admin_set_avatar
--       (definer, owner can still execute) keeps calling it.
-- L4. portal.set_plan_dates: admins only (can_administer() and aal2), as the
--     other admin plan switches. Leadership no longer changes the deadlines.

-- L1 --------------------------------------------------------------------------
create or replace function portal.folder_is_sensitive(folder uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case
    when folder is null then false
    when coalesce((select auth.role()), '') not in ('authenticated', 'anon')
      or pg_trigger_depth() > 0
      or portal.is_admin()
      or portal.can_see_folder(folder)
      or exists (select 1 from public.folders f where f.id = folder and portal.is_lead(f.ministry_id))
      then exists (select 1 from public.folders f where f.id = folder and f.sensitive)
  end
$$;

create or replace function portal.ministry_has_sensitive_folder(p_ministry uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case
    when coalesce((select auth.role()), '') not in ('authenticated', 'anon')
      or pg_trigger_depth() > 0
      or portal.is_admin()
      or portal.is_member(p_ministry)
      then exists (select 1 from public.folders f where f.ministry_id = p_ministry and f.sensitive)
  end
$$;

create or replace function portal.file_row_exists(path text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select portal.is_approved()
     and case
       when portal.is_admin()
         or portal.can_see_folder(portal.path_folder(path))
         or portal.can_see_thread(portal.forum_path_thread(path))
         then exists (select 1 from public.files f where f.storage_path = path)
           or exists (select 1 from public.forum_attachments a where a.storage_path = path)
     end
$$;

create or replace function portal.upload_too_old(path text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case
    when coalesce((select auth.role()), '') not in ('authenticated', 'anon')
      or (portal.is_approved() and portal.can_see_folder(portal.path_folder(path)))
      then exists (
        select 1 from storage.objects o
        where o.bucket_id = 'portal-files'
          and o.name = path
          and o.created_at < now() - interval '150 minutes'
      )
  end
$$;

-- L2 --------------------------------------------------------------------------
create or replace function portal.set_plan_approver(p_profile uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.profiles;
begin
  if not (portal.can_administer() and portal.session_aal2()) then
    raise exception 'you cannot change this plan' using errcode = '42501';
  end if;
  if p_profile = (select auth.uid()) and not portal.is_super_admin() then
    raise exception 'only a super admin can change their own plan approval' using errcode = '42501';
  end if;
  if p_on is null then
    raise exception 'invalid argument' using errcode = '22023';
  end if;

  select * into target from public.profiles where id = p_profile for update;
  if not found
     or (p_on and not (target.status = 'approved'
                       and target.church_role in ('leadership', 'admin', 'super_admin'))) then
    raise exception 'invalid argument' using errcode = '22023';
  end if;

  update public.profiles set approves_plans = p_on where id = p_profile;

  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  values ((select auth.uid()), 'plan.approver', 'profile', p_profile, jsonb_build_object('on', p_on));
end
$$;

-- L3 --------------------------------------------------------------------------
create function portal.audit_ministry_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
begin
  if new.name is distinct from old.name then
    insert into public.audit_log (actor_id, action, target_type, target_id, detail)
    values (actor, 'ministry.rename', 'ministry', new.id,
            jsonb_build_object('old_name', old.name, 'name', new.name));
  end if;
  if new.archived is distinct from old.archived then
    insert into public.audit_log (actor_id, action, target_type, target_id, detail)
    values (actor, 'ministry.archive', 'ministry', new.id,
            jsonb_build_object('name', old.name, 'archived', new.archived));
  end if;
  return new;
end
$$;

create trigger audit_ministry_change
  after update on public.ministries
  for each row execute function portal.audit_ministry_change();

revoke all on function portal.audit_ministry_change() from public, anon, authenticated, service_role;
revoke all on function portal.log_admin_event(text, text, uuid, jsonb) from public, anon, authenticated;

-- L4 --------------------------------------------------------------------------
create or replace function portal.set_plan_dates(p_initial date, p_revised date, p_board date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  before_row public.plan_dates;
begin
  if not (portal.can_administer() and portal.session_aal2()) then
    raise exception 'you cannot change this plan' using errcode = '42501';
  end if;

  select * into before_row from public.plan_dates where id for update;

  update public.plan_dates
     set initial_due = p_initial,
         revised_due = p_revised,
         board_signoff = p_board,
         updated_by = (select auth.uid()),
         updated_at = now()
   where id;

  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  values ((select auth.uid()), 'plan.dates', 'plan_dates', null,
          jsonb_build_object(
            'from', jsonb_build_object('initial_due', before_row.initial_due,
                                       'revised_due', before_row.revised_due,
                                       'board_signoff', before_row.board_signoff),
            'to', jsonb_build_object('initial_due', p_initial,
                                     'revised_due', p_revised,
                                     'board_signoff', p_board)));
end
$$;
