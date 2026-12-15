-- "Show me as online" is private: nobody reads anyone else's choice.
--
-- 20261219000100 granted select (show_online) to authenticated, which let any
-- approved staff member list who had opted out. The column grant goes, and the
-- caller reads their own value through portal.my_show_online() instead. The
-- owner still changes it through the existing table-level UPDATE grant; the
-- update's WHERE and RETURNING use only id, which stays selectable.

revoke select (show_online) on public.profiles from authenticated;

-- The caller's own switch, or null when they have no profile row.
create function portal.my_show_online()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p.show_online
  from public.profiles p
  where p.id = (select auth.uid())
$$;

revoke all on function portal.my_show_online() from public, anon, authenticated;
grant execute on function portal.my_show_online() to authenticated, service_role;
