-- Add missing tables to the supabase_realtime publication so that existing
-- code subscriptions (realtime-service, managechallengesscreen, joinrequestsscreen)
-- actually receive postgres_changes events.
--
-- Tables currently in publication: challenge_requests, notifications, team_member_invites,
-- match_live, messages.
--
-- This migration adds: challenges, spot_posts, team_join_requests, spot_requests.
-- Idempotent: ALTER PUBLICATION ... ADD TABLE IF NOT EXISTS is not native PG syntax,
-- so we guard with a DO block checking pg_publication_tables.

do $$
declare
  v_tables text[] := array['challenges','spot_posts','team_join_requests','spot_requests'];
  v_tbl text;
begin
  foreach v_tbl in array v_tables loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = v_tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_tbl);
    end if;
  end loop;
end;
$$;
