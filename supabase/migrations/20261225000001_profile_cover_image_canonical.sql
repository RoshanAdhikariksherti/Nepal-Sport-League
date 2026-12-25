-- =====================================================================
-- NSL Batch 1 (P0-01): Canonical Profile Cover Image + save_profile RPC
--
-- Replaces unapplied supabase/drafts/20261224000002_profile_cover_image.draft.sql
-- which collided with 20261224000002_tournament_fixtures_organizer.sql,
-- shared an un-scoped constraint name with teams, and left the 8-arg
-- save_profile overload active (PGRST203 risk).
--
-- Idempotent and forward-only:
--   1. Adds profiles.cover_path and profiles.cover_updated_at.
--   2. Adds table-scoped CHECK constraint profiles_cover_path_own_folder.
--   3. Enforces 90-day lock via private.lock_cover_change trigger.
--   4. Updates private.anonymize_user to clear cover_path/cover_updated_at.
--   5. Updates public.get_player_profile to expose cover_path.
--   6. Drops ALL prior public.save_profile overloads and creates ONE
--      canonical 10-arg signature with defaults on optional trailing args.
-- =====================================================================

BEGIN;

-- 1. Columns
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS cover_path text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS cover_updated_at timestamptz;

-- 2. Table-scoped owner-folder CHECK constraint (idempotent even if old draft ran)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.profiles'::regclass
       AND conname IN ('profiles_cover_path_own_folder', 'cover_path_own_folder')
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_cover_path_own_folder CHECK (
        cover_path IS NULL
        OR (
          cover_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$'
          AND split_part(cover_path, '/', 1) = id::text
        )
      );
  END IF;
END $$;

-- 3. 90-day cover change lock (matches lock_avatar_change; never blocks account deletion)
CREATE OR REPLACE FUNCTION private.lock_cover_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF new.cover_path IS DISTINCT FROM old.cover_path
     AND NOT (old.status <> 'deleted' AND new.status = 'deleted') THEN
    IF old.cover_updated_at IS NOT NULL AND old.cover_updated_at > now() - interval '90 days' THEN
      RAISE EXCEPTION 'picture_locked' USING ERRCODE = 'PT409';
    END IF;
    new.cover_updated_at := now();
  END IF;
  RETURN new;
END;
$$;

REVOKE ALL ON FUNCTION private.lock_cover_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS lock_cover_change ON public.profiles;
CREATE TRIGGER lock_cover_change
  BEFORE UPDATE OF cover_path ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION private.lock_cover_change();

