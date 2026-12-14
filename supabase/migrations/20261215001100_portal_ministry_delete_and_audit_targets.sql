-- KCLC staff portal (Phase 2): ministries can't be deleted through the API, and
-- an admin event's target must fit its action.
--
-- 1. Ministries are archived, never deleted. A delete cascades to members,
--    events, plans and content, and the app never issues one. Until now any
--    admin, even at aal1, could DELETE through PostgREST (the table-level grant
--    in 20261214000100 plus ministries_admin_write, which is `for all`). The
--    grant is revoked; there is no delete-only policy to drop, and
--    ministries_admin_write stays for insert and update. The service role
--    keeps delete for dashboard clean-up.
-- 2. portal.log_admin_event (20261215000900) checked only that a target type
--    was given. It now pins the target per action, so an audit row can never
--    read as being about the wrong person or ministry:
--      digest.manual_send      target type 'digest',   target id null
--      ministry.*              target type 'ministry', an existing ministry
--      profile.avatar_*        target type 'profile',  an existing profile
--    A mismatch raises 22023. Signature and grants are unchanged (create or
--    replace keeps them); portal.admin_set_avatar (1000) already passes
--    'profile' and a real profile id.

-- 1 ---------------------------------------------------------------------------
revoke delete on public.ministries from authenticated;

-- 2 ---------------------------------------------------------------------------
create or replace function portal.log_admin_event(p_action text, p_target_type text, p_target_id uuid, p_detail jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not (portal.can_administer() and portal.session_aal2()) then
    raise exception 'only an admin at aal2 can write admin audit entries' using errcode = '42501';
  end if;

  if p_action = 'digest.manual_send' then
    if p_target_type is distinct from 'digest' or p_target_id is not null then
      raise exception 'digest.manual_send takes the digest as its target, with no id' using errcode = '22023';
    end if;
  elsif p_action in ('ministry.rename', 'ministry.archive') then
    if p_target_type is distinct from 'ministry'
      or p_target_id is null
      or not exists (select 1 from public.ministries m where m.id = p_target_id) then
      raise exception '% takes an existing ministry as its target', p_action using errcode = '22023';
    end if;
  elsif p_action in ('profile.avatar_set', 'profile.avatar_removed') then
    if p_target_type is distinct from 'profile'
      or p_target_id is null
      or not exists (select 1 from public.profiles p where p.id = p_target_id) then
      raise exception '% takes an existing profile as its target', p_action using errcode = '22023';
    end if;
  else
    raise exception 'unknown admin event' using errcode = '22023';
  end if;

  if p_detail is not null and (jsonb_typeof(p_detail) <> 'object' or pg_column_size(p_detail) > 4096) then
    raise exception 'admin event detail must be a small object' using errcode = '22023';
  end if;

  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  values ((select auth.uid()), p_action, p_target_type, p_target_id, coalesce(p_detail, '{}'::jsonb));
end
$$;
