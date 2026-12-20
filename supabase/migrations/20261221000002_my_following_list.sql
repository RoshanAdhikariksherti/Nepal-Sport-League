-- =====================================================================
-- NSL: My Following List RPC & user_follows Realtime Publication
-- Separated cleanly from Ground Booking / Owner Portal.
-- =====================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.list_my_following()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user();
  v_players jsonb;
  v_teams jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(row_to_json(p_row) ORDER BY p_row.followed_at DESC), '[]'::jsonb)
    INTO v_players
    FROM (
      SELECT
        p.id,
        COALESCE(p.display_name, 'Player') AS display_name,
        p.avatar_path,
        p.area,
        ps.rating_avg,
        ps.matches_played,
        uf.created_at AS followed_at
      FROM public.user_follows uf
      JOIN public.profiles p ON p.id = uf.following_id AND p.status = 'active'
      LEFT JOIN public.player_stats ps ON ps.user_id = p.id
      WHERE uf.follower_id = v_uid
    ) p_row;

  SELECT COALESCE(jsonb_agg(row_to_json(t_row) ORDER BY t_row.followed_at DESC), '[]'::jsonb)
    INTO v_teams
    FROM (
      SELECT
        t.id,
        t.name,
        t.logo_path,
        t.sport_id,
        t.home_area,
        t.skill,
        ts.rating_avg,
        ts.played,
        tf.created_at AS followed_at
      FROM public.team_follows tf
      JOIN public.teams t ON t.id = tf.team_id AND t.deleted_at IS NULL
      LEFT JOIN public.team_stats ts ON ts.team_id = t.id
      WHERE tf.follower_id = v_uid
    ) t_row;

  RETURN jsonb_build_object(
    'players', v_players,
    'teams', v_teams
  );
END;
$$;
REVOKE ALL ON FUNCTION public.list_my_following() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_my_following() TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'user_follows'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.user_follows;
    END IF;
  END IF;
END $$;

COMMIT;
