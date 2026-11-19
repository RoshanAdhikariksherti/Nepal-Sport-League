-- NSL - Team admins were invisible to match reads.
--
-- private.is_team_admin, private.is_match_admin, private.admin_team_in_match and
-- private.notify_team_admins were all widened to include the 'admin' role in
-- 20261027000003_team_admin_role.sql, but private.in_match kept the old
-- ('captain', 'vice_captain') list. Since create_team inserts its creator as
-- 'admin', the matches_read / mplayers_read / results_read policies hid every
-- match from a team's own admin unless that admin happened to be in the lineup,
-- so the Team Matches screen rendered "No matches yet." for the person who
-- created the team.

CREATE OR REPLACE FUNCTION private.in_match(p_match uuid, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.match_players where match_id = p_match and user_id = p_user)
      or exists (select 1 from public.matches m
                   join public.team_members tm on tm.team_id in (m.team_a, m.team_b)
                  where m.id = p_match and tm.user_id = p_user and tm.role in ('admin', 'captain', 'vice_captain'))
$$;
