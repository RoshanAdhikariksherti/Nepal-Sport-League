-- =====================================================================
-- NSL DRAFT (NOT APPLIED — deployment requires explicit user approval):
-- list_my_followers() — the followers list counterpart to
-- list_my_following(). Screen: myfollowingscreen.tsx "Followers" tab.
--
-- Design notes:
--  * Followers of the caller (user_follows.following_id = me).
--  * Only active profiles; blocked-in-either-direction followers are
--    hidden (block triggers already clean follow rows, this is defense
--    in depth).
--  * area only surfaced when the FOLLOWER's show_area is on.
--  * mutually_follows flag so the UI can offer a "Follow back" affordance.
-- =====================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.list_my_followers()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user();
  v_followers jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(row_to_json(f_row) ORDER BY f_row.followed_at DESC), '[]'::jsonb)
    INTO v_followers
    FROM (
      SELECT
        p.id,
        COALESCE(p.display_name, 'Player') AS display_name,
        p.avatar_path,
        CASE WHEN COALESCE(pa.show_area, true) THEN pa.area_label ELSE NULL END AS area,
        ps.rating_avg,
        ps.matches_played,
        uf.created_at AS followed_at,
        EXISTS (
          SELECT 1 FROM public.user_follows mf
           WHERE mf.follower_id = v_uid AND mf.following_id = p.id
        ) AS mutually_follows
      FROM public.user_follows uf
      JOIN public.profiles p ON p.id = uf.follower_id AND p.status = 'active'
      LEFT JOIN public.profile_areas pa ON pa.user_id = p.id
      LEFT JOIN public.player_stats ps ON ps.user_id = p.id
      WHERE uf.following_id = v_uid
        AND NOT private.is_blocked_between(v_uid, p.id)
    ) f_row;

  RETURN jsonb_build_object(
    'followers', v_followers
  );
END;
$$;
REVOKE ALL ON FUNCTION public.list_my_followers() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_my_followers() TO authenticated;

COMMIT;
