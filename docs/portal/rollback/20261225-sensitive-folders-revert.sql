-- DRAFT, NOT APPLIED. Not a migration: it lives outside supabase/migrations on
-- purpose. Reverts sensitive folders (20261225000100 to 20261225000300) if the
-- code itself must go. Spec: "Rollback" in
-- docs/superpowers/specs/2026-12-16-sensitive-folders-design.md.
--
-- Before this: a super admin turns Sensitive off on every folder (that alone
-- restores the old visibility, no deploy), then the app merge is reverted.
-- Only then apply this, as one transaction, through the SQL editor or a new
-- dated migration copied from it.
--
-- What it does
--   1. Turns every flag off and deletes every unlock.
--   2. Drops the two guard triggers and the restrictive policies from parts 1
--      and 2 (if exists, so it works whether or not part 2 was pushed).
--   3. Restores the previous bodies of can_see_folder and can_manage_folder
--      (20261214000200), can_upload_to (20261215001400), guard_ministry_plan
--      (20261215000200) and mfa_satisfied (20261215001500), with create or
--      replace.
--   4. my_access lost a column, so it is dropped, created with the columns of
--      20261223000100 and granted again (create or replace can't remove a
--      returned column).
-- What it keeps
--   * public.sensitive_access_log and its policies, for its 24-month
--     retention. Nobody writes to it once the app is reverted. The pg_cron
--     job 'portal-prune-sensitive' and portal.prune_sensitive_access_log()
--     (part 3) stay, so the record still ages out on time.
--   * portal.folder_orphan_paths() and portal.upload_too_old() (part 3) and
--     the storage sweep's use of the first: it lists only sensitive folders'
--     uploads with no files row, so with every flag off it lists nothing.
--     Normal folders' orphans stay on the manual monthly sweep.
--   * The part 2 functions (log_sensitive_access, the ticket checks, the
--     attempt limit, and grant_sensitive_unlock and lock_my_sensitive_folders
--     as recreated there). With every flag off and the policies above
--     dropped, nothing calls them; they only write the record. The same goes
--     for the security fix wave's functions (can_manage_sensitive,
--     sensitive_factor_ready, has_file_ticket, sensitive_actor_emails,
--     lock_my_session_sensitive_folders and the four-argument
--     grant_sensitive_unlock). The record keeps its select policy, gated on
--     can_manage_sensitive(), so super admins at aal2 can still read it.
--   * folders.sensitive (all false), sensitive_unlocks (empty) and the new
--     helper functions: unused, harmless, and dropping them would need the
--     part 2 functions that read them dropped first. A later cleanup can drop
--     them in dependency order.

begin;

-- 1 ---------------------------------------------------------------------------
update public.folders set sensitive = false where sensitive;
delete from public.sensitive_unlocks;

-- 2 ---------------------------------------------------------------------------
drop trigger if exists guard_folder_sensitive on public.folders;
drop trigger if exists guard_sensitive_membership on public.ministry_members;

drop policy if exists folders_sensitive_select on public.folders;
drop policy if exists folders_sensitive_write on public.folders;
drop policy if exists folders_sensitive_delete on public.folders;
drop policy if exists files_sensitive_select on public.files;
drop policy if exists files_sensitive_insert on public.files;
drop policy if exists files_sensitive_delete on public.files;
drop policy if exists portal_files_sensitive_select on storage.objects;
drop policy if exists portal_files_sensitive_insert on storage.objects;
drop policy if exists portal_files_sensitive_delete on storage.objects;

-- 3 ---------------------------------------------------------------------------
create or replace function portal.can_see_folder(folder uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.folders f
    where f.id = folder
      and case f.visibility
            when 'all' then portal.is_approved()
            when 'leadership' then portal.is_leadership()
            when 'ministry' then portal.is_member(f.ministry_id) or portal.is_leadership()
            else false
          end
  )
$$;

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

create or replace function portal.can_manage_folder(folder uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select portal.is_admin() or exists (
    select 1 from public.folders f
    where f.id = folder
      and f.ministry_id is not null
      and portal.is_lead(f.ministry_id)
  )
$$;

create or replace function portal.guard_ministry_plan()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  api boolean := current_user in ('authenticated', 'anon');
  file_ministry uuid;
begin
  if api then
    if new.ministry_id is distinct from old.ministry_id
       or new.created_at is distinct from old.created_at then
      raise exception 'plan ministry and created date are read-only' using errcode = '42501';
    end if;
    new.updated_by := old.updated_by;
    new.updated_at := old.updated_at;

    if new.status is distinct from old.status
       and not portal.can_set_plan_status(new.ministry_id, new.status) then
      raise exception 'you cannot set this plan status' using errcode = '42501';
    end if;
  end if;

  if new.file_id is not null and new.file_id is distinct from old.file_id then
    select fo.ministry_id into file_ministry
    from public.files fi
    join public.folders fo on fo.id = fi.folder_id
    where fi.id = new.file_id;
    if file_ministry is null or file_ministry is distinct from new.ministry_id then
      raise exception 'plan file must be in this ministry’s folder' using errcode = '23514';
    end if;
  end if;

  if new.status is distinct from old.status or new.file_id is distinct from old.file_id then
    new.updated_by := (select auth.uid());
    new.updated_at := now();
  end if;

  return new;
end
$$;

create or replace function portal.mfa_satisfied()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
    or not exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.status = 'approved'
        and p.church_role in ('super_admin', 'admin', 'leadership')
        and coalesce(p.mfa_required_from, '-infinity'::date)
            <= (now() at time zone 'America/Toronto')::date
    )
$$;

-- 4 ---------------------------------------------------------------------------
drop function portal.my_access();
create function portal.my_access()
returns table (
  status public.account_status,
  church_role public.church_role,
  mfa_required_from date,
  email_announcements boolean,
  email_digest boolean,
  details_answered_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select p.status, p.church_role, p.mfa_required_from, p.email_announcements, p.email_digest,
         p.details_answered_at
  from public.profiles p
  where p.id = (select auth.uid())
$$;

revoke all on function portal.my_access() from public, anon, authenticated, service_role;
grant execute on function portal.my_access() to authenticated, service_role;

commit;
