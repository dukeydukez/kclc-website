-- KCLC staff portal: Super Admin "View as", part 3 (writes are refused while
-- viewing). Spec: docs/superpowers/specs/2026-12-27-portal-view-as-design.md,
-- section 4, layers 1 and 2. Part 2 (20261227000200) made the read helpers
-- judge portal.viewer_id(), so write functions that call them now judge the
-- viewed person; this blanket refusal is what keeps that safe.
--
-- The contract the app matches on: SQLSTATE P0001, message exactly
-- 'view_as_read_only'.
--
-- 1. portal.refuse_while_viewing(), a trigger function: raises
--    view_as_read_only when portal.is_viewing(), otherwise lets the row
--    through unchanged. Security definer so every writer can reach
--    is_viewing() (anon and the auth admin role have no execute grant on it,
--    and trigger functions get none either). Service role, cron and anon have
--    no session row, so is_viewing() is false for them; a write with no
--    auth.uid() returns before calling is_viewing() at all, so bulk trusted
--    writes skip the per-row lookup.
-- 2. Trigger refuse_while_viewing, before insert or update or delete, for each
--    row, on every base table in public and portal, attached by a loop over
--    information_schema.tables. Two tables are left out of the loop:
--      portal.view_as_sessions   the viewing state itself; the only table
--                                with no refusal at all
--      public.audit_log          gets its own variant (2a) instead
--    Any table created after this migration needs its own
--      create trigger refuse_while_viewing before insert or update or delete
--        on <table> for each row execute function portal.refuse_while_viewing();
--    src/test/pg/view-as-read-only.test.ts fails until it has one.
-- 2a. portal.refuse_while_viewing_audit() and trigger
--    refuse_while_viewing_audit on public.audit_log, same shape: while
--    viewing, refuses every insert, update and delete except an insert whose
--    action is 'view_as.start' or 'view_as.end', so start_view_as and
--    end_view_as can still log. Every other audit writer that authenticated
--    can reach (log_admin_event, log_admin_action, the audit_* triggers) is
--    refused, because Task 2 made their gates judge the viewed person. Those
--    two actions can't be forged another way: log_admin_event and
--    log_admin_action accept only their own fixed action lists, and
--    authenticated has no direct write on audit_log.
-- 3. storage.objects: restrictive policies portal_view_as_no_insert,
--    portal_view_as_no_update and portal_view_as_no_delete, each
--    not (select portal.is_viewing()). Restrictive rather than an edit to
--    each bucket's write policy: same effect, and a bucket policy added later
--    is covered too. They apply to every bucket.
-- 4. realtime.messages: restrictive insert policy
--    portal_online_presence_no_view_as, so a viewing session never announces
--    presence (or anything else) on a Realtime topic.

-- 1 ---------------------------------------------------------------------------
create function portal.refuse_while_viewing()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  -- With no caller (service role, cron, the auth admin) nobody can be viewing:
  -- return before the per-row viewer_id() lookup, so bulk trusted writes stay cheap.
  if (select auth.uid()) is null then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;
  if portal.is_viewing() then
    raise exception 'view_as_read_only' using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end
$$;

revoke all on function portal.refuse_while_viewing() from public, anon, authenticated, service_role;

-- 2 ---------------------------------------------------------------------------
do $$
declare
  t record;
begin
  for t in
    select table_schema, table_name
    from information_schema.tables
    where table_schema in ('public', 'portal')
      and table_type = 'BASE TABLE'
      and (table_schema, table_name) not in (('portal', 'view_as_sessions'), ('public', 'audit_log'))
    order by table_schema, table_name
  loop
    execute format(
      'create trigger refuse_while_viewing before insert or update or delete on %I.%I '
      'for each row execute function portal.refuse_while_viewing()',
      t.table_schema, t.table_name
    );
  end loop;
end
$$;

-- 2a --------------------------------------------------------------------------
create function portal.refuse_while_viewing_audit()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  -- Same early return as refuse_while_viewing(): no caller, no view check.
  if (select auth.uid()) is null then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;
  if portal.is_viewing()
     and not (tg_op = 'INSERT' and new.action in ('view_as.start', 'view_as.end')) then
    raise exception 'view_as_read_only' using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end
$$;

revoke all on function portal.refuse_while_viewing_audit() from public, anon, authenticated, service_role;

create trigger refuse_while_viewing_audit
  before insert or update or delete on public.audit_log
  for each row execute function portal.refuse_while_viewing_audit();

-- 3 ---------------------------------------------------------------------------
create policy portal_view_as_no_insert on storage.objects as restrictive
  for insert to authenticated
  with check (not (select portal.is_viewing()));

create policy portal_view_as_no_update on storage.objects as restrictive
  for update to authenticated
  using (not (select portal.is_viewing()))
  with check (not (select portal.is_viewing()));

create policy portal_view_as_no_delete on storage.objects as restrictive
  for delete to authenticated
  using (not (select portal.is_viewing()));

-- 4 ---------------------------------------------------------------------------
create policy portal_online_presence_no_view_as on realtime.messages as restrictive
  for insert to authenticated
  with check (not (select portal.is_viewing()));
