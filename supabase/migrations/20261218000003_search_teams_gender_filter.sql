-- ============================================================================
-- NSL: SEARCH_TEAMS — SERVER-SIDE GENDER/DIVISION FILTER
-- Migration: 20261218000003_search_teams_gender_filter.sql
--
-- teamdirectoryscreen's "Division" filter was client-side only (applied to the
-- already-loaded page), so counts/results were incomplete until more pages
-- loaded. Gender is stored as a `[Category: Men|Women|Co-ed]` tag inside
-- teams.about (see src/lib/team-category.ts parseTeamGender). This adds a
-- p_gender parameter to search_teams that filters on the same tag server-side.
--
-- Forward-only: drops the single existing overload and recreates it with one
-- extra defaulted param, so all existing callers keep working unchanged.
-- ============================================================================

DROP FUNCTION IF EXISTS public.search_teams(
  text, smallint, text, numeric, numeric, numeric, text, integer, integer, text
);

CREATE OR REPLACE FUNCTION public.search_teams(
  p_q text DEFAULT null, p_sport smallint DEFAULT null, p_skill text DEFAULT null,
  p_lat numeric DEFAULT null, p_lng numeric DEFAULT null, p_radius_km numeric DEFAULT null,
  p_sort text DEFAULT 'top', p_limit int DEFAULT 20, p_offset int DEFAULT 0,
  p_entity_type text DEFAULT null, p_gender text DEFAULT null
)
RETURNS TABLE (
  id uuid, name text, slug text, sport_id smallint, skill text, home_area text, logo_path text, team_size smallint,
  members int, rating_avg numeric, r_count int, reliability_pct numeric, distance_km numeric, is_full boolean,
  my_membership text, entity_type text, is_official boolean, founded_year smallint, total_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH q AS (
    SELECT t.id, t.name, t.slug, t.sport_id, t.skill, t.home_area, t.logo_path, t.team_size,
           (SELECT count(*)::int FROM public.team_members tm WHERE tm.team_id = t.id) AS members,
           s.rating_avg, s.r_count, s.reliability_pct,
           CASE WHEN p_lat IS NULL OR p_lng IS NULL OR t.home_lat IS NULL THEN NULL ELSE private.km(p_lat, p_lng, t.home_lat, t.home_lng) END AS dist,
           CASE WHEN private.is_team_member(t.id) THEN 'member'
                WHEN EXISTS (SELECT 1 FROM public.team_join_requests r WHERE r.team_id = t.id AND r.user_id = auth.uid() AND r.status = 'pending') THEN 'pending' END AS mem,
           t.entity_type, t.is_official, t.founded_year
      FROM public.teams t LEFT JOIN public.team_stats s ON s.team_id = t.id
     WHERE t.status = 'active' AND t.is_public
       AND (p_sport IS NULL OR t.sport_id = p_sport)
       AND (p_skill IS NULL OR t.skill = p_skill)
       AND (p_entity_type IS NULL OR t.entity_type = p_entity_type)
       AND (p_q IS NULL OR t.name ILIKE '%' || private.like_escape(left(p_q, 40)) || '%' ESCAPE '\')
       AND (
         p_gender IS NULL
         OR t.about ~* ('\[Category:\s*' || (CASE p_gender WHEN 'coed' THEN 'co-ed' ELSE p_gender END) || '\]')
       )
  )
  SELECT q.id, q.name, q.slug, q.sport_id, q.skill, q.home_area, q.logo_path, q.team_size, q.members, q.rating_avg, q.r_count,
         q.reliability_pct, q.dist, q.members >= q.team_size, q.mem, q.entity_type, q.is_official, q.founded_year, count(*) OVER ()
    FROM q
   WHERE p_radius_km IS NULL OR q.dist IS NULL OR q.dist <= least(greatest(p_radius_km, 1), 100)
   ORDER BY CASE WHEN p_sort = 'distance' THEN q.dist END ASC NULLS LAST,
            CASE WHEN p_sort = 'name' THEN q.name END ASC,
            q.is_official DESC,
            q.rating_avg DESC NULLS LAST, q.r_count DESC, q.name
   LIMIT least(greatest(coalesce(p_limit, 20), 1), 50) OFFSET least(greatest(coalesce(p_offset, 0), 0), 1000)
$$;

GRANT EXECUTE ON FUNCTION public.search_teams(
  text, smallint, text, numeric, numeric, numeric, text, int, int, text, text
) TO authenticated, anon;
