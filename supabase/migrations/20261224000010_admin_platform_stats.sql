-- =====================================================================
-- NSL — Admin Dashboard true platform totals (feature 232, gap G-11)
-- ---------------------------------------------------------------------
-- admindashboardscreen previously derived its metrics from raw
-- `select(count, head)` calls on profiles/teams/matches/leagues/grounds,
-- which are subject to RLS and therefore reflected only the rows the caller
-- may read, not platform totals. This adds a single require_admin()-guarded
-- SECURITY DEFINER RPC returning the real counts regardless of RLS, plus the
-- moderation queue sizes (open reports, pending ownership claims) and the
-- suspended-account count so the dashboard is a genuine admin view.
--
-- Forward-only, idempotent, search_path pinned, mirrors admin_list_reports.
-- The client already falls back to the previous RLS counts until this is
-- deployed, so applying it is non-breaking.
-- =====================================================================

CREATE OR REPLACE FUNCTION public.admin_get_platform_stats()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v jsonb;
BEGIN
  PERFORM private.require_admin();

  SELECT jsonb_build_object(
    'users',          (SELECT count(*) FROM public.profiles WHERE status <> 'deleted'),
    'suspended',      (SELECT count(*) FROM public.profiles WHERE status = 'suspended'),
    'teams',          (SELECT count(*) FROM public.teams WHERE status = 'active'),
    'matches',        (SELECT count(*) FROM public.matches),
    'tournaments',    (SELECT count(*) FROM public.leagues),
    'grounds',        (SELECT count(*) FROM public.grounds),
    'reports_open',   (SELECT count(*) FROM public.reports WHERE status = 'open'),
    'claims_pending', (SELECT count(*) FROM public.ground_ownership_claims WHERE status = 'pending')
  )
  INTO v;

  RETURN v;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_platform_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_platform_stats() TO authenticated;

NOTIFY pgrst, 'reload schema';