-- 4. Account anonymization also clears profile cover metadata
CREATE OR REPLACE FUNCTION private.anonymize_user(p_user uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  r record;
  v_succ uuid;
BEGIN
  FOR r IN SELECT team_id, role FROM public.team_members WHERE user_id = p_user LOOP
    DELETE FROM public.team_members WHERE team_id = r.team_id AND user_id = p_user;
    IF r.role IN ('admin', 'captain') THEN
      SELECT user_id INTO v_succ FROM public.team_members
       WHERE team_id = r.team_id AND role NOT IN ('admin', 'captain')
       ORDER BY (role = 'vice_captain') DESC, joined_at ASC
       LIMIT 1;
      IF v_succ IS NULL THEN
        IF NOT EXISTS (SELECT 1 FROM public.team_members
                        WHERE team_id = r.team_id AND role IN ('admin', 'captain')) THEN
          UPDATE public.teams SET status = 'deleted', deleted_at = now() WHERE id = r.team_id;
        END IF;
      ELSE
        UPDATE public.team_members SET role = 'admin' WHERE team_id = r.team_id AND user_id = v_succ;
      END IF;
    END IF;
  END LOOP;
  UPDATE public.team_join_requests SET status = 'cancelled', decided_at = now() WHERE user_id = p_user AND status = 'pending';
  UPDATE public.spot_requests SET status = 'withdrawn' WHERE user_id = p_user AND status = 'pending';
  DELETE FROM public.match_players mp USING public.matches m
   WHERE mp.user_id = p_user AND mp.match_id = m.id AND m.status = 'scheduled' AND m.starts_at > now();
  DELETE FROM public.device_tokens WHERE user_id = p_user;
  DELETE FROM public.notifications WHERE user_id = p_user;
  DELETE FROM public.player_sports WHERE user_id = p_user;
  DELETE FROM public.profile_areas WHERE user_id = p_user;
  DELETE FROM private.user_home WHERE user_id = p_user;
  DELETE FROM public.user_settings WHERE user_id = p_user;
  DELETE FROM public.message_typing WHERE user_id = p_user;
  DELETE FROM public.conversation_members WHERE user_id = p_user;
  DELETE FROM public.blocks WHERE blocker_id = p_user OR blocked_id = p_user;
  UPDATE public.messages SET deleted_at = coalesce(deleted_at, now()) WHERE sender_id = p_user;
  UPDATE public.profiles
     SET display_name = 'Deleted player',
         avatar_path = null,
         cover_path = null,
         cover_updated_at = null,
         bio = null,
         is_public = false,
         discoverable = false,
         status = 'deleted',
         email_verified = false,
         phone_verified = false
   WHERE id = p_user;
END;
$$;

REVOKE ALL ON FUNCTION private.anonymize_user(uuid) FROM PUBLIC, anon, authenticated;

-- 5. Expose cover_path in get_player_profile (preserving 20261223000004 fields)
CREATE OR REPLACE FUNCTION public.get_player_profile(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_uid uuid := private.require_user(); p public.profiles%rowtype; v jsonb;
BEGIN
  IF NOT private.can_see_profile(p_user_id) THEN PERFORM private.fail('not_found', 404); END IF;
  SELECT * INTO p FROM public.profiles WHERE id = p_user_id;
  SELECT jsonb_build_object(
    'id', p.id, 'display_name', p.display_name, 'avatar_path', p.avatar_path, 'cover_path', p.cover_path,
    'bio', p.bio, 'is_me', p.id = v_uid,
    'is_verified', (p.email_verified OR p.phone_verified),
    'email_verified', CASE WHEN p.id = v_uid THEN p.email_verified ELSE NULL END,
    'phone_verified', CASE WHEN p.id = v_uid THEN p.phone_verified ELSE NULL END,
    'availability_status', coalesce(p.availability_status, 'available'),
    'availability_note', p.availability_note,
    'available_days', to_jsonb(coalesce(p.available_days, '{}'::text[])),
    'area', (SELECT a.area_label FROM public.profile_areas a WHERE a.user_id = p.id AND (a.show_area OR p.id = v_uid)),
    'sports', (SELECT coalesce(jsonb_agg(jsonb_build_object('sport_id', ps.sport_id, 'skill', ps.skill, 'position', ps.position)), '[]'::jsonb)
                 FROM public.player_sports ps WHERE ps.user_id = p.id),
    'stats', (SELECT to_jsonb(x) FROM (SELECT matches_played, wins, losses, draws, r_count, skill_avg, teamwork_avg,
                                              punctuality_avg, sportsmanship_avg, rating_avg, reliability_pct
                                         FROM public.player_stats WHERE user_id = p.id) x),
    'teams', (SELECT coalesce(jsonb_agg(jsonb_build_object('team_id', t.id, 'name', t.name, 'sport_id', t.sport_id, 'role', tm.role,
                                                           'rating_avg', ts.rating_avg)), '[]'::jsonb)
                FROM public.team_members tm JOIN public.teams t ON t.id = tm.team_id AND t.status = 'active'
                LEFT JOIN public.team_stats ts ON ts.team_id = t.id
               WHERE tm.user_id = p.id AND (t.is_public OR private.is_team_member(t.id))),
    'reviews', (SELECT coalesce(jsonb_agg(q), '[]'::jsonb) FROM (
                  SELECT case when private.can_see_profile(pr.rater_id) then rp.display_name else 'Player' end as rater,
                         round((pr.skill + pr.teamwork + pr.punctuality + pr.sportsmanship) / 4.0)::int as stars,
                         pr.comment, pr.created_at
                    FROM public.player_ratings pr JOIN public.profiles rp ON rp.id = pr.rater_id
                   WHERE pr.ratee_id = p.id AND NOT pr.hidden AND pr.comment IS NOT NULL
                   ORDER BY pr.created_at DESC LIMIT 10) q),
    'can_rate', p.id <> v_uid AND EXISTS (
                  SELECT 1 FROM public.match_players a JOIN public.match_players b ON b.match_id = a.match_id
                    JOIN public.matches m ON m.id = a.match_id
                   WHERE a.user_id = v_uid AND b.user_id = p.id AND m.status = 'completed' AND m.completed_at > now() - interval '7 days'
                     AND NOT EXISTS (SELECT 1 FROM public.player_ratings x WHERE x.match_id = m.id AND x.rater_id = v_uid AND x.ratee_id = p.id))
  ) INTO v;
  RETURN v;
END;
$$;

REVOKE ALL ON FUNCTION public.get_player_profile(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_player_profile(uuid) TO authenticated;

-- 6. Drop ALL prior save_profile overloads so PostgREST sees ONE canonical signature
DROP FUNCTION IF EXISTS public.save_profile(text, text, jsonb, text, numeric, numeric, boolean);
DROP FUNCTION IF EXISTS public.save_profile(text, text, jsonb, text, numeric, numeric, boolean, text);
DROP FUNCTION IF EXISTS public.save_profile(text, text, jsonb, text, numeric, numeric, boolean, text, text);
DROP FUNCTION IF EXISTS public.save_profile(text, text, jsonb, text, numeric, numeric, boolean, text, text, boolean);

CREATE OR REPLACE FUNCTION public.save_profile(
  p_display_name text,
  p_avatar_path text DEFAULT null,
  p_sports jsonb DEFAULT null,
  p_area text DEFAULT null,
  p_lat numeric DEFAULT null,
  p_lng numeric DEFAULT null,
  p_clear_avatar boolean DEFAULT false,
  p_bio text DEFAULT null,
  p_cover_path text DEFAULT null,
  p_clear_cover boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid  uuid := private.require_user();
  v_name text := private.v_text(p_display_name, 2, 40);
  v_area text := private.v_opt_text(p_area, 60);
  v_bio  text := private.v_opt_text(p_bio, 280);
  e jsonb;
  v_seen int[] := '{}';
  v_sport int;
  v_skill text;
  v_pos text;
BEGIN
  PERFORM private.rate_limit('save_profile', 60, interval '1 day');

  IF p_avatar_path IS NOT NULL AND NOT (
       p_avatar_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$'
       AND split_part(p_avatar_path, '/', 1) = v_uid::text
     ) THEN
    PERFORM private.fail('validation', 400);
  END IF;

  IF p_cover_path IS NOT NULL AND NOT (
       p_cover_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$'
       AND split_part(p_cover_path, '/', 1) = v_uid::text
     ) THEN
    PERFORM private.fail('validation', 400);
  END IF;

  IF (p_lat IS NULL) <> (p_lng IS NULL)
     OR p_lat NOT BETWEEN -90 AND 90
     OR p_lng NOT BETWEEN -180 AND 180 THEN
    PERFORM private.fail('validation', 400);
  END IF;

  IF p_sports IS NOT NULL THEN
    IF jsonb_typeof(p_sports) <> 'array' OR jsonb_array_length(p_sports) > 11 THEN
      PERFORM private.fail('validation', 400);
    END IF;
    FOR e IN SELECT value FROM jsonb_array_elements(p_sports) LOOP
      IF jsonb_typeof(e) <> 'object' OR coalesce(e ->> 'sport_id', '') !~ '^[0-9]{1,3}$' THEN
        PERFORM private.fail('validation', 400);
      END IF;
      v_sport := (e ->> 'sport_id')::int;
      v_skill := e ->> 'skill';
      v_pos := private.v_opt_text(e ->> 'position', 30);
      IF v_sport = ANY (v_seen)
         OR NOT EXISTS (SELECT 1 FROM public.sports WHERE id = v_sport)
         OR v_skill IS NULL
         OR v_skill NOT IN ('beginner', 'intermediate', 'pro') THEN
        PERFORM private.fail('validation', 400);
      END IF;
      v_seen := v_seen || v_sport;
    END LOOP;
  END IF;

  UPDATE public.profiles
     SET display_name = v_name,
         avatar_path = CASE WHEN coalesce(p_clear_avatar, false) THEN null ELSE coalesce(p_avatar_path, avatar_path) END,
         cover_path = CASE WHEN coalesce(p_clear_cover, false) THEN null ELSE coalesce(p_cover_path, cover_path) END,
         bio = CASE WHEN p_bio IS NULL THEN bio ELSE v_bio END,
         setup_completed = true
   WHERE id = v_uid;

  IF p_sports IS NOT NULL THEN
    DELETE FROM public.player_sports WHERE user_id = v_uid;
    INSERT INTO public.player_sports (user_id, sport_id, skill, position)
    SELECT v_uid, (x ->> 'sport_id')::smallint, x ->> 'skill', private.v_opt_text(x ->> 'position', 30)
      FROM jsonb_array_elements(p_sports) x;
  END IF;

  IF v_area IS NOT NULL THEN
    INSERT INTO public.profile_areas (user_id, area_label) VALUES (v_uid, v_area)
    ON CONFLICT (user_id) DO UPDATE SET area_label = EXCLUDED.area_label;
  END IF;

  IF p_lat IS NOT NULL THEN
    INSERT INTO private.user_home (user_id, lat, lng) VALUES (v_uid, round(p_lat, 2), round(p_lng, 2))
    ON CONFLICT (user_id) DO UPDATE SET lat = EXCLUDED.lat, lng = EXCLUDED.lng;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.save_profile(text, text, jsonb, text, numeric, numeric, boolean, text, text, boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_profile(text, text, jsonb, text, numeric, numeric, boolean, text, text, boolean)
  TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
