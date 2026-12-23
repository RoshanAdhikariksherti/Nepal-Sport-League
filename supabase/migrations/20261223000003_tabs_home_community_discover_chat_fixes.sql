-- ============================================================================
-- NSL: Home, Community, Discover & Messages tab backend fixes
-- Migration: 20261223000003_tabs_home_community_discover_chat_fixes.sql
--
-- Forward-only migration fixing real bugs discovered in the 4 core tabs:
--   1. public.team_recruitments: explicit SELECT grant for authenticated/anon.
--   2. public.team_posts: anon SELECT grant + read policy for public active
--      teams so guests browsing Community can read public posts safely.
--   3. public.list_my_chats:
--        - ignore soft-deleted messages in inbox preview (ms.deleted_at IS NULL)
--        - LEFT JOIN profiles on latest message so deleted accounts don't drop
--          the preview row
--        - coalesce(cm.last_read_at, '-infinity') so unread messages count even
--          for brand-new memberships where last_read_at is NULL
--        - search both conversation title and last message body when p_q is set
--        - raise p_limit cap from 50 to 100 (matches use-unread-counts.ts)
--   4. public.list_my_matches: include 'admin' and 'coach' roles alongside
--      'captain' and 'vice_captain' so team admins/coaches see their team's
--      matches on Home and My Matches.
--   5. supabase_realtime: idempotently ensure team_recruitments,
--      team_post_comments, and conversation_members are published.
-- ============================================================================

-- 1. Explicit SELECT grant on team_recruitments
GRANT SELECT ON public.team_recruitments TO authenticated, anon;

-- 2. Allow guests (anon) to view non-deleted posts belonging to public active teams
GRANT SELECT ON public.team_posts TO anon;
DROP POLICY IF EXISTS posts_read_anon ON public.team_posts;
CREATE POLICY posts_read_anon ON public.team_posts
  FOR SELECT TO anon
  USING (
    deleted_at IS NULL
    AND EXISTS (
      SELECT 1
        FROM public.teams t
       WHERE t.id = team_id
         AND t.status = 'active'
         AND t.is_public = true
    )
  );

