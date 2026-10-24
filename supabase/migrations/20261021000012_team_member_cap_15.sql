-- Cap new and existing team capacity at 15. Create/update RPCs validate
-- against sports.max_team_size, while all join paths use teams.team_size.
alter table public.sports drop constraint if exists sports_max_team_size_check;
update public.sports
   set max_team_size = least(max_team_size, 15),
       default_team_size = least(default_team_size, 15);
alter table public.sports
  drop constraint if exists sports_max_team_size_check;
alter table public.sports
  add constraint sports_max_team_size_check check (max_team_size between 1 and 15);

alter table public.teams drop constraint if exists teams_team_size_check;
update public.teams set team_size = 15 where team_size > 15;
alter table public.teams
  drop constraint if exists teams_team_size_check;
alter table public.teams
  add constraint teams_team_size_check check (team_size between 2 and 15);
