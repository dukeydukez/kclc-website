-- KCLC staff portal: the owner's name and email for approval notices.
--
-- Approve and decline email the event's owner. Leadership who aren't admins
-- can't read profiles.email, and portal.profile_contact hides it unless the
-- owner opted into the directory. This definer function returns exactly one
-- owner's name and email, only to approved leadership or admins past the
-- two-factor gate, only while the owner is approved, and only for an event
-- the caller confirmed or declined in the last ten minutes. guard_event
-- stamps approved_by and approved_at on both decisions, so the address can't
-- be harvested by walking event ids: it follows a decision just made.

create function portal.event_owner_contact(p_event uuid)
returns table (full_name text, email text)
language sql stable security definer
set search_path = ''
as $$
  select p.full_name, p.email
  from public.events e
  join public.profiles p on p.id = e.owner_id
  where e.id = p_event
    and e.status in ('confirmed', 'declined')
    and e.approved_by = (select auth.uid())
    and e.approved_at > now() - interval '10 minutes'
    and p.status = 'approved'
    and portal.is_leadership()
    and portal.mfa_satisfied()
$$;

revoke all on function portal.event_owner_contact(uuid) from public, anon, authenticated;
grant execute on function portal.event_owner_contact(uuid) to authenticated, service_role;
