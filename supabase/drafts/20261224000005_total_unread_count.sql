-- DRAFT (not applied): lightweight total unread message count for tab badges.
-- Problem: useUnreadCounts() currently downloads up to 100 full chat rows via
-- list_my_chats (previews, titles, joins) on every debounce tick just to sum
-- unread_count. This RPC returns only the number, using the same semantics as
-- list_my_chats' unread_count (own messages and soft-deleted rows excluded,
-- muted conversations still counted — matches current client behavior).
--
-- APPLY (run yourself in Dashboard SQL or approved CLI):
--   (SQL below)
--
-- VERIFY (read-only):
--   SELECT public.get_total_unread_count();  -- compare with:
--   SELECT coalesce(sum(u.unread_count), 0) FROM public.list_my_chats(NULL, 100, 0) AS u;
--
-- ROLLBACK:
--   DROP FUNCTION IF EXISTS public.get_total_unread_count();

CREATE OR REPLACE FUNCTION public.get_total_unread_count()
RETURNS int
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT count(*)::int
    FROM public.messages m
    JOIN public.conversation_members cm ON cm.conversation_id = m.conversation_id
   WHERE cm.user_id = auth.uid()
     AND m.deleted_at IS NULL
     AND m.sender_id IS DISTINCT FROM auth.uid()
     AND m.created_at > COALESCE(cm.last_read_at, '-infinity'::timestamptz);
$$;

REVOKE ALL ON FUNCTION public.get_total_unread_count() FROM public;
GRANT EXECUTE ON FUNCTION public.get_total_unread_count() TO authenticated;
