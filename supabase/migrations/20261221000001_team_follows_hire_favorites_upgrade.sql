-- =====================================================================
-- NSL: Complete Missing Features Migration
--   1. Follow Favorite Team (team_follows + RPCs + realtime)
--   2. Hire Player Requests (player_hire_requests + RPCs + realtime)
--   3. Fan Favorite Rankings / Votes (favorite_votes + RPCs)
--   4. Upgrade Profile Status & Points Redemption RPCs
--      (reuses user_premium_access + user_reward_balances + featured_profile_eligibility)
-- Forward-only. Follows repo SECURITY DEFINER / search_path='' / RLS conventions.
-- =====================================================================

BEGIN;

-- =====================================================================
-- 1. TEAM FOLLOWS
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.team_follows (
  follower_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, team_id)
);

CREATE INDEX IF NOT EXISTS team_follows_team_idx ON public.team_follows (team_id);
CREATE INDEX IF NOT EXISTS team_follows_follower_idx ON public.team_follows (follower_id);

ALTER TABLE public.team_follows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.team_follows FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.team_follows TO authenticated;

DROP POLICY IF EXISTS team_follows_read ON public.team_follows;
CREATE POLICY team_follows_read ON public.team_follows
  FOR SELECT TO authenticated
  USING (
    follower_id = auth.uid()
    OR private.can_view_team(team_id)
  );

