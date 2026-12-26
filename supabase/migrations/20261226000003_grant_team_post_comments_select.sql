-- =====================================================================
-- Grant SELECT on public.team_post_comments to authenticated & anon
--
-- Migration 20261212000002_follow_comments_push_outbox.sql created
-- public.team_post_comments with RLS enabled and the SELECT policy
-- team_post_comments_read (FOR SELECT TO authenticated, anon), but
-- omitted the table-level GRANT SELECT. As a result, PostgREST returns
-- 403 (Forbidden) when CommunityFeedScreen queries comment counts.
--
-- Row-level access remains strictly enforced by team_post_comments_read.
-- =====================================================================

BEGIN;

GRANT SELECT ON TABLE public.team_post_comments TO authenticated, anon;

NOTIFY pgrst, 'reload schema';

COMMIT;
