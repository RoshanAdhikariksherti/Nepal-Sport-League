-- Forward-only migration: fix public.get_match_lineup() referencing non-existent
-- profiles.avatar_url and profiles.position columns (SQLSTATE 42703).
-- public.profiles stores avatar_path, and match_players stores position.

CREATE OR REPLACE FUNCTION public.get_match_lineup(p_match_id UUID)
RETURNS TABLE (
  team_id UUID,
  team_name TEXT,
  user_id UUID,
  display_name TEXT,
  avatar_url TEXT,
  "position" TEXT,
  source TEXT,
  is_captain BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.matches WHERE id = p_match_id) THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT
      mp.team_id,
      t.name AS team_name,
      mp.user_id,
      p.display_name,
      p.avatar_path AS avatar_url,
      mp.position,
      mp.source,
      EXISTS (
        SELECT 1 FROM public.team_members tm
         WHERE tm.team_id = mp.team_id
           AND tm.user_id = mp.user_id
           AND tm.role IN ('captain', 'admin')
      ) AS is_captain
    FROM public.match_players mp
    JOIN public.teams t ON t.id = mp.team_id
    JOIN public.profiles p ON p.id = mp.user_id
   WHERE mp.match_id = p_match_id
   ORDER BY mp.team_id, mp.added_at ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_match_lineup(UUID) FROM public;
GRANT EXECUTE ON FUNCTION public.get_match_lineup(UUID) TO authenticated, anon;

NOTIFY pgrst, 'reload schema';
