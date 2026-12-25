-- Fix list_my_chats: the inner subquery selected `lm.body` without an alias,
-- but the outer WHERE clause referenced `q.last_body`, making the function
-- fail at plan time with "column q.last_body does not exist" — breaking the
-- chat list screen. Alias the column to match the outer reference.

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
             lm.body AS last_body,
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
