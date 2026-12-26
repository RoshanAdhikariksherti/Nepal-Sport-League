-- ============================================================================
-- NSL Phase 1 Forward-Only Security, Integrity & Performance Hardening
-- Migration: 20261226000004_phase1_security_db_hardening.sql
--
-- Covers:
--   P0-07  get_referral_dashboard() VOLATILE (was STABLE calling INSERT helper)
--   P0-08  Revoke direct anon SELECT on team_recruitments, team_posts,
--          team_post_comments (restores zero-anon-table-grants & stops 42501)
--   P1-01  Revoke authenticated EXECUTE on delete_my_account() &
--          export_my_account_data(); add service_role-only *_for_user(uuid)
--          wrappers so step-up re-auth in Edge Functions cannot be bypassed
--   P1-02  Enforce private.is_conv_member in mark_message_read & get_unread_count
--   P1-03  Enforce visibility/privacy checks in get_match_lineup
--   P1-04  GRANT SELECT TO authenticated on user_follows & league_team_invites
--   P1-05  Revoke GRANT ALL on message_typing (removes TRUNCATE/TRIGGER/etc.)
--   P1-08  Allowlist p_gender in search_teams (prevents regex injection/ReDoS)
--   P1-09  evaluate_my_badges() counts role IN ('admin', 'captain') & extracts
--          private.evaluate_badges_for_user(uuid)
--   P1-11  Idempotent delete_account_for_user(uuid) for partial failure retries
--   P1-12  Add profiles.welcome_email_sent_at for one-time welcome email guard
--   P1-15  Add invitation_codes.delivery_claimed_at for stale lock recovery
--   P2-05  Lock public.leagues FOR UPDATE in leave_league()
--   P2-06  Restrict trg_guard_paid_payment_tx_launch to INSERT OR UPDATE
--   P2-08  Add missing indexes on hot FK/filter predicates
-- ============================================================================

BEGIN;

-- 1. Columns for idempotent welcome email & invitation claim lease expiration
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS welcome_email_sent_at timestamptz;

ALTER TABLE public.invitation_codes
  ADD COLUMN IF NOT EXISTS delivery_claimed_at timestamptz;

-- 2. P0-08 / P1-04: Restore zero anon table grants & add missing authenticated SELECT
REVOKE SELECT ON TABLE public.team_recruitments FROM anon;
REVOKE SELECT ON TABLE public.team_posts FROM anon;
REVOKE SELECT ON TABLE public.team_post_comments FROM anon;

GRANT SELECT ON TABLE public.team_recruitments TO authenticated;
GRANT SELECT ON TABLE public.team_posts TO authenticated;
GRANT SELECT ON TABLE public.team_post_comments TO authenticated;
GRANT SELECT ON TABLE public.user_follows TO authenticated;
GRANT SELECT ON TABLE public.league_team_invites TO authenticated;

-- 3. P1-05: Remove excessive GRANT ALL (incl. TRUNCATE) on message_typing
REVOKE ALL ON TABLE public.message_typing FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.message_typing TO authenticated;