CREATE OR REPLACE FUNCTION public.follow_team(p_team_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_team_name text;
  v_follower_name text;
BEGIN
  IF p_team_id IS NULL THEN PERFORM private.fail('validation', 400); END IF;
  PERFORM private.rate_limit('follow_team', 60, interval '1 day');

  SELECT name INTO v_team_name
    FROM public.teams
   WHERE id = p_team_id AND deleted_at IS NULL;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;

  INSERT INTO public.team_follows (follower_id, team_id)
  VALUES (v_uid, p_team_id)
  ON CONFLICT DO NOTHING;

  -- Only notify team admins when a new follow relationship is created
  IF FOUND THEN
    SELECT display_name INTO v_follower_name FROM public.profiles WHERE id = v_uid;
    PERFORM private.notify_team_admins(
      p_team_id,
      'team_new_follower',
      'New team follower',
      COALESCE(v_follower_name, 'A player') || ' started following ' || COALESCE(v_team_name, 'your team') || '.',
      jsonb_build_object('team_id', p_team_id, 'follower_id', v_uid)
    );
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.follow_team(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.follow_team(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.unfollow_team(p_team_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_uid uuid := private.require_user();
BEGIN
  IF p_team_id IS NULL THEN PERFORM private.fail('validation', 400); END IF;
  DELETE FROM public.team_follows WHERE follower_id = v_uid AND team_id = p_team_id;
END;
$$;
REVOKE ALL ON FUNCTION public.unfollow_team(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.unfollow_team(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_team_follow_stats(p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_followers int;
  v_is_following boolean := false;
BEGIN
  IF p_team_id IS NULL THEN PERFORM private.fail('validation', 400); END IF;
  SELECT count(*)::int INTO v_followers FROM public.team_follows WHERE team_id = p_team_id;
  IF v_uid IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.team_follows WHERE follower_id = v_uid AND team_id = p_team_id
    ) INTO v_is_following;
  END IF;
  RETURN jsonb_build_object(
    'followers_count', v_followers,
    'is_following', v_is_following
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_team_follow_stats(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_team_follow_stats(uuid) TO authenticated, anon;

CREATE OR REPLACE FUNCTION public.get_my_following_ids()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user();
  v_user_ids uuid[];
  v_team_ids uuid[];
BEGIN
  SELECT COALESCE(array_agg(following_id), '{}'::uuid[])
    INTO v_user_ids
    FROM public.user_follows
   WHERE follower_id = v_uid;

  SELECT COALESCE(array_agg(team_id), '{}'::uuid[])
    INTO v_team_ids
    FROM public.team_follows
   WHERE follower_id = v_uid;

  RETURN jsonb_build_object(
    'user_ids', to_jsonb(v_user_ids),
    'team_ids', to_jsonb(v_team_ids)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_my_following_ids() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_following_ids() TO authenticated;


-- =====================================================================
-- 2. PLAYER HIRE REQUESTS
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.player_hire_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  sport_id integer REFERENCES public.sports(id) ON DELETE SET NULL,
  match_date date,
  offered_fee_npr numeric(10,2) CHECK (offered_fee_npr IS NULL OR offered_fee_npr >= 0),
  message text CHECK (private.is_clean_opt(message, 1, 500)),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (requester_id <> player_id)
);

CREATE INDEX IF NOT EXISTS player_hire_requests_player_idx ON public.player_hire_requests (player_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS player_hire_requests_requester_idx ON public.player_hire_requests (requester_id, status, created_at DESC);

ALTER TABLE public.player_hire_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.player_hire_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.player_hire_requests TO authenticated;

DROP POLICY IF EXISTS player_hire_requests_read ON public.player_hire_requests;
CREATE POLICY player_hire_requests_read ON public.player_hire_requests
  FOR SELECT TO authenticated
  USING (
    requester_id = auth.uid()
    OR player_id = auth.uid()
    OR (team_id IS NOT NULL AND private.is_team_admin(team_id))
  );

DROP TRIGGER IF EXISTS player_hire_requests_touch ON public.player_hire_requests;
CREATE TRIGGER player_hire_requests_touch
  BEFORE UPDATE ON public.player_hire_requests
  FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();

CREATE OR REPLACE FUNCTION public.create_hire_request(
  p_player_id uuid,
  p_team_id uuid DEFAULT NULL,
  p_sport_id integer DEFAULT NULL,
  p_match_date date DEFAULT NULL,
  p_offered_fee_npr numeric DEFAULT NULL,
  p_message text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_id uuid;
  v_req_name text;
  v_team_name text;
BEGIN
  IF p_player_id IS NULL OR p_player_id = v_uid THEN PERFORM private.fail('validation', 400); END IF;
  IF p_offered_fee_npr IS NOT NULL AND p_offered_fee_npr < 0 THEN PERFORM private.fail('validation', 400); END IF;
  PERFORM private.rate_limit('create_hire_request', 20, interval '1 day');

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_player_id AND status = 'active') THEN
    PERFORM private.fail('not_found', 404);
  END IF;
  IF private.is_blocked_between(v_uid, p_player_id) THEN
    PERFORM private.fail('forbidden', 403);
  END IF;

  IF p_team_id IS NOT NULL THEN
    IF NOT private.is_team_admin(p_team_id) THEN PERFORM private.fail('forbidden', 403); END IF;
    SELECT name INTO v_team_name FROM public.teams WHERE id = p_team_id AND deleted_at IS NULL;
    IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;
  END IF;

  INSERT INTO public.player_hire_requests (
    requester_id, player_id, team_id, sport_id, match_date, offered_fee_npr, message, status
  )
  VALUES (
    v_uid,
    p_player_id,
    p_team_id,
    p_sport_id,
    p_match_date,
    p_offered_fee_npr,
    NULLIF(btrim(p_message), ''),
    'pending'
  )
  RETURNING id INTO v_id;

  SELECT display_name INTO v_req_name FROM public.profiles WHERE id = v_uid;
  PERFORM private.notify(
    p_player_id,
    'hire_request_received',
    'New player hire request',
    COALESCE(v_req_name, 'A captain') ||
      CASE WHEN v_team_name IS NOT NULL THEN ' (' || v_team_name || ')' ELSE '' END ||
      ' sent you a request to play.',
    jsonb_build_object('hire_request_id', v_id, 'team_id', p_team_id, 'requester_id', v_uid)
  );

  PERFORM private.audit('hire_request_create', 'player_hire_request', v_id::text, jsonb_build_object('player_id', p_player_id, 'team_id', p_team_id));
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_hire_request(uuid, uuid, integer, date, numeric, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_hire_request(uuid, uuid, integer, date, numeric, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.respond_hire_request(p_request_id uuid, p_accept boolean)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_row public.player_hire_requests%rowtype;
  v_next text;
  v_player_name text;
BEGIN
  IF p_request_id IS NULL OR p_accept IS NULL THEN PERFORM private.fail('validation', 400); END IF;
  SELECT * INTO v_row FROM public.player_hire_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;
  IF v_row.player_id <> v_uid THEN PERFORM private.fail('forbidden', 403); END IF;
  IF v_row.status <> 'pending' THEN PERFORM private.fail('conflict', 409); END IF;

  v_next := CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END;
  UPDATE public.player_hire_requests SET status = v_next WHERE id = p_request_id;

  SELECT display_name INTO v_player_name FROM public.profiles WHERE id = v_uid;
  PERFORM private.notify(
    v_row.requester_id,
    'hire_request_' || v_next,
    'Hire request ' || v_next,
    COALESCE(v_player_name, 'The player') || ' ' || v_next || ' your hire request.',
    jsonb_build_object('hire_request_id', p_request_id, 'player_id', v_uid, 'status', v_next)
  );

  RETURN v_next;
END;
$$;
REVOKE ALL ON FUNCTION public.respond_hire_request(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.respond_hire_request(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_hire_request(p_request_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user();
  v_row public.player_hire_requests%rowtype;
BEGIN
  IF p_request_id IS NULL THEN PERFORM private.fail('validation', 400); END IF;
  SELECT * INTO v_row FROM public.player_hire_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;
  IF v_row.requester_id <> v_uid THEN PERFORM private.fail('forbidden', 403); END IF;
  IF v_row.status <> 'pending' THEN PERFORM private.fail('conflict', 409); END IF;

  UPDATE public.player_hire_requests SET status = 'cancelled' WHERE id = p_request_id;
END;
$$;
REVOKE ALL ON FUNCTION public.cancel_hire_request(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_hire_request(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_hire_requests(p_direction text DEFAULT 'all')
RETURNS TABLE (
  id uuid,
  direction text,
  status text,
  match_date date,
  offered_fee_npr numeric,
  message text,
  created_at timestamptz,
  requester_id uuid,
  requester_name text,
  player_id uuid,
  player_name text,
  team_id uuid,
  team_name text,
  sport_id integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_uid uuid := private.require_user();
BEGIN
  RETURN QUERY
  SELECT
    r.id,
    CASE WHEN r.player_id = v_uid THEN 'incoming' ELSE 'outgoing' END AS direction,
    r.status,
    r.match_date,
    r.offered_fee_npr,
    r.message,
    r.created_at,
    r.requester_id,
    COALESCE(req.display_name, 'Player') AS requester_name,
    r.player_id,
    COALESCE(pl.display_name, 'Player') AS player_name,
    r.team_id,
    t.name AS team_name,
    r.sport_id
  FROM public.player_hire_requests r
  LEFT JOIN public.profiles req ON req.id = r.requester_id
  LEFT JOIN public.profiles pl ON pl.id = r.player_id
  LEFT JOIN public.teams t ON t.id = r.team_id
  WHERE (
    (p_direction = 'incoming' AND r.player_id = v_uid)
    OR (p_direction = 'outgoing' AND r.requester_id = v_uid)
    OR (p_direction NOT IN ('incoming', 'outgoing') AND (r.player_id = v_uid OR r.requester_id = v_uid))
  )
  ORDER BY r.created_at DESC
  LIMIT 100;
END;
$$;
REVOKE ALL ON FUNCTION public.list_hire_requests(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_hire_requests(text) TO authenticated;


-- =====================================================================
-- 3. FAVORITE VOTES / FAN RANKINGS (player & team)
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.favorite_votes (
  voter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('player', 'team')),
  target_id uuid NOT NULL,
  score smallint NOT NULL CHECK (score BETWEEN 1 AND 5),
  note text CHECK (private.is_clean_opt(note, 1, 200)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (voter_id, target_type, target_id)
);

CREATE INDEX IF NOT EXISTS favorite_votes_target_idx ON public.favorite_votes (target_type, target_id);

ALTER TABLE public.favorite_votes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.favorite_votes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.favorite_votes TO authenticated;

DROP POLICY IF EXISTS favorite_votes_read ON public.favorite_votes;
CREATE POLICY favorite_votes_read ON public.favorite_votes
  FOR SELECT TO authenticated
  USING (
    voter_id = auth.uid()
    OR (target_type = 'team' AND private.can_view_team(target_id))
    OR (target_type = 'player' AND private.can_see_profile(target_id))
  );

DROP TRIGGER IF EXISTS favorite_votes_touch ON public.favorite_votes;
CREATE TRIGGER favorite_votes_touch
  BEFORE UPDATE ON public.favorite_votes
  FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();

CREATE OR REPLACE FUNCTION public.vote_favorite(
  p_target_type text,
  p_target_id uuid,
  p_score integer,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
BEGIN
  IF p_target_type IS NULL OR p_target_type NOT IN ('player', 'team') OR p_target_id IS NULL OR p_score IS NULL OR p_score < 1 OR p_score > 5 THEN
    PERFORM private.fail('validation', 400);
  END IF;
  PERFORM private.rate_limit('vote_favorite', 80, interval '1 day');

  IF p_target_type = 'player' THEN
    IF p_target_id = v_uid THEN PERFORM private.fail('validation', 400); END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_id AND status = 'active') THEN
      PERFORM private.fail('not_found', 404);
    END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.teams WHERE id = p_target_id AND deleted_at IS NULL) THEN
      PERFORM private.fail('not_found', 404);
    END IF;
  END IF;

  INSERT INTO public.favorite_votes (voter_id, target_type, target_id, score, note)
  VALUES (v_uid, p_target_type, p_target_id, p_score::smallint, NULLIF(btrim(p_note), ''))
  ON CONFLICT (voter_id, target_type, target_id)
  DO UPDATE SET score = EXCLUDED.score, note = EXCLUDED.note, updated_at = now();

  RETURN public.get_favorite_vote_summary(p_target_type, p_target_id);
END;
$$;
REVOKE ALL ON FUNCTION public.vote_favorite(text, uuid, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vote_favorite(text, uuid, integer, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.remove_favorite_vote(p_target_type text, p_target_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_uid uuid := private.require_user();
BEGIN
  IF p_target_type IS NULL OR p_target_type NOT IN ('player', 'team') OR p_target_id IS NULL THEN
    PERFORM private.fail('validation', 400);
  END IF;
  DELETE FROM public.favorite_votes
   WHERE voter_id = v_uid AND target_type = p_target_type AND target_id = p_target_id;
  RETURN public.get_favorite_vote_summary(p_target_type, p_target_id);
END;
$$;
REVOKE ALL ON FUNCTION public.remove_favorite_vote(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.remove_favorite_vote(text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_favorite_vote_summary(p_target_type text, p_target_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_avg numeric;
  v_count int;
  v_my_score int;
BEGIN
  IF p_target_type IS NULL OR p_target_type NOT IN ('player', 'team') OR p_target_id IS NULL THEN
    PERFORM private.fail('validation', 400);
  END IF;

  IF p_target_type = 'player' THEN
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_id AND status = 'active') THEN
      PERFORM private.fail('not_found', 404);
    END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.teams WHERE id = p_target_id AND deleted_at IS NULL) THEN
      PERFORM private.fail('not_found', 404);
    END IF;
  END IF;

  SELECT round(avg(score)::numeric, 2), count(*)::int
    INTO v_avg, v_count
    FROM public.favorite_votes
   WHERE target_type = p_target_type AND target_id = p_target_id;

  IF v_uid IS NOT NULL THEN
    SELECT score::int INTO v_my_score
      FROM public.favorite_votes
     WHERE voter_id = v_uid AND target_type = p_target_type AND target_id = p_target_id;
  END IF;

  RETURN jsonb_build_object(
    'avg_score', v_avg,
    'vote_count', COALESCE(v_count, 0),
    'my_score', v_my_score
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_favorite_vote_summary(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_favorite_vote_summary(text, uuid) TO authenticated, anon;

CREATE OR REPLACE FUNCTION public.list_favorite_rankings(
  p_target_type text,
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  rank bigint,
  target_id uuid,
  display_name text,
  image_path text,
  avg_score numeric,
  vote_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_limit int := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
  v_offset int := GREATEST(COALESCE(p_offset, 0), 0);
BEGIN
  IF p_target_type IS NULL OR p_target_type NOT IN ('player', 'team') THEN
    PERFORM private.fail('validation', 400);
  END IF;

  IF p_target_type = 'player' THEN
    RETURN QUERY
    SELECT
      row_number() OVER (ORDER BY avg(v.score) DESC, count(v.score) DESC, p.display_name ASC) AS rank,
      p.id AS target_id,
      COALESCE(p.display_name, 'Player') AS display_name,
      p.avatar_path AS image_path,
      round(avg(v.score)::numeric, 2) AS avg_score,
      count(v.score) AS vote_count
    FROM public.favorite_votes v
    JOIN public.profiles p ON p.id = v.target_id AND p.status = 'active'
    WHERE v.target_type = 'player'
    GROUP BY p.id, p.display_name, p.avatar_path
    ORDER BY avg(v.score) DESC, count(v.score) DESC, p.display_name ASC
    LIMIT v_limit OFFSET v_offset;
  ELSIF p_target_type = 'team' THEN
    RETURN QUERY
    SELECT
      row_number() OVER (ORDER BY avg(v.score) DESC, count(v.score) DESC, t.name ASC) AS rank,
      t.id AS target_id,
      t.name AS display_name,
      t.logo_path AS image_path,
      round(avg(v.score)::numeric, 2) AS avg_score,
      count(v.score) AS vote_count
    FROM public.favorite_votes v
    JOIN public.teams t ON t.id = v.target_id AND t.deleted_at IS NULL
    WHERE v.target_type = 'team'
    GROUP BY t.id, t.name, t.logo_path
    ORDER BY avg(v.score) DESC, count(v.score) DESC, t.name ASC
    LIMIT v_limit OFFSET v_offset;
  ELSE
    PERFORM private.fail('validation', 400);
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.list_favorite_rankings(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_favorite_rankings(text, integer, integer) TO authenticated, anon;


-- =====================================================================
-- 4. PROFILE UPGRADE STATUS & POINTS REDEMPTION
--    Ensure user_premium_access has a single row per user_id
-- =====================================================================
DELETE FROM public.user_premium_access a
 USING public.user_premium_access b
 WHERE a.user_id = b.user_id
   AND (
     a.premium_expires_at < b.premium_expires_at
     OR (a.premium_expires_at = b.premium_expires_at AND a.id < b.id)
   );

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_premium_access_user_id
  ON public.user_premium_access (user_id);

CREATE OR REPLACE FUNCTION public.get_my_profile_upgrade_status()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user();
  v_premium_expires timestamptz;
  v_is_premium boolean := false;
  v_points numeric := 0;
  v_featured_eligible boolean := false;
  v_featured_enabled boolean := false;
  v_email_verified boolean := false;
  v_phone_verified boolean := false;
BEGIN
  SELECT max(premium_expires_at) INTO v_premium_expires
    FROM public.user_premium_access
   WHERE user_id = v_uid;

  v_is_premium := v_premium_expires IS NOT NULL AND v_premium_expires > now();

  SELECT COALESCE(balance_points, 0) INTO v_points
    FROM public.user_reward_balances
   WHERE user_id = v_uid;

  SELECT COALESCE(eligible, false), COALESCE(enabled, false)
    INTO v_featured_eligible, v_featured_enabled
    FROM public.featured_profile_eligibility
   WHERE user_id = v_uid;

  SELECT COALESCE(email_verified, false), COALESCE(phone_verified, false)
    INTO v_email_verified, v_phone_verified
    FROM public.profiles
   WHERE id = v_uid;

  RETURN jsonb_build_object(
    'is_premium', v_is_premium,
    'premium_expires_at', v_premium_expires,
    'balance_points', COALESCE(v_points, 0),
    'featured_eligible', COALESCE(v_featured_eligible, false),
    'featured_enabled', COALESCE(v_featured_enabled, false),
    'email_verified', COALESCE(v_email_verified, false),
    'phone_verified', COALESCE(v_phone_verified, false)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_my_profile_upgrade_status() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_profile_upgrade_status() TO authenticated;

CREATE OR REPLACE FUNCTION public.redeem_points_for_premium(p_plan_days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_cost numeric;
  v_balance numeric;
  v_new_expires timestamptz;
BEGIN
  IF p_plan_days IS NULL THEN
    PERFORM private.fail('validation', 400);
  ELSIF p_plan_days = 30 THEN
    v_cost := 100;
  ELSIF p_plan_days = 90 THEN
    v_cost := 250;
  ELSIF p_plan_days = 365 THEN
    v_cost := 800;
  ELSE
    PERFORM private.fail('validation', 400);
  END IF;

  PERFORM private.rate_limit('redeem_points_for_premium', 10, interval '1 day');

  SELECT balance_points INTO v_balance
    FROM public.user_reward_balances
   WHERE user_id = v_uid
   FOR UPDATE;

  IF v_balance IS NULL OR v_balance < v_cost THEN
    PERFORM private.fail('insufficient_points', 400);
  END IF;

  -- Deduct ONLY points; keep NPR balance accounting strictly separate.
  UPDATE public.user_reward_balances
     SET balance_points = balance_points - v_cost,
         updated_at = now()
   WHERE user_id = v_uid;

  INSERT INTO public.user_premium_access (user_id, premium_expires_at)
  VALUES (v_uid, now() + make_interval(days => p_plan_days))
  ON CONFLICT (user_id)
  DO UPDATE SET
    premium_expires_at = GREATEST(public.user_premium_access.premium_expires_at, now()) + make_interval(days => p_plan_days),
    updated_at = now()
  RETURNING premium_expires_at INTO v_new_expires;

  PERFORM private.notify(
    v_uid,
    'profile_upgraded',
    'Profile upgraded to NSL Pro',
    'Your profile upgrade is active for ' || p_plan_days || ' days.',
    jsonb_build_object('premium_expires_at', v_new_expires, 'plan_days', p_plan_days, 'points_spent', v_cost)
  );

  PERFORM private.audit('profile_upgrade_redeem', 'user_premium_access', v_uid::text, jsonb_build_object('plan_days', p_plan_days, 'points_spent', v_cost));

  RETURN public.get_my_profile_upgrade_status();
END;
$$;
REVOKE ALL ON FUNCTION public.redeem_points_for_premium(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_points_for_premium(integer) TO authenticated;


-- =====================================================================
-- 5. REALTIME PUBLICATION (idempotent)
-- =====================================================================
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'team_follows'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.team_follows;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'player_hire_requests'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.player_hire_requests;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'favorite_votes'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.favorite_votes;
    END IF;
  END IF;
END $$;

COMMIT;
