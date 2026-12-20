-- =====================================================================
-- NSL - Grant SELECT on public.team_recruitments for RLS read policy
-- (Renamed from the duplicate version 20261218000002 -> 20261218000008
--  to resolve a migration-version collision that blocked `db push`.)
-- =====================================================================

GRANT SELECT ON public.team_recruitments TO authenticated, anon;
