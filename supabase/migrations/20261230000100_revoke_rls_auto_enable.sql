-- Clears the Security Advisor warning anon_security_definer_function_executable.
-- public.rls_auto_enable() is Supabase's "enable RLS on new tables" event-trigger
-- function (owner postgres, default ACL = PUBLIC execute). Postgres already refuses
-- to call an event-trigger function directly, so this is hygiene, not a fix.
-- Event triggers fire without an EXECUTE check, so the trigger keeps working.
-- Approved by Dwayne, December 30, 2026 (LAUNCH-SIGNOFF held-back item 9).
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
