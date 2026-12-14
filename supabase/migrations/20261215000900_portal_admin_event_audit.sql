-- KCLC staff portal (Phase 2): an audit writer for admin work that isn't about
-- one profile.
--
-- Audit rows
--   * public.audit_log stays written only by security definer triggers and
--     functions (see 20261214000100). portal.log_admin_action takes profile
--     actions only, so the digest's manual send (Task 8) and the ministry
--     rename and archive audit (Task 10) had been inserting with the service
--     role. They now call portal.log_admin_event through the admin's own
--     session, and the database, not the app, stamps the actor.
--   * The caller must pass portal.can_administer() (an approved admin past the
--     two-step gate) and portal.session_aal2(); otherwise 42501.
--   * Actions are an allow-list. profile.avatar_set and profile.avatar_removed
--     are reserved for the profile pictures plan (migration 20261215000800).
--   * Numbered 0900 because 0800 is reserved for profile pictures.
--
-- Ministry names are public copy
--   * A ministry's name and archived flag show on the public /events page, so
--     changing them needs aal2 in the database as well as in the app. Without
--     this, an admin at aal1 could update public.ministries straight through
--     the API and skip both the app's aal2 check and its audit row. The
--     restrictive policy below is ANDed with ministries_admin_write (and the
--     two-factor gate); inserts are unchanged.

create function portal.log_admin_event(p_action text, p_target_type text, p_target_id uuid, p_detail jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not (portal.can_administer() and portal.session_aal2()) then
    raise exception 'only an admin at aal2 can write admin audit entries' using errcode = '42501';
  end if;
  if p_action is null or p_action not in (
    'digest.manual_send',
    'ministry.rename',
    'ministry.archive',
    'profile.avatar_set',
    'profile.avatar_removed'
  ) then
    raise exception 'unknown admin event' using errcode = '22023';
  end if;
  if p_target_type is null or length(p_target_type) = 0 or length(p_target_type) > 40 then
    raise exception 'admin event needs a target type' using errcode = '22023';
  end if;
  if p_detail is not null and (jsonb_typeof(p_detail) <> 'object' or pg_column_size(p_detail) > 4096) then
    raise exception 'admin event detail must be a small object' using errcode = '22023';
  end if;

  insert into public.audit_log (actor_id, action, target_type, target_id, detail)
  values ((select auth.uid()), p_action, p_target_type, p_target_id, coalesce(p_detail, '{}'::jsonb));
end
$$;

revoke all on function portal.log_admin_event(text, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function portal.log_admin_event(text, text, uuid, jsonb) to authenticated;

-- 2 ---------------------------------------------------------------------------
create policy ministries_update_aal2 on public.ministries as restrictive
  for update to authenticated
  using ((select portal.session_aal2()))
  with check ((select portal.session_aal2()));