-- 3. Fix list_my_chats preview, deleted messages, NULL last_read_at, search & limit cap
CREATE OR REPLACE FUNCTION public.list_my_chats(
  p_q text DEFAULT NULL,
  p_limit int DEFAULT 30,
  p_offset int DEFAULT 0
)
RETURNS TABLE (
  conversation_id uuid,
  kind text,
  title text,
  match_id uuid,
  team_id uuid,
  starts_at timestamptz,
  last_body text,
  last_at timestamptz,
  last_sender text,
  unread_count int,
  muted boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user();
  v_q text := NULLIF(btrim(COALESCE(p_q, '')), '');
BEGIN
  RETURN QUERY
  SELECT *
    FROM (
      SELECT c.id,
             c.kind,
             CASE c.kind
               WHEN 'team' THEN COALESCE(t.name, 'Team chat')
               WHEN 'direct' THEN COALESCE(other_user.display_name, 'Direct chat')
               ELSE COALESCE(opp.name, 'Match chat')
             END AS title,
             c.match_id,
             c.team_id,
             m.starts_at,
             lm.body,
             COALESCE(lm.created_at, c.created_at) AS last_at,
             lm.display_name,
             (
               SELECT count(*)::int
                 FROM public.messages x
                WHERE x.conversation_id = c.id
                  AND x.created_at > COALESCE(cm.last_read_at, '-infinity'::timestamptz)
                  AND x.sender_id IS DISTINCT FROM v_uid
                  AND x.deleted_at IS NULL
             ) AS unread_count,
             cm.muted
        FROM public.conversation_members cm
        JOIN public.conversations c ON c.id = cm.conversation_id
        LEFT JOIN public.teams t ON t.id = c.team_id
        LEFT JOIN public.matches m ON m.id = c.match_id
        LEFT JOIN LATERAL (
          SELECT tm.team_id
            FROM public.team_members tm
           WHERE tm.user_id = v_uid
             AND tm.team_id IN (m.team_a, m.team_b)
           LIMIT 1
        ) mine ON true
        LEFT JOIN public.teams opp
          ON opp.id = CASE WHEN mine.team_id = m.team_a THEN m.team_b ELSE m.team_a END
        LEFT JOIN LATERAL (
          SELECT p.display_name
            FROM public.conversation_members other_cm
            JOIN public.profiles p ON p.id = other_cm.user_id
           WHERE other_cm.conversation_id = c.id
             AND other_cm.user_id <> v_uid
           LIMIT 1
        ) other_user ON true
        LEFT JOIN LATERAL (
          SELECT ms.body, ms.created_at, p.display_name
            FROM public.messages ms
            LEFT JOIN public.profiles p ON p.id = ms.sender_id
           WHERE ms.conversation_id = c.id
             AND ms.deleted_at IS NULL
           ORDER BY ms.created_at DESC, ms.id DESC
           LIMIT 1
        ) lm ON true
       WHERE cm.user_id = v_uid
    ) q
   WHERE v_q IS NULL
      OR q.title ILIKE '%' || private.like_escape(left(v_q, 40)) || '%' ESCAPE '\'
      OR COALESCE(q.last_body, '') ILIKE '%' || private.like_escape(left(v_q, 40)) || '%' ESCAPE '\'
   ORDER BY q.last_at DESC
   LIMIT least(greatest(coalesce(p_limit, 30), 1), 100)
  OFFSET least(greatest(coalesce(p_offset, 0), 0), 1000);
END;
$$;
REVOKE ALL ON FUNCTION public.list_my_chats(text, int, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_chats(text, int, int) TO authenticated;

-- 4. Fix list_my_matches to include 'admin' and 'coach' team roles
CREATE OR REPLACE FUNCTION public.list_my_matches(
  p_tab text DEFAULT 'upcoming',
  p_limit int DEFAULT 30,
  p_offset int DEFAULT 0
)
RETURNS TABLE (
  match_id uuid,
  status text,
  sport_id smallint,
  starts_at timestamptz,
  ground_name text,
  format text,
  my_team_id uuid,
  my_team_name text,
  opponent_team_id uuid,
  opponent_name text,
  my_score int,
  opponent_score int,
  result text,
  result_status text,
  cancel_reason text,
  league_id uuid
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user();
BEGIN
  IF p_tab NOT IN ('upcoming', 'played', 'cancelled') THEN
    PERFORM private.fail('validation', 400);
  END IF;
  RETURN QUERY
  SELECT *
    FROM (
      SELECT m.id,
             m.status,
             m.sport_id,
             m.starts_at,
             m.ground_name,
             m.format,
             mt.id,
             mt.name,
             ot.id,
             ot.name,
             CASE WHEN r.status = 'confirmed' THEN (CASE WHEN mt.id = m.team_a THEN r.a_primary ELSE r.b_primary END) END,
             CASE WHEN r.status = 'confirmed' THEN (CASE WHEN mt.id = m.team_a THEN r.b_primary ELSE r.a_primary END) END,
             CASE WHEN m.status = 'completed' AND r.winner IS NOT NULL THEN
               CASE WHEN r.winner = 'draw' THEN 'draw'
                    WHEN r.winner = 'no_result' THEN 'no_result'
                    WHEN (r.winner = 'team_a') = (mt.id = m.team_a) THEN 'won'
                    ELSE 'lost' END
             END,
             r.status,
             m.cancel_reason,
             m.league_id
        FROM public.matches m
        CROSS JOIN LATERAL (
          SELECT coalesce(
            (SELECT mp.team_id FROM public.match_players mp WHERE mp.match_id = m.id AND mp.user_id = v_uid),
            (SELECT tm.team_id FROM public.team_members tm WHERE tm.user_id = v_uid AND tm.team_id IN (m.team_a, m.team_b) LIMIT 1)
          ) AS tid
        ) me
        JOIN public.teams mt ON mt.id = me.tid
        JOIN public.teams ot ON ot.id = CASE WHEN me.tid = m.team_a THEN m.team_b ELSE m.team_a END
        LEFT JOIN public.match_results r ON r.match_id = m.id
       WHERE m.id IN (
               SELECT mp.match_id FROM public.match_players mp WHERE mp.user_id = v_uid
               UNION
               SELECT m2.id
                 FROM public.matches m2
                 JOIN public.team_members tm ON tm.team_id IN (m2.team_a, m2.team_b)
                WHERE tm.user_id = v_uid
                  AND tm.role IN ('admin', 'captain', 'vice_captain', 'coach')
             )
         AND (
           (p_tab = 'upcoming'  AND m.status IN ('scheduled', 'awaiting_result'))
           OR (p_tab = 'played'    AND m.status IN ('completed', 'disputed'))
           OR (p_tab = 'cancelled' AND m.status = 'cancelled')
         )
    ) q
   ORDER BY CASE WHEN p_tab = 'upcoming' THEN q.starts_at END ASC, q.starts_at DESC
   LIMIT least(greatest(coalesce(p_limit, 30), 1), 50)
  OFFSET least(greatest(coalesce(p_offset, 0), 0), 1000);
END;
$$;
REVOKE ALL ON FUNCTION public.list_my_matches(text, int, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_matches(text, int, int) TO authenticated;

-- 5. Ensure realtime publication covers Community & Messages tables
DO $$
DECLARE
  v_table text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    RETURN;
  END IF;
  FOREACH v_table IN ARRAY ARRAY['team_recruitments', 'team_post_comments', 'conversation_members'] LOOP
    IF NOT EXISTS (
      SELECT 1
        FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = v_table
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
    END IF;
  END LOOP;
END;
$$;

NOTIFY pgrst, 'reload schema';