-- 4. P1-01 / P1-11: Step-up gated account deletion & export (service_role only)
REVOKE ALL ON FUNCTION public.delete_my_account() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.export_my_account_data() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.delete_account_for_user(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_status text;
BEGIN
  IF p_user_id IS NULL THEN
    PERFORM private.fail('validation', 400);
  END IF;

  SELECT status INTO v_status
    FROM public.profiles
   WHERE id = p_user_id
   FOR UPDATE;

  -- Idempotent: if already anonymized or absent, return success so auth.users cleanup can retry
  IF NOT FOUND OR v_status = 'deleted' THEN
    RETURN jsonb_build_object('ok', true, 'already_deleted', true);
  END IF;

  PERFORM private.audit('account_delete', 'profile', p_user_id::text);
  PERFORM private.anonymize_user(p_user_id);

  RETURN jsonb_build_object('ok', true, 'already_deleted', false);
END;
$$;

REVOKE ALL ON FUNCTION public.delete_account_for_user(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_account_for_user(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.export_account_data_for_user(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile jsonb;
  v_sports jsonb;
  v_teams jsonb;
  v_matches jsonb;
  v_bookings jsonb;
  v_ratings_received jsonb;
  v_ratings_given jsonb;
  v_reports jsonb;
  v_calendar jsonb;
  v_messages_sent jsonb;
  v_blocked_users jsonb;
BEGIN
  IF p_user_id IS NULL THEN
    PERFORM private.fail('validation', 400);
  END IF;

  SELECT to_jsonb(p) INTO v_profile
    FROM public.profiles p
   WHERE p.id = p_user_id;

  IF v_profile IS NULL THEN
    PERFORM private.fail('not_found', 404);
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(s)), '[]'::jsonb) INTO v_sports
    FROM (
      SELECT ps.sport_id, sp.name AS sport_name, ps.skill, ps.position
        FROM public.player_sports ps
        JOIN public.sports sp ON sp.id = ps.sport_id
       WHERE ps.user_id = p_user_id
    ) s;

  SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_teams
    FROM (
      SELECT tm.team_id, tm.role, tm.position, tm.joined_at, teams.name AS team_name
        FROM public.team_members tm
        JOIN public.teams ON teams.id = tm.team_id
       WHERE tm.user_id = p_user_id
    ) t;

  SELECT COALESCE(jsonb_agg(to_jsonb(m)), '[]'::jsonb) INTO v_matches
    FROM (
      SELECT mp.match_id, mp.team_id, mp.source, mp.position,
             matches.ground_name, matches.starts_at, matches.status
        FROM public.match_players mp
        JOIN public.matches ON matches.id = mp.match_id
       WHERE mp.user_id = p_user_id
       ORDER BY matches.starts_at DESC
       LIMIT 100
    ) m;

  SELECT COALESCE(jsonb_agg(to_jsonb(b)), '[]'::jsonb) INTO v_bookings
    FROM (
      SELECT gb.id, gb.venue_id, g.name AS venue_name, gb.date, gb.time_slot, gb.status, gb.created_at
        FROM public.ground_bookings gb
        JOIN public.grounds g ON g.id = gb.venue_id
       WHERE gb.user_id = p_user_id
       ORDER BY gb.date DESC
    ) b;

  SELECT COALESCE(jsonb_agg(to_jsonb(r)), '[]'::jsonb) INTO v_ratings_received
    FROM (
      SELECT pr.skill AS skill_rating,
             pr.teamwork AS teamwork_rating,
             pr.punctuality AS punctuality_rating,
             pr.sportsmanship AS sportsmanship_rating,
             pr.comment,
             pr.created_at
        FROM public.player_ratings pr
       WHERE pr.ratee_id = p_user_id AND pr.hidden = false
    ) r;

  SELECT COALESCE(jsonb_agg(to_jsonb(rg)), '[]'::jsonb) INTO v_ratings_given
    FROM (
      SELECT pr.ratee_id,
             pr.skill AS skill_rating,
             pr.teamwork AS teamwork_rating,
             pr.punctuality AS punctuality_rating,
             pr.sportsmanship AS sportsmanship_rating,
             pr.comment,
             pr.created_at
        FROM public.player_ratings pr
       WHERE pr.rater_id = p_user_id
    ) rg;

  SELECT COALESCE(jsonb_agg(to_jsonb(rp)), '[]'::jsonb) INTO v_reports
    FROM (
      SELECT target_type, reason, details, status, created_at
        FROM public.reports
       WHERE reporter_id = p_user_id
    ) rp;

  SELECT COALESCE(jsonb_agg(to_jsonb(c)), '[]'::jsonb) INTO v_calendar
    FROM (
      SELECT title, date, type, details, created_at
        FROM public.calendar_events
       WHERE user_id = p_user_id
       ORDER BY date DESC
       LIMIT 100
    ) c;

  SELECT COALESCE(jsonb_agg(to_jsonb(msg)), '[]'::jsonb) INTO v_messages_sent
    FROM (
      SELECT ms.id, ms.conversation_id, ms.body, ms.created_at, ms.edited_at
        FROM public.messages ms
       WHERE ms.sender_id = p_user_id AND ms.deleted_at IS NULL
       ORDER BY ms.created_at DESC
       LIMIT 500
    ) msg;

  SELECT COALESCE(jsonb_agg(to_jsonb(blk)), '[]'::jsonb) INTO v_blocked_users
    FROM (
      SELECT b.blocked_id, p.display_name, b.created_at
        FROM public.blocks b
        LEFT JOIN public.profiles p ON p.id = b.blocked_id
       WHERE b.blocker_id = p_user_id
       ORDER BY b.created_at DESC
    ) blk;

  RETURN jsonb_build_object(
    'exported_at', now(),
    'user_id', p_user_id,
    'profile', v_profile,
    'sports', v_sports,
    'teams', v_teams,
    'matches', v_matches,
    'bookings', v_bookings,
    'ratings_received', v_ratings_received,
    'ratings_given', v_ratings_given,
    'reports_submitted', v_reports,
    'calendar_events', v_calendar,
    'messages_sent', v_messages_sent,
    'blocked_users', v_blocked_users
  );
END;
$$;

REVOKE ALL ON FUNCTION public.export_account_data_for_user(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.export_account_data_for_user(uuid) TO service_role;

-- 5. P1-02: Enforce conversation membership in mark_message_read & get_unread_count
CREATE OR REPLACE FUNCTION public.mark_message_read(p_message_id bigint, p_user_id uuid default null)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := coalesce(p_user_id, auth.uid());
  v_conv_id uuid;
BEGIN
  IF v_uid IS NULL THEN PERFORM private.fail('unauthorized', 401); END IF;
  IF auth.uid() IS NOT NULL AND auth.uid() <> v_uid AND NOT private.is_platform_admin() THEN
    PERFORM private.fail('forbidden', 403);
  END IF;

  SELECT conversation_id INTO v_conv_id FROM public.messages WHERE id = p_message_id;
  IF v_conv_id IS NULL THEN
    RETURN;
  END IF;

  IF NOT private.is_conv_member(v_conv_id, v_uid) AND NOT private.is_platform_admin() THEN
    PERFORM private.fail('forbidden', 403);
  END IF;

  UPDATE public.conversation_members
     SET last_read_at = now()
   WHERE conversation_id = v_conv_id AND user_id = v_uid;

  UPDATE public.messages
     SET read_by = array_append(coalesce(read_by, array[]::uuid[]), v_uid)
   WHERE id = p_message_id
     AND NOT (coalesce(read_by, array[]::uuid[]) @> array[v_uid]);
END;
$$;
REVOKE ALL ON FUNCTION public.mark_message_read(bigint, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_message_read(bigint, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_unread_count(p_conversation_id uuid, p_user_id uuid default null)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := coalesce(p_user_id, auth.uid());
  v_last_read timestamptz;
  v_count int;
BEGIN
  IF v_uid IS NULL THEN PERFORM private.fail('unauthorized', 401); END IF;
  IF auth.uid() IS NOT NULL AND auth.uid() <> v_uid AND NOT private.is_platform_admin() THEN
    PERFORM private.fail('forbidden', 403);
  END IF;

  IF NOT private.is_conv_member(p_conversation_id, v_uid) AND NOT private.is_platform_admin() THEN
    PERFORM private.fail('forbidden', 403);
  END IF;

  SELECT last_read_at INTO v_last_read
    FROM public.conversation_members
   WHERE conversation_id = p_conversation_id AND user_id = v_uid;

  SELECT count(*)::int INTO v_count
    FROM public.messages m
   WHERE m.conversation_id = p_conversation_id
     AND m.sender_id <> v_uid
     AND m.deleted_at IS NULL
     AND (v_last_read IS NULL OR m.created_at > v_last_read);

  RETURN coalesce(v_count, 0);
END;
$$;
REVOKE ALL ON FUNCTION public.get_unread_count(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_unread_count(uuid, uuid) TO authenticated;

-- 6. P1-03: Enforce visibility & block filtering in get_match_lineup
CREATE OR REPLACE FUNCTION public.get_match_lineup(p_match_id uuid)
RETURNS TABLE (
  team_id uuid,
  team_name text,
  user_id uuid,
  display_name text,
  avatar_url text,
  "position" text,
  source text,
  is_captain boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_team_a uuid;
  v_team_b uuid;
  v_public_a boolean;
  v_public_b boolean;
BEGIN
  SELECT m.team_a, m.team_b, ta.is_public, tb.is_public
    INTO v_team_a, v_team_b, v_public_a, v_public_b
    FROM public.matches m
    JOIN public.teams ta ON ta.id = m.team_a
    JOIN public.teams tb ON tb.id = m.team_b
   WHERE m.id = p_match_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- Require participant membership or public teams
  IF NOT (
    (v_public_a AND v_public_b)
    OR (v_uid IS NOT NULL AND (private.in_match(p_match_id) OR private.can_view_team(v_team_a) OR private.can_view_team(v_team_b)))
  ) THEN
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
     AND p.status = 'active'
     AND (v_uid IS NULL OR NOT private.is_blocked_between(v_uid, p.id))
   ORDER BY mp.team_id, mp.added_at ASC;
END;
$$;
REVOKE ALL ON FUNCTION public.get_match_lineup(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_match_lineup(uuid) TO authenticated, anon;

-- 7. P1-08: Allowlist p_gender in search_teams (eliminates regex injection / ReDoS)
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
  WITH norm AS (
    SELECT CASE lower(btrim(coalesce(p_gender, '')))
             WHEN '' THEN NULL
             WHEN 'men' THEN 'men'
             WHEN 'women' THEN 'women'
             WHEN 'coed' THEN 'co-ed'
             WHEN 'co-ed' THEN 'co-ed'
             ELSE '__invalid__'
           END AS gender_tag
  ),
  q AS (
    SELECT t.id, t.name, t.slug, t.sport_id, t.skill, t.home_area, t.logo_path, t.team_size,
           (SELECT count(*)::int FROM public.team_members tm WHERE tm.team_id = t.id) AS members,
           s.rating_avg, s.r_count, s.reliability_pct,
           CASE WHEN p_lat IS NULL OR p_lng IS NULL OR t.home_lat IS NULL THEN NULL ELSE private.km(p_lat, p_lng, t.home_lat, t.home_lng) END AS dist,
           CASE WHEN private.is_team_member(t.id) THEN 'member'
                WHEN EXISTS (SELECT 1 FROM public.team_join_requests r WHERE r.team_id = t.id AND r.user_id = auth.uid() AND r.status = 'pending') THEN 'pending' END AS mem,
           t.entity_type, t.is_official, t.founded_year
      FROM public.teams t
      CROSS JOIN norm
      LEFT JOIN public.team_stats s ON s.team_id = t.id
     WHERE t.status = 'active' AND t.is_public
       AND (p_sport IS NULL OR t.sport_id = p_sport)
       AND (p_skill IS NULL OR t.skill = p_skill)
       AND (p_entity_type IS NULL OR t.entity_type = p_entity_type)
       AND (p_q IS NULL OR t.name ILIKE '%' || private.like_escape(left(p_q, 40)) || '%' ESCAPE '\')
       AND (
         norm.gender_tag IS NULL
         OR (norm.gender_tag <> '__invalid__' AND t.about ILIKE '%[Category:%' || norm.gender_tag || ']%')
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
REVOKE ALL ON FUNCTION public.search_teams(
  text, smallint, text, numeric, numeric, numeric, text, int, int, text, text
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_teams(
  text, smallint, text, numeric, numeric, numeric, text, int, int, text, text
) TO authenticated, anon;

-- 8. P1-09: Extract private.evaluate_badges_for_user & fix role IN ('admin', 'captain')
CREATE OR REPLACE FUNCTION private.evaluate_badges_for_user(p_uid uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_credited integer := 0;
  v_team_invitees integer := 0;
  v_has_verified_team boolean := false;

  v_matches integer := 0;
  v_wins integer := 0;
  v_rating numeric := 0;
  v_rcount integer := 0;
  v_rel numeric := 0;
  v_is_leader boolean := false;
  v_teams integer := 0;

  v_new text[] := '{}';
  v_unlocked text[] := '{}';
  v_now_featured boolean := false;
BEGIN
  IF p_uid IS NULL THEN
    RETURN jsonb_build_object('new_badges', '[]'::jsonb, 'unlocked_badges', '[]'::jsonb);
  END IF;

  SELECT count(*)::integer INTO v_credited
  FROM public.referral_attributions
  WHERE inviter_id = p_uid AND status = 'credited';

  SELECT COALESCE(MAX(cnt), 0)::integer INTO v_team_invitees
  FROM (
    SELECT count(*) AS cnt
    FROM public.referral_attributions ra
    JOIN public.team_members tm ON tm.user_id = ra.invitee_id
    WHERE ra.inviter_id = p_uid AND ra.status = 'credited'
    GROUP BY tm.team_id
  ) t;

  SELECT EXISTS (
    SELECT 1
    FROM public.team_members me
    JOIN public.team_members others ON others.team_id = me.team_id
    WHERE me.user_id = p_uid
      AND me.role IN ('admin', 'captain')
    GROUP BY me.team_id
    HAVING count(DISTINCT others.user_id) >= 5
       AND EXISTS (
         SELECT 1 FROM public.matches m
         WHERE m.team_a = me.team_id OR m.team_b = me.team_id
       )
  ) INTO v_has_verified_team;

  SELECT
    COALESCE(ps.matches_played, 0),
    COALESCE(ps.wins, 0),
    COALESCE(ps.rating_avg, 0),
    COALESCE(ps.r_count, 0),
    COALESCE(ps.reliability_pct, 0)
  INTO v_matches, v_wins, v_rating, v_rcount, v_rel
  FROM public.profiles p
  LEFT JOIN public.player_stats ps ON ps.user_id = p.id
  WHERE p.id = p_uid;

  SELECT count(*)::integer INTO v_teams
  FROM public.team_members WHERE user_id = p_uid;

  SELECT EXISTS (
    SELECT 1 FROM public.team_members
    WHERE user_id = p_uid AND role IN ('captain', 'admin', 'vice_captain')
  ) INTO v_is_leader;

  IF v_credited >= 3 AND private.award_badge(p_uid, 'referrals_3') THEN
    v_new := pg_catalog.array_append(v_new, 'referrals_3'::text);
  END IF;
  IF v_credited >= 5 AND private.award_badge(p_uid, 'referrals_5') THEN
    v_new := pg_catalog.array_append(v_new, 'referrals_5'::text);
  END IF;
  IF v_team_invitees >= 3 AND private.award_badge(p_uid, 'team_referral') THEN
    v_new := pg_catalog.array_append(v_new, 'team_referral'::text);
  END IF;
  IF v_has_verified_team AND private.award_badge(p_uid, 'verified_team') THEN
    v_new := pg_catalog.array_append(v_new, 'verified_team'::text);
  END IF;
  IF v_matches >= 1 AND private.award_badge(p_uid, 'debut') THEN
    v_new := pg_catalog.array_append(v_new, 'debut'::text);
  END IF;
  IF v_wins >= 1 AND private.award_badge(p_uid, 'winner') THEN
    v_new := pg_catalog.array_append(v_new, 'winner'::text);
  END IF;
  IF v_wins >= 5 AND private.award_badge(p_uid, 'streak') THEN
    v_new := pg_catalog.array_append(v_new, 'streak'::text);
  END IF;
  IF v_rating >= 4 AND v_rcount > 0 AND private.award_badge(p_uid, 'favorite') THEN
    v_new := pg_catalog.array_append(v_new, 'favorite'::text);
  END IF;
  IF v_rel >= 90 AND private.award_badge(p_uid, 'reliable') THEN
    v_new := pg_catalog.array_append(v_new, 'reliable'::text);
  END IF;
  IF v_is_leader AND private.award_badge(p_uid, 'captain') THEN
    v_new := pg_catalog.array_append(v_new, 'captain'::text);
  END IF;
  IF v_teams >= 1 AND private.award_badge(p_uid, 'squad') THEN
    v_new := pg_catalog.array_append(v_new, 'squad'::text);
  END IF;
  IF v_rating >= 4.5 AND v_rcount >= 5 AND private.award_badge(p_uid, 'mvp') THEN
    v_new := pg_catalog.array_append(v_new, 'mvp'::text);
  END IF;

  v_now_featured := v_credited >= 5;

  INSERT INTO public.featured_profile_eligibility (user_id, eligible, enabled, updated_at)
  VALUES (p_uid, v_now_featured, v_now_featured, now())
  ON CONFLICT (user_id) DO UPDATE SET
    eligible = EXCLUDED.eligible,
    updated_at = now();

  SELECT COALESCE(array_agg(ub.badge_key), '{}') INTO v_unlocked
  FROM public.user_badges ub WHERE ub.user_id = p_uid;

  RETURN jsonb_build_object(
    'new_badges', to_jsonb(v_new),
    'unlocked_badges', to_jsonb(v_unlocked),
    'credited_referrals', v_credited,
    'featured_profile_eligible', v_now_featured
  );
END;
$$;
REVOKE ALL ON FUNCTION private.evaluate_badges_for_user(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.evaluate_my_badges()
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN private.evaluate_badges_for_user(private.require_user());
END;
$$;
REVOKE ALL ON FUNCTION public.evaluate_my_badges() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.evaluate_my_badges() TO authenticated;

-- 9. P0-07: Fix get_referral_dashboard() volatility (STABLE -> VOLATILE)
CREATE OR REPLACE FUNCTION public.get_referral_dashboard()
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user();
  v_profile public.profiles%ROWTYPE;
  v_user auth.users%ROWTYPE;
  v_balance public.user_reward_balances%ROWTYPE;

  v_total integer;
  v_successful integer;
  v_pending_referrals integer;
  v_pending_invitations integer;

  v_team_referral_progress integer := 0;
  v_verified_team_progress integer := 0;

  v_invitations jsonb;
  v_rewards jsonb;
  v_my_referral jsonb;
  v_badges jsonb;

  v_active_code text;
  v_sender_name text;
  v_default_message text;
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  SELECT * INTO v_user FROM auth.users WHERE id = v_uid;
  SELECT * INTO v_balance FROM public.user_reward_balances WHERE user_id = v_uid;

  v_sender_name := COALESCE(
    v_profile.display_name,
    v_user.raw_user_meta_data ->> 'display_name',
    'Player'
  );

  v_active_code := private.ensure_user_referral_code(v_uid);

  SELECT count(*)::integer INTO v_total
  FROM public.referral_attributions WHERE inviter_id = v_uid;

  SELECT count(*)::integer INTO v_successful
  FROM public.referral_attributions WHERE inviter_id = v_uid AND status = 'credited';

  SELECT count(*)::integer INTO v_pending_referrals
  FROM public.referral_attributions WHERE inviter_id = v_uid AND status = 'pending';

  SELECT count(*)::integer INTO v_pending_invitations
  FROM public.invitation_codes
  WHERE created_by = v_uid AND used = false AND expires_at > now();

  SELECT COALESCE(MAX(cnt), 0)::integer INTO v_team_referral_progress
  FROM (
    SELECT count(*) AS cnt
    FROM public.referral_attributions ra
    JOIN public.team_members tm ON tm.user_id = ra.invitee_id
    WHERE ra.inviter_id = v_uid AND ra.status = 'credited'
    GROUP BY tm.team_id
  ) t;

  SELECT CASE WHEN EXISTS (
    SELECT 1
    FROM public.team_members me
    JOIN public.team_members others ON others.team_id = me.team_id
    WHERE me.user_id = v_uid AND me.role IN ('admin', 'captain')
    GROUP BY me.team_id
    HAVING count(DISTINCT others.user_id) >= 5
       AND EXISTS (
         SELECT 1 FROM public.matches m
         WHERE m.team_a = me.team_id OR m.team_b = me.team_id
       )
  ) THEN 1 ELSE 0 END::integer INTO v_verified_team_progress;

  SELECT jsonb_build_object(
    'status', ra.status,
    'void_reason', ra.void_reason,
    'referral_code', ra.referral_code,
    'inviter_name', COALESCE(p.display_name, 'A Friend')
  )
  INTO v_my_referral
  FROM public.referral_attributions ra
  LEFT JOIN public.profiles p ON p.id = ra.inviter_id
  WHERE ra.invitee_id = v_uid;

  v_default_message :=
    'Namaste! ' || v_sender_name ||
    ' has invited you to Nepal Sport League. ' ||
    'Use referral code ' || v_active_code ||
    ' during signup. Join tournaments, find matches, and play sports across Nepal!';

  SELECT COALESCE(jsonb_agg(inv_row), '[]'::jsonb)
  INTO v_invitations
  FROM (
    SELECT
      ic.id,
      COALESCE(ic.referral_code, ic.code) AS referral_code,
      ic.recipient_name,
      CASE
        WHEN length(ic.recipient_phone) > 6
        THEN left(ic.recipient_phone, 4) || '****' || right(ic.recipient_phone, 3)
        ELSE ic.recipient_phone
      END AS recipient_phone_masked,
      CASE
        WHEN rr.id IS NOT NULL THEN 'rewarded'
        WHEN ic.used THEN 'redeemed'
        WHEN ic.expires_at <= now() THEN 'expired'
        ELSE 'pending'
      END AS status,
      rr.amount_points AS reward_amount,
      ic.created_at,
      ic.expires_at
    FROM public.invitation_codes ic
    LEFT JOIN public.referral_rewards rr
      ON rr.invitation_id = ic.id AND rr.beneficiary_role = 'inviter'
    WHERE ic.created_by = v_uid
    ORDER BY ic.created_at DESC
    LIMIT 20
  ) inv_row;

  SELECT COALESCE(jsonb_agg(rew_row), '[]'::jsonb)
  INTO v_rewards
  FROM (
    SELECT
      rr.id,
      rr.beneficiary_role,
      rr.amount_points,
      rr.amount_points AS amount_npr,
      rr.referral_code,
      rr.status,
      rr.created_at,
      COALESCE(other.display_name, 'New Player') AS referred_user_name
    FROM public.referral_rewards rr
    LEFT JOIN public.profiles other
      ON other.id = CASE
        WHEN rr.beneficiary_role = 'inviter' THEN rr.referred_user_id
        ELSE rr.inviter_id
      END
    WHERE rr.beneficiary_id = v_uid
    ORDER BY rr.created_at DESC
    LIMIT 20
  ) rew_row;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'key', d.key,
    'title', d.title,
    'unlocked', (ub.user_id IS NOT NULL)
  ) ORDER BY d.sort_order), '[]'::jsonb)
  INTO v_badges
  FROM public.referral_badge_definitions d
  LEFT JOIN public.user_badges ub
    ON ub.badge_key = d.key AND ub.user_id = v_uid;

  RETURN jsonb_build_object(
    'total_friends_invited', v_total,
    'successful_referrals', v_successful,
    'pending_referrals', v_pending_referrals,
    'pending_invitations', v_pending_invitations,
    'total_rewards_earned_points', COALESCE(v_balance.total_earned_points, 0.00),
    'current_balance_points', COALESCE(v_balance.balance_points, 0.00),
    'total_rewards_earned_npr', COALESCE(v_balance.total_earned_points, COALESCE(v_balance.total_earned_npr, 0.00)),
    'current_balance_npr', COALESCE(v_balance.balance_points, COALESCE(v_balance.balance_npr, 0.00)),
    'point_value_npr', 1.00,
    'reward_rules', jsonb_build_object(
      'inviter_reward_points', 50,
      'invitee_reward_points', 50,
      'max_inviter_rewards', 50,
      'point_value_npr', 1
    ),
    'inviter_name', v_sender_name,
    'inviter_phone', v_user.phone,
    'active_referral_code', v_active_code,
    'default_message', v_default_message,
    'invitations', v_invitations,
    'reward_transactions', v_rewards,
    'badges', v_badges,
    'team_referral_progress', v_team_referral_progress,
    'verified_team_progress', v_verified_team_progress,
    'onboarding_completed', EXISTS (
      SELECT 1 FROM public.user_onboarding_status uos WHERE uos.user_id = v_uid
    ),
    'my_referral', v_my_referral
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_referral_dashboard() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_referral_dashboard() TO authenticated;

-- 10. P2-05: Lock public.leagues FOR UPDATE in leave_league()
CREATE OR REPLACE FUNCTION public.leave_league(p_league_id uuid, p_team_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_league public.leagues%ROWTYPE;
BEGIN
  IF p_league_id IS NULL OR p_team_id IS NULL THEN PERFORM private.fail('validation', 400); END IF;
  IF NOT private.is_team_admin(p_team_id, v_uid) THEN PERFORM private.fail('forbidden', 403); END IF;

  SELECT * INTO v_league FROM public.leagues WHERE id = p_league_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;

  IF NOT EXISTS (SELECT 1 FROM public.league_teams WHERE league_id = p_league_id AND team_id = p_team_id) THEN
    PERFORM private.fail('not_found', 404);
  END IF;

  IF v_league.status IN ('completed', 'cancelled') THEN
    PERFORM private.fail('league_closed', 409);
  END IF;

  IF EXISTS (SELECT 1 FROM public.matches WHERE league_id = p_league_id) THEN
    PERFORM private.fail('fixtures_already_exist', 409);
  END IF;

  IF EXISTS (SELECT 1 FROM public.matches m WHERE m.league_id = p_league_id AND p_team_id IN (m.team_a, m.team_b)
             AND m.status IN ('scheduled', 'awaiting_result', 'completed', 'disputed'))
     OR EXISTS (SELECT 1 FROM public.challenges c WHERE c.league_id = p_league_id AND c.team_id = p_team_id AND c.status = 'open') THEN
    PERFORM private.fail('has_active_matches', 409);
  END IF;

  DELETE FROM public.league_teams WHERE league_id = p_league_id AND team_id = p_team_id;
  PERFORM private.audit('leave_league', 'league', p_league_id::text,
    jsonb_build_object('team_id', p_team_id));
END;
$$;
REVOKE ALL ON FUNCTION public.leave_league(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.leave_league(uuid, uuid) TO authenticated;

-- 11. P2-06: Restrict payment launch-guard trigger to INSERT OR UPDATE (allow cascades)
DROP TRIGGER IF EXISTS trg_guard_paid_payment_tx_launch
  ON public.ground_payment_transactions;
CREATE TRIGGER trg_guard_paid_payment_tx_launch
  BEFORE INSERT OR UPDATE
  ON public.ground_payment_transactions
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_paid_payment_tx_launch();

-- 12. P2-08: Missing indexes on hot FK/filter predicates
CREATE INDEX IF NOT EXISTS idx_matches_league_starts_at
  ON public.matches (league_id, starts_at)
  WHERE league_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_matches_status_starts_at
  ON public.matches (status, starts_at);

CREATE INDEX IF NOT EXISTS idx_spot_requests_user_id
  ON public.spot_requests (user_id);

CREATE INDEX IF NOT EXISTS idx_team_join_requests_user_pending
  ON public.team_join_requests (user_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_team_member_invites_invited_user_pending
  ON public.team_member_invites (invited_user)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_team_invites_team_id
  ON public.team_invites (team_id);

CREATE INDEX IF NOT EXISTS idx_messages_sender_id
  ON public.messages (sender_id);

CREATE INDEX IF NOT EXISTS idx_ground_bookings_payment_expires
  ON public.ground_bookings (payment_expires_at)
  WHERE status = 'awaiting_payment';

CREATE INDEX IF NOT EXISTS idx_ground_ownership_claims_claimant_id
  ON public.ground_ownership_claims (claimant_id);

CREATE INDEX IF NOT EXISTS idx_referral_rewards_referred_phone_norm
  ON public.referral_rewards ((metadata ->> 'referred_phone_norm'))
  WHERE beneficiary_role = 'inviter';

CREATE INDEX IF NOT EXISTS idx_league_team_invites_team_id
  ON public.league_team_invites (team_id);

NOTIFY pgrst, 'reload schema';

COMMIT;
