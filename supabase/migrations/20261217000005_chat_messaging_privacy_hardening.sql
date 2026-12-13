-- ============================================================================
-- NSL: CHAT, MESSAGING & PRIVACY HARDENING
-- Migration: 20261217000005_chat_messaging_privacy_hardening.sql
--
-- 1. Grant column-level UPDATE (body, edited_at) on public.messages and tighten
--    messages_update_own RLS + before-update trigger + edit_message RPC.
-- 2. Add missing UPDATE RLS policy on public.message_typing for upsert().
-- 3. Add get_conversation_members(uuid) RPC for group sender names & read state.
-- 4. Add private.on_message_insert() trigger to notify unmuted, non-blocked
--    conversation members via private.notify(..., 'chat_message', ...).
-- 5. Clean up conversation_members, message_typing, and blocks in
--    private.anonymize_user(uuid).
-- 6. Include messages_sent and blocked_users in public.export_my_account_data().
-- ============================================================================

BEGIN;

-- 1. Message editing: column-level grant + hardened RLS + trigger + RPC
GRANT UPDATE (body, edited_at) ON public.messages TO authenticated;

DROP POLICY IF EXISTS messages_update_own ON public.messages;
CREATE POLICY messages_update_own ON public.messages
  FOR UPDATE TO authenticated
  USING (
    sender_id = auth.uid()
    AND deleted_at IS NULL
    AND private.can_post_in(conversation_id)
  )
  WITH CHECK (
    sender_id = auth.uid()
    AND deleted_at IS NULL
    AND private.can_post_in(conversation_id)
    AND private.is_clean_text(body, 1, 2000)
  );

CREATE OR REPLACE FUNCTION private.before_message_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
     OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    PERFORM private.fail('validation', 400);
  END IF;

  IF NEW.deleted_at IS NULL THEN
    NEW.body := btrim(NEW.body);
    IF NOT private.is_clean_text(NEW.body, 1, 2000) THEN
      PERFORM private.fail('validation', 400);
    END IF;
    IF NEW.body IS DISTINCT FROM OLD.body THEN
      NEW.edited_at := coalesce(NEW.edited_at, pg_catalog.now());
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS messages_before_update ON public.messages;
CREATE TRIGGER messages_before_update
  BEFORE UPDATE ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION private.before_message_update();

CREATE OR REPLACE FUNCTION public.edit_message(p_message_id bigint, p_body text)
RETURNS public.messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_clean text := btrim(coalesce(p_body, ''));
  v_row public.messages%rowtype;
BEGIN
  PERFORM private.rate_limit('edit_message', 30, interval '1 minute');
  IF p_message_id IS NULL OR NOT private.is_clean_text(v_clean, 1, 2000) THEN
    PERFORM private.fail('validation', 400);
  END IF;

  SELECT * INTO v_row
    FROM public.messages
   WHERE id = p_message_id
     AND sender_id = v_uid
     AND deleted_at IS NULL;
  IF NOT FOUND THEN
    PERFORM private.fail('not_found', 404);
  END IF;

  IF NOT private.can_post_in(v_row.conversation_id) THEN
    PERFORM private.fail('forbidden', 403);
  END IF;

  UPDATE public.messages
     SET body = v_clean,
         edited_at = pg_catalog.now()
   WHERE id = p_message_id
     AND sender_id = v_uid
     AND deleted_at IS NULL
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.edit_message(bigint, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.edit_message(bigint, text) TO authenticated;

-- 2. Typing indicator: add UPDATE policy so upsert() works for members
DROP POLICY IF EXISTS message_typing_update ON public.message_typing;
CREATE POLICY message_typing_update ON public.message_typing
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id AND private.is_conv_member(conversation_id, auth.uid()))
  WITH CHECK (auth.uid() = user_id AND private.is_conv_member(conversation_id, auth.uid()));

