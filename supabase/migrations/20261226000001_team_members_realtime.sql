-- =====================================================================
-- NSL Batch 2 (P1-01): Add public.team_members to supabase_realtime
--
-- src/app/teamplayerscreen.tsx subscribes to public.team_members
-- (event: '*', filter: team_id=eq.<teamId>) so roster changes (join
-- acceptance, role updates, position edits, member removal, leaves)
-- refresh live. public.team_members already has RLS enabled and
-- SELECT policy members_read (private.can_view_team(team_id)) plus
-- composite primary key (team_id, user_id).
--
-- Idempotent and forward-only.
-- =====================================================================

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime'
       AND schemaname = 'public'
       AND tablename = 'team_members'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.team_members;
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
