-- =====================================================================
-- NSL - platform-admin probe for the client
-- ---------------------------------------------------------------------
-- The admin console (admindashboardscreen) is reachable from the profile
-- menu for every signed-in user because the client has no way to ask
-- "am I a platform admin?": private.is_platform_admin() lives in the
-- private schema, which is revoked from authenticated.
--
-- This adds a single boolean probe. It exposes no data - only the caller's
-- own membership bit - and is granted to authenticated only (never anon).
-- =====================================================================

create or replace function public.am_i_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_platform_admin();
$$;

revoke all on function public.am_i_platform_admin() from public, anon;
grant execute on function public.am_i_platform_admin() to authenticated;

notify pgrst, 'reload schema';