-- 3. Conversation members RPC (exposes participant names & read state to members only)
CREATE OR REPLACE FUNCTION public.get_conversation_members(p_conversation_id uuid)
RETURNS TABLE (
  user_id uuid,
  display_name text,
  avatar_path text,
  last_read_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user();
BEGIN
  IF p_conversation_id IS NULL OR NOT private.is_conv_member(p_conversation_id, v_uid) THEN
    PERFORM private.fail('forbidden', 403);
  END IF;

  RETURN QUERY
  SELECT cm.user_id,
         coalesce(p.display_name, 'Player') AS display_name,
         p.avatar_path,
         cm.last_read_at
    FROM public.conversation_members cm
    JOIN public.profiles p ON p.id = cm.user_id
   WHERE cm.conversation_id = p_conversation_id
   ORDER BY p.display_name ASC;
END;
$$;
REVOKE ALL ON FUNCTION public.get_conversation_members(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_conversation_members(uuid) TO authenticated;

-- 4. Chat message push/in-app notification trigger (respects muted, blocks, and user_settings)
CREATE OR REPLACE FUNCTION private.on_message_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_conv public.conversations%rowtype;
  v_sender_name text;
  v_team_name text;
  v_title text;
  v_kind text;
  v_member record;
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_conv FROM public.conversations WHERE id = NEW.conversation_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  SELECT display_name INTO v_sender_name FROM public.profiles WHERE id = NEW.sender_id;
  v_sender_name := coalesce(nullif(btrim(v_sender_name), ''), 'Player');

  IF v_conv.kind = 'team' AND v_conv.team_id IS NOT NULL THEN
    SELECT name INTO v_team_name FROM public.teams WHERE id = v_conv.team_id;
    v_title := coalesce(nullif(btrim(v_team_name), ''), 'Team chat') || ' · ' || v_sender_name;
    v_kind := 'chat_message';
  ELSIF v_conv.kind = 'match' THEN
    v_title := 'Match chat · ' || v_sender_name;
    v_kind := 'chat_message';
  ELSE
    v_title := v_sender_name;
    v_kind := 'direct_message';
  END IF;

  FOR v_member IN
    SELECT cm.user_id
      FROM public.conversation_members cm
     WHERE cm.conversation_id = NEW.conversation_id
       AND cm.user_id <> NEW.sender_id
       AND cm.muted = false
  LOOP
    IF NOT private.is_blocked_between(NEW.sender_id, v_member.user_id) THEN
      PERFORM private.notify(
        v_member.user_id,
        v_kind,
        v_title,
        NEW.body,
        jsonb_build_object(
          'conversation_id', NEW.conversation_id,
          'message_id', NEW.id,
          'sender_id', NEW.sender_id
        ) || CASE WHEN v_conv.match_id IS NOT NULL THEN jsonb_build_object('match_id', v_conv.match_id) ELSE '{}'::jsonb END
          || CASE WHEN v_conv.team_id IS NOT NULL THEN jsonb_build_object('team_id', v_conv.team_id) ELSE '{}'::jsonb END
      );
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS messages_after_insert ON public.messages;
CREATE TRIGGER messages_after_insert
  AFTER INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION private.on_message_insert();

-- 5. Clean up conversation memberships, typing indicators, and blocks on account anonymization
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
     SET display_name = 'Deleted player', avatar_path = null, bio = null,
         is_public = false, discoverable = false, status = 'deleted',
         email_verified = false, phone_verified = false
   WHERE id = p_user;
END;
$$;

-- 6. Extend export_my_account_data() with messages_sent and blocked_users
CREATE OR REPLACE FUNCTION public.export_my_account_data()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := private.require_user(true);
  v_profile JSONB;
  v_sports JSONB;
  v_teams JSONB;
  v_matches JSONB;
  v_bookings JSONB;
  v_ratings_received JSONB;
  v_ratings_given JSONB;
  v_reports JSONB;
  v_calendar JSONB;
  v_messages_sent JSONB;
  v_blocked_users JSONB;
BEGIN
  SELECT to_jsonb(p) INTO v_profile
    FROM public.profiles p
   WHERE p.id = v_uid;

  SELECT COALESCE(jsonb_agg(to_jsonb(s)), '[]'::JSONB) INTO v_sports
    FROM (
      SELECT ps.sport_id, sp.name AS sport_name, ps.skill, ps.position
        FROM public.player_sports ps
        JOIN public.sports sp ON sp.id = ps.sport_id
       WHERE ps.user_id = v_uid
    ) s;

  SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::JSONB) INTO v_teams
    FROM (
      SELECT tm.team_id, tm.role, tm.position, tm.joined_at, teams.name AS team_name
        FROM public.team_members tm
        JOIN public.teams ON teams.id = tm.team_id
       WHERE tm.user_id = v_uid
    ) t;

  SELECT COALESCE(jsonb_agg(to_jsonb(m)), '[]'::JSONB) INTO v_matches
    FROM (
      SELECT mp.match_id, mp.team_id, mp.source, mp.position,
             matches.ground_name, matches.starts_at, matches.status
        FROM public.match_players mp
        JOIN public.matches ON matches.id = mp.match_id
       WHERE mp.user_id = v_uid
       ORDER BY matches.starts_at DESC
       LIMIT 100
    ) m;

  SELECT COALESCE(jsonb_agg(to_jsonb(b)), '[]'::JSONB) INTO v_bookings
    FROM (
      SELECT gb.id, gb.venue_id, g.name AS venue_name, gb.date, gb.time_slot, gb.status, gb.created_at
        FROM public.ground_bookings gb
        JOIN public.grounds g ON g.id = gb.venue_id
       WHERE gb.user_id = v_uid
       ORDER BY gb.date DESC
    ) b;

  SELECT COALESCE(jsonb_agg(to_jsonb(r)), '[]'::JSONB) INTO v_ratings_received
    FROM (
      SELECT pr.skill AS skill_rating,
             pr.teamwork AS teamwork_rating,
             pr.punctuality AS punctuality_rating,
             pr.sportsmanship AS sportsmanship_rating,
             pr.comment,
             pr.created_at
        FROM public.player_ratings pr
       WHERE pr.ratee_id = v_uid AND pr.hidden = false
    ) r;

  SELECT COALESCE(jsonb_agg(to_jsonb(rg)), '[]'::JSONB) INTO v_ratings_given
    FROM (
      SELECT pr.ratee_id,
             pr.skill AS skill_rating,
             pr.teamwork AS teamwork_rating,
             pr.punctuality AS punctuality_rating,
             pr.sportsmanship AS sportsmanship_rating,
             pr.comment,
             pr.created_at
        FROM public.player_ratings pr
       WHERE pr.rater_id = v_uid
    ) rg;

  SELECT COALESCE(jsonb_agg(to_jsonb(rp)), '[]'::JSONB) INTO v_reports
    FROM (
      SELECT target_type, reason, details, status, created_at
        FROM public.reports
       WHERE reporter_id = v_uid
    ) rp;

  SELECT COALESCE(jsonb_agg(to_jsonb(c)), '[]'::JSONB) INTO v_calendar
    FROM (
      SELECT title, date, type, details, created_at
        FROM public.calendar_events
       WHERE user_id = v_uid
       ORDER BY date DESC
       LIMIT 100
    ) c;

  SELECT COALESCE(jsonb_agg(to_jsonb(msg)), '[]'::JSONB) INTO v_messages_sent
    FROM (
      SELECT ms.id, ms.conversation_id, ms.body, ms.created_at, ms.edited_at
        FROM public.messages ms
       WHERE ms.sender_id = v_uid AND ms.deleted_at IS NULL
       ORDER BY ms.created_at DESC
       LIMIT 500
    ) msg;

  SELECT COALESCE(jsonb_agg(to_jsonb(blk)), '[]'::JSONB) INTO v_blocked_users
    FROM (
      SELECT b.blocked_id, p.display_name, b.created_at
        FROM public.blocks b
        LEFT JOIN public.profiles p ON p.id = b.blocked_id
       WHERE b.blocker_id = v_uid
       ORDER BY b.created_at DESC
    ) blk;

  RETURN jsonb_build_object(
    'exported_at', now(),
    'user_id', v_uid,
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

REVOKE ALL ON FUNCTION public.export_my_account_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.export_my_account_data() TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
