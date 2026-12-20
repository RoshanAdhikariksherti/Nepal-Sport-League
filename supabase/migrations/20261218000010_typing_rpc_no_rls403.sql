-- Typing indicator via SECURITY DEFINER RPCs.
--
-- The client previously wrote the raw public.message_typing table through an
-- upsert(). That table is protected by RLS (SELECT/INSERT/UPDATE all require
-- private.is_conv_member). When a user opened a chat they could *view* but was
-- not yet a conversation_members row for (e.g. a direct chat mid-creation, or
-- a stale membership), every keystroke fired an upsert that Postgres rejected
-- with 403 — which the browser logs as an unavoidable network error.
--
-- set_typing / clear_typing run as the function owner (bypassing RLS) but
-- enforce membership themselves and no-op silently otherwise, so the endpoint
-- always returns 200 and the typing feature degrades gracefully instead of
-- erroring. Realtime delivery is unaffected: other members still receive the
-- row change via the supabase_realtime publication + their SELECT policy.

BEGIN;

CREATE OR REPLACE FUNCTION public.set_typing(p_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR p_conversation_id IS NULL THEN
    RETURN;
  END IF;
  -- Only actual conversation members get a typing indicator.
  IF NOT private.is_conv_member(p_conversation_id, v_uid) THEN
    RETURN;
  END IF;
  INSERT INTO public.message_typing (conversation_id, user_id, timestamp)
  VALUES (p_conversation_id, v_uid, pg_catalog.now())
  ON CONFLICT (conversation_id, user_id)
  DO UPDATE SET timestamp = pg_catalog.now();
END;
$$;

CREATE OR REPLACE FUNCTION public.clear_typing(p_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR p_conversation_id IS NULL THEN
    RETURN;
  END IF;
  DELETE FROM public.message_typing
   WHERE conversation_id = p_conversation_id AND user_id = v_uid;
END;
$$;

REVOKE ALL ON FUNCTION public.set_typing(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.clear_typing(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_typing(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clear_typing(uuid) TO authenticated;

COMMIT;
