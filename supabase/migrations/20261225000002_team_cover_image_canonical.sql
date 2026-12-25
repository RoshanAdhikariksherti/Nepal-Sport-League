-- =====================================================================
-- NSL Batch 1 (P0-02): Canonical Team Cover Image + update_team RPC
--
-- Replaces unapplied supabase/drafts/20261224000001_team_cover_image.draft.sql
-- which collided with 20261224000001_create_list_my_followers.sql,
-- shared an un-scoped constraint name with profiles, omitted p_clear_cover,
-- and left the 11-arg update_team overload active (PGRST203 risk).
--
-- Idempotent and forward-only:
--   1. Adds teams.cover_path.
--   2. Adds table-scoped CHECK constraint teams_cover_path_own_folder.
--   3. Drops ALL prior public.update_team overloads (9/11/12/13-arg) and
--      creates ONE canonical 13-arg signature with p_cover_path and
--      p_clear_cover defaults.
--   4. Updates public.get_team_profile to expose cover_path while keeping
--      all club/squad/post/stats fields from 20261212000001 intact.
-- =====================================================================

BEGIN;

-- 1. Column
ALTER TABLE public.teams ADD COLUMN IF NOT EXISTS cover_path text;

-- 2. Table-scoped owner-folder CHECK constraint (idempotent even if old draft ran)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.teams'::regclass
       AND conname IN ('teams_cover_path_own_folder', 'cover_path_own_folder')
  ) THEN
    ALTER TABLE public.teams
      ADD CONSTRAINT teams_cover_path_own_folder CHECK (
        cover_path IS NULL
        OR (
          cover_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$'
          AND split_part(cover_path, '/', 1) = id::text
        )
      );
  END IF;
END $$;

-- 3. Drop ALL prior update_team overloads so PostgREST sees ONE canonical signature
DROP FUNCTION IF EXISTS public.update_team(uuid, text, text, text, smallint, boolean, text, numeric, numeric);
DROP FUNCTION IF EXISTS public.update_team(uuid, text, text, text, smallint, boolean, text, numeric, numeric, text, text);
DROP FUNCTION IF EXISTS public.update_team(uuid, text, text, text, smallint, boolean, text, numeric, numeric, text, text, text);
DROP FUNCTION IF EXISTS public.update_team(uuid, text, text, text, smallint, boolean, text, numeric, numeric, text, text, text, boolean);

