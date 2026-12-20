-- ============================================================
-- 20261218000015: Add sport filter to player_leaderboard
-- Enables filtering players by their registered sport
-- ============================================================

-- Drop the prior 2-arg overload so the new 3-arg signature does not create an
-- ambiguous overload (PostgREST cannot disambiguate a defaulted extra arg).
DROP FUNCTION IF EXISTS public.player_leaderboard(int, int);

CREATE OR REPLACE FUNCTION public.player_leaderboard(
  p_limit int DEFAULT 20,
  p_offset int DEFAULT 0,
  p_sport smallint DEFAULT NULL
)
RETURNS TABLE (
  rank bigint,
  user_id uuid,
  display_name text,
  avatar_path text,
  matches_played int,
  rating_avg numeric,
  r_count int
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.require_user();
  RETURN QUERY
    SELECT row_number() OVER (ORDER BY s.rating_avg DESC, s.r_count DESC, p.display_name),
           p.id, p.display_name, p.avatar_path, s.matches_played, s.rating_avg, s.r_count
      FROM public.profiles p
      JOIN public.player_stats s ON s.user_id = p.id
     WHERE p.status = 'active'
       AND p.is_public
       AND p.discoverable
       AND s.r_count >= 5
       AND NOT private.is_blocked_between(auth.uid(), p.id)
       AND (p_sport IS NULL OR EXISTS (
             SELECT 1 FROM public.player_sports ps
              WHERE ps.user_id = p.id AND ps.sport_id = p_sport
           ))
     ORDER BY 1
      LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50)
      OFFSET LEAST(GREATEST(COALESCE(p_offset, 0), 0), 1000);
END;
$$;

-- The historical bulk-grant loop (20261020000010) only ran once, so the
-- re-created function needs its privileges restored explicitly.
-- Mirrors team_leaderboard: authenticated + service_role (not anon).
GRANT EXECUTE ON FUNCTION public.player_leaderboard(int, int, smallint) TO authenticated, service_role;
