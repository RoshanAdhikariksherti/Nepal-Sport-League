-- Lightweight total unread message count for tab badges.
-- useUnreadCounts() previously downloaded up to 100 full chat rows via
-- list_my_chats (previews, titles, joins) on every debounce tick just to sum
-- unread_count. This RPC returns only the number, using the same semantics as
-- list_my_chats' unread_count (own messages and soft-deleted rows excluded,
-- muted conversations still counted — matches previous client behavior).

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