CREATE OR REPLACE FUNCTION public.update_team(
  p_team_id uuid,
  p_name text,
  p_home_area text,
  p_about text,
  p_team_size smallint,
  p_is_public boolean,
  p_logo_path text DEFAULT null,
  p_home_lat numeric DEFAULT null,
  p_home_lng numeric DEFAULT null,
  p_skill text DEFAULT null,
  p_home_ground text DEFAULT null,
  p_cover_path text DEFAULT null,
  p_clear_cover boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid    uuid := private.require_user(true);
  v_name   text := private.v_text(p_name, 3, 40);
  v_area   text := private.v_text(p_home_area, 2, 60);
  v_about  text := private.v_opt_text(p_about, 280);
  v_ground text := private.v_opt_text(p_home_ground, 80);
  t        public.teams%rowtype;
  v_sport  public.sports%rowtype;
BEGIN
  PERFORM private.rate_limit('update_team', 30, interval '1 day');

  SELECT * INTO t FROM public.teams WHERE id = p_team_id AND status = 'active' FOR UPDATE;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;

  IF NOT private.is_team_captain(p_team_id, v_uid) AND NOT private.is_platform_admin() THEN
    PERFORM private.fail('forbidden', 403);
  END IF;

  SELECT * INTO v_sport FROM public.sports WHERE id = t.sport_id;

  IF p_skill IS NOT NULL AND p_skill NOT IN ('beginner', 'intermediate', 'pro') THEN
    PERFORM private.fail('validation', 400);
  END IF;

  IF p_team_size IS NULL
     OR p_team_size < v_sport.min_team_size
     OR p_team_size > v_sport.max_team_size
     OR p_team_size < private.team_member_count(p_team_id) THEN
    PERFORM private.fail('validation', 400);
  END IF;

  IF p_logo_path IS NOT NULL AND NOT (
       p_logo_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$'
       AND split_part(p_logo_path, '/', 1) = p_team_id::text
     ) THEN
    PERFORM private.fail('validation', 400);
  END IF;

  IF p_cover_path IS NOT NULL AND NOT (
       p_cover_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$'
       AND split_part(p_cover_path, '/', 1) = p_team_id::text
     ) THEN
    PERFORM private.fail('validation', 400);
  END IF;

  IF (p_home_lat IS NOT NULL AND p_home_lat NOT BETWEEN -90 AND 90)
     OR (p_home_lng IS NOT NULL AND p_home_lng NOT BETWEEN -180 AND 180)
     OR ((p_home_lat IS NULL) <> (p_home_lng IS NULL)) THEN
    PERFORM private.fail('validation', 400);
  END IF;

  IF p_logo_path IS NOT NULL AND p_logo_path IS DISTINCT FROM t.logo_path THEN
    IF t.logo_updated_at IS NOT NULL AND t.logo_updated_at > now() - interval '90 days' THEN
      PERFORM private.fail('picture_locked', 409);
    END IF;
  END IF;

  BEGIN
    UPDATE public.teams
       SET name = v_name,
           home_area = v_area,
           about = v_about,
           team_size = p_team_size,
           is_public = coalesce(p_is_public, is_public),
           logo_path = coalesce(p_logo_path, logo_path),
           logo_updated_at = CASE
             WHEN p_logo_path IS NOT NULL AND p_logo_path IS DISTINCT FROM logo_path THEN now()
             ELSE logo_updated_at
           END,
           cover_path = CASE
             WHEN coalesce(p_clear_cover, false) THEN null
             ELSE coalesce(p_cover_path, cover_path)
           END,
           home_lat = coalesce(round(p_home_lat, 2), home_lat),
           home_lng = coalesce(round(p_home_lng, 2), home_lng),
           skill = coalesce(p_skill, skill),
           home_ground = CASE WHEN p_home_ground IS NULL THEN home_ground ELSE v_ground END
     WHERE id = p_team_id;
  EXCEPTION WHEN unique_violation THEN
    PERFORM private.fail('name_taken', 409);
  END;

  PERFORM private.audit('team_update', 'team', p_team_id::text);
END;
$$;

REVOKE ALL ON FUNCTION public.update_team(uuid, text, text, text, smallint, boolean, text, numeric, numeric, text, text, text, boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_team(uuid, text, text, text, smallint, boolean, text, numeric, numeric, text, text, text, boolean)
  TO authenticated;

-- 4. Expose cover_path in get_team_profile (preserving all 20261212000001 club/squad fields)
CREATE OR REPLACE FUNCTION public.get_team_profile(p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_uid uuid := private.require_user(); t public.teams%rowtype; v jsonb;
BEGIN
  IF NOT private.can_view_team(p_team_id) THEN PERFORM private.fail('not_found', 404); END IF;
  SELECT * INTO t FROM public.teams WHERE id = p_team_id;
  SELECT jsonb_build_object(
    'id', t.id, 'name', t.name, 'slug', t.slug, 'sport_id', t.sport_id, 'skill', t.skill, 'home_area', t.home_area,
    'home_ground', t.home_ground, 'logo_path', t.logo_path, 'logo_updated_at', t.logo_updated_at,
    'cover_path', t.cover_path, 'about', t.about,
    'team_size', t.team_size, 'is_public', t.is_public,
    'entity_type', t.entity_type, 'is_official', t.is_official, 'founded_year', t.founded_year, 'website', t.website,
    'members', private.team_member_count(t.id), 'is_full', private.team_member_count(t.id) >= t.team_size,
    'admin_name', (SELECT CASE WHEN private.can_see_profile(tm.user_id) THEN p.display_name ELSE 'Admin' END
                     FROM public.team_members tm JOIN public.profiles p ON p.id = tm.user_id
                    WHERE tm.team_id = t.id AND tm.role IN ('admin', 'captain')
                    ORDER BY CASE tm.role WHEN 'admin' THEN 0 ELSE 1 END, tm.joined_at LIMIT 1),
    'stats', (SELECT to_jsonb(x) FROM (SELECT played, won, lost, draw, rating_avg, r_count, sportsmanship_avg, punctuality_avg,
                                              skill_avg, reliability_pct FROM public.team_stats WHERE team_id = t.id) x),
    'looking_for', (SELECT coalesce(jsonb_agg(DISTINCT pos), '[]'::jsonb) FROM public.spot_posts sp, unnest(sp.positions) pos
                     WHERE sp.team_id = t.id AND sp.status = 'open' AND sp.starts_at > now()),
    'posts', (SELECT coalesce(jsonb_agg(q), '[]'::jsonb) FROM (
                SELECT tp.id, tp.kind, tp.body, tp.image_path, tp.like_count, tp.created_at,
                       CASE WHEN private.can_see_profile(tp.author_id) THEN pa.display_name ELSE 'Admin' END AS author_name,
                       EXISTS (SELECT 1 FROM public.team_post_likes l WHERE l.post_id = tp.id AND l.user_id = v_uid) AS liked
                  FROM public.team_posts tp LEFT JOIN public.profiles pa ON pa.id = tp.author_id
                 WHERE tp.team_id = t.id AND tp.deleted_at IS NULL ORDER BY tp.created_at DESC LIMIT 10) q),
    'my_role', private.team_role(t.id, v_uid),
    'is_platform_admin', private.is_platform_admin(),
    'my_join_request', (SELECT r.status FROM public.team_join_requests r WHERE r.team_id = t.id AND r.user_id = v_uid AND r.status = 'pending')
  ) INTO v;
  RETURN v;
END;
$$;

REVOKE ALL ON FUNCTION public.get_team_profile(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_team_profile(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
