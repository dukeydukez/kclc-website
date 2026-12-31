-- Clears the Security Advisor warning anon_security_definer_function_executable.
-- public.rls_auto_enable() is Supabase's "enable RLS on new tables" event-trigger
-- function (owner postgres, default ACL = PUBLIC execute). Postgres already refuses
-- to call an event-trigger function directly, so this is hygiene, not a fix.
-- Event triggers fire without an EXECUTE check, so the trigger keeps working.
-- The function is created by the Supabase platform, not by our migrations, so it
-- doesn't exist in the PGlite test database: revoke only when it's there.
-- Approved by Dwayne, December 30, 2026 (LAUNCH-SIGNOFF held-back item 9).
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end
$$;
