-- =====================================================================
-- NSL - User Follow/Unfollow (FT-064), Post Comments/Replies (FT-068),
-- and Notification Outbox for Push Delivery Pipeline (P0-2)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. User Follow / Unfollow (FT-064)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_follows (
  follower_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  following_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, following_id),
  CHECK (follower_id <> following_id)
);
CREATE INDEX IF NOT EXISTS user_follows_following_idx ON public.user_follows (following_id);
ALTER TABLE public.user_follows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_follows_read ON public.user_follows;
CREATE POLICY user_follows_read ON public.user_follows
  FOR SELECT TO authenticated
  USING (
    follower_id = auth.uid()
    OR following_id = auth.uid()
    OR private.can_see_profile(following_id)
  );

CREATE OR REPLACE FUNCTION public.follow_user(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_name text;
BEGIN
  IF p_user_id IS NULL OR p_user_id = v_uid THEN PERFORM private.fail('validation', 400); END IF;
  PERFORM private.rate_limit('follow_user', 60, interval '1 day');
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id AND status = 'active') THEN
    PERFORM private.fail('not_found', 404);
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.blocks
     WHERE (blocker_id = v_uid AND blocked_id = p_user_id)
        OR (blocker_id = p_user_id AND blocked_id = v_uid)
  ) THEN
    PERFORM private.fail('forbidden', 403);
  END IF;

  INSERT INTO public.user_follows (follower_id, following_id)
  VALUES (v_uid, p_user_id)
  ON CONFLICT DO NOTHING;

  SELECT display_name INTO v_name FROM public.profiles WHERE id = v_uid;
  PERFORM private.notify(
    p_user_id,
    'new_follower',
    'New follower',
    COALESCE(v_name, 'A player') || ' started following you on NSL.',
    jsonb_build_object('follower_id', v_uid)
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.follow_user(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.unfollow_user(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_uid uuid := private.require_user();
BEGIN
  IF p_user_id IS NULL THEN PERFORM private.fail('validation', 400); END IF;
  DELETE FROM public.user_follows WHERE follower_id = v_uid AND following_id = p_user_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.unfollow_user(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_follow_stats(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_followers int;
  v_following int;
  v_is_following boolean := false;
BEGIN
  IF p_user_id IS NULL THEN PERFORM private.fail('validation', 400); END IF;
  SELECT count(*)::int INTO v_followers FROM public.user_follows WHERE following_id = p_user_id;
  SELECT count(*)::int INTO v_following FROM public.user_follows WHERE follower_id = p_user_id;
  IF v_uid IS NOT NULL AND v_uid <> p_user_id THEN
    SELECT EXISTS (
      SELECT 1 FROM public.user_follows WHERE follower_id = v_uid AND following_id = p_user_id
    ) INTO v_is_following;
  END IF;
  RETURN jsonb_build_object(
    'followers_count', v_followers,
    'following_count', v_following,
    'is_following', v_is_following
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.get_follow_stats(uuid) TO authenticated, anon;

-- ---------------------------------------------------------------------
-- 2. Post Comments / Replies (FT-068)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.team_post_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.team_posts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (private.is_clean_text(body, 1, 500)),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS team_post_comments_post_idx ON public.team_post_comments (post_id, created_at ASC) WHERE deleted_at IS NULL;
ALTER TABLE public.team_post_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS team_post_comments_read ON public.team_post_comments;
CREATE POLICY team_post_comments_read ON public.team_post_comments
  FOR SELECT TO authenticated, anon
  USING (
    deleted_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.team_posts tp
       WHERE tp.id = post_id
         AND tp.deleted_at IS NULL
         AND private.can_view_team(tp.team_id)
    )
  );

CREATE OR REPLACE FUNCTION public.list_post_comments(
  p_post_id uuid,
  p_limit int DEFAULT 30,
  p_offset int DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  post_id uuid,
  author_id uuid,
  author_name text,
  body text,
  created_at timestamptz,
  is_mine boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.team_posts tp
     WHERE tp.id = p_post_id AND tp.deleted_at IS NULL AND private.can_view_team(tp.team_id)
  ) THEN
    PERFORM private.fail('not_found', 404);
  END IF;

  RETURN QUERY
  SELECT c.id,
         c.post_id,
         c.author_id,
         COALESCE(p.display_name, 'Player') AS author_name,
         c.body,
         c.created_at,
         (v_uid IS NOT NULL AND c.author_id = v_uid) AS is_mine
    FROM public.team_post_comments c
    LEFT JOIN public.profiles p ON p.id = c.author_id
   WHERE c.post_id = p_post_id
     AND c.deleted_at IS NULL
     AND (v_uid IS NULL OR NOT EXISTS (
       SELECT 1 FROM public.blocks b
        WHERE (b.blocker_id = v_uid AND b.blocked_id = c.author_id)
           OR (b.blocker_id = c.author_id AND b.blocked_id = v_uid)
     ))
   ORDER BY c.created_at ASC
   LIMIT least(greatest(coalesce(p_limit, 30), 1), 100)
   OFFSET least(greatest(coalesce(p_offset, 0), 0), 1000);
END;
$$;
GRANT EXECUTE ON FUNCTION public.list_post_comments(uuid, int, int) TO authenticated, anon;

CREATE OR REPLACE FUNCTION public.add_post_comment(p_post_id uuid, p_body text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_body text := private.v_text(p_body, 1, 500);
  v_post public.team_posts%rowtype;
  v_id uuid;
  v_author text;
BEGIN
  PERFORM private.rate_limit('add_post_comment', 40, interval '1 day');
  SELECT * INTO v_post FROM public.team_posts WHERE id = p_post_id AND deleted_at IS NULL;
  IF NOT FOUND OR NOT private.can_view_team(v_post.team_id) THEN
    PERFORM private.fail('not_found', 404);
  END IF;

  INSERT INTO public.team_post_comments (post_id, author_id, body)
  VALUES (p_post_id, v_uid, v_body)
  RETURNING id INTO v_id;

  IF v_post.author_id IS NOT NULL AND v_post.author_id <> v_uid THEN
    SELECT display_name INTO v_author FROM public.profiles WHERE id = v_uid;
    PERFORM private.notify(
      v_post.author_id,
      'post_comment',
      'New comment on your post',
      COALESCE(v_author, 'A player') || ' commented: ' || left(v_body, 80),
      jsonb_build_object('post_id', p_post_id, 'team_id', v_post.team_id, 'comment_id', v_id)
    );
  END IF;

  RETURN v_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.add_post_comment(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_post_comment(p_comment_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user();
  v_c public.team_post_comments%rowtype;
  v_team_id uuid;
BEGIN
  SELECT * INTO v_c FROM public.team_post_comments WHERE id = p_comment_id AND deleted_at IS NULL;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;
  SELECT team_id INTO v_team_id FROM public.team_posts WHERE id = v_c.post_id;
  IF v_c.author_id <> v_uid AND NOT private.is_team_admin(v_team_id, v_uid) AND NOT private.is_platform_admin() THEN
    PERFORM private.fail('forbidden', 403);
  END IF;
  UPDATE public.team_post_comments SET deleted_at = now() WHERE id = p_comment_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.delete_post_comment(uuid) TO authenticated;

-- ---------------------------------------------------------------------
-- 3. Push Notification Outbox Pipeline (P0-2)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notification_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id bigint NOT NULL REFERENCES public.notifications(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
  attempts int NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);
CREATE INDEX IF NOT EXISTS notification_outbox_pending_idx
  ON public.notification_outbox (created_at ASC) WHERE status = 'pending';
ALTER TABLE public.notification_outbox ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION private.enqueue_notification_push()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.notification_outbox (notification_id, user_id, kind, title, body, data)
  VALUES (NEW.id, NEW.user_id, NEW.kind, NEW.title, NEW.body, COALESCE(NEW.data, '{}'::jsonb));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enqueue_push_on_notification ON public.notifications;
CREATE TRIGGER trg_enqueue_push_on_notification
  AFTER INSERT ON public.notifications
  FOR EACH ROW
  EXECUTE FUNCTION private.enqueue_notification_push();
