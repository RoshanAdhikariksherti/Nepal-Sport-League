-- =====================================================================
-- Nepal Sport League - demo data seed
-- ---------------------------------------------------------------------
-- The production database only contains the users that signed up, so the
-- home screen renders empty rails (no challenges, no open spots, no
-- matches, no ratings). This script fills the project with a realistic
-- demo data set so every home rail has content:
--
--   * 6 teams with stats, members and team chats
--   * 8 open challenges              -> "Challenges" rail
--   * 6 upcoming matches + open spot posts -> "Upcoming matches" / "Players needed"
--   * 1 live match                   -> "LIVE NOW" card
--   * 6 completed matches with confirmed results and ratings
--   * player + team leaderboards     -> "Top rated players" / "Top teams"
--
-- Usage (Supabase dashboard -> SQL Editor -> New query -> Run):
--   paste this file and run it.  It is safe to run repeatedly.
--
-- Notes:
--   * profiles.id has no foreign key to auth.users, so demo players can be
--     plain profiles. Every real sign-up (including Google) is reused as a
--     player first, so the signed-in user owns a team and sees their
--     matches. Run the seed again after a new sign-up to include it.
--   * No trigger maintains the aggregates, therefore team_stats and
--     player_stats are written directly (generated columns are never
--     inserted).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Players
-- ---------------------------------------------------------------------
-- The leaderboard needs profiles that are public + discoverable + active.
do $$
declare
  v_missing integer;
begin
  select greatest(0, 10 - (select count(*) from public.profiles)) into v_missing;

  if v_missing > 0 then
    insert into public.profiles (
      id, display_name, is_public, discoverable, status,
      email_verified, phone_verified, setup_completed
    )
    select
      gen_random_uuid(),
      private.clean_name((array[
        'Aarav Sharma', 'Bikash Thapa', 'Chandra Gurung', 'Deepak Rai',
        'Eshwar Maharjan', 'Fahad Khan', 'Gopal Thapa', 'Hari Bahadur',
        'Ishan Gurung', 'Janaki Rai'
      ])[g]),
      true, true, 'active', true, true, true
    from generate_series(1, v_missing) as g;
  end if;

  -- Make demo players visible in the leaderboards and search (preserve real user privacy settings).
  update public.profiles
     set is_public = true,
         discoverable = true,
         status = 'active'
   where display_name = any(array[
           'Aarav Sharma', 'Bikash Thapa', 'Chandra Gurung', 'Deepak Rai',
           'Eshwar Maharjan', 'Fahad Khan', 'Gopal Thapa', 'Hari Bahadur',
           'Ishan Gurung', 'Janaki Rai'
         ])
     and status <> 'deleted';
end $$;

insert into public.user_settings (user_id)
select p.id from public.profiles p
where p.display_name = any(array[
        'Aarav Sharma', 'Bikash Thapa', 'Chandra Gurung', 'Deepak Rai',
        'Eshwar Maharjan', 'Fahad Khan', 'Gopal Thapa', 'Hari Bahadur',
        'Ishan Gurung', 'Janaki Rai'
      ])
on conflict (user_id) do nothing;

-- Player stats drive "Top rated players" (the RPC needs r_count >= 5).
-- Only seed stats for generated demo players so real users are never overwritten.
insert into public.player_stats (
  user_id, matches_played, wins, losses, draws, late_cancels,
  r_count, skill_sum, teamwork_sum, punctuality_sum, sportsmanship_sum
)
select
  p.id,
  8 + (p.id::text::length % 7),
  4,
  3,
  1,
  0,
  6,
  24, 23, 22, 25
from public.profiles p
where p.display_name = any(array[
        'Aarav Sharma', 'Bikash Thapa', 'Chandra Gurung', 'Deepak Rai',
        'Eshwar Maharjan', 'Fahad Khan', 'Gopal Thapa', 'Hari Bahadur',
        'Ishan Gurung', 'Janaki Rai'
      ])
on conflict (user_id) do update set
  matches_played = greatest(public.player_stats.matches_played, 8),
  wins           = greatest(public.player_stats.wins, 4),
  losses         = greatest(public.player_stats.losses, 3),
  r_count        = greatest(public.player_stats.r_count, 6),
  skill_sum      = greatest(public.player_stats.skill_sum, 24),
  teamwork_sum   = greatest(public.player_stats.teamwork_sum, 23),
  punctuality_sum= greatest(public.player_stats.punctuality_sum, 22),
  sportsmanship_sum = greatest(public.player_stats.sportsmanship_sum, 25);

insert into public.player_sports (user_id, sport_id, skill)
select p.id, s.sport_id,
       (array['beginner', 'intermediate', 'pro'])[1 + (p.id::text::length % 3)]
from public.profiles p
cross join (values (1::smallint), (3), (4), (5)) as s(sport_id)
where p.display_name = any(array[
        'Aarav Sharma', 'Bikash Thapa', 'Chandra Gurung', 'Deepak Rai',
        'Eshwar Maharjan', 'Fahad Khan', 'Gopal Thapa', 'Hari Bahadur',
        'Ishan Gurung', 'Janaki Rai'
      ])
on conflict (user_id, sport_id) do nothing;

-- ---------------------------------------------------------------------
-- 2. Teams
-- ---------------------------------------------------------------------
insert into public.teams (
  id, name, sport_id, home_area, home_lat, home_lng, about, skill,
  home_ground, team_size, is_public, status, created_by
)
select v.id, v.name, v.sport_id, v.home_area, v.home_lat, v.home_lng,
       v.about, v.skill, v.home_ground, v.team_size, true, 'active',
       (select id from public.profiles order by created_at, id limit 1)
from (values
  ('11111111-1111-4111-8111-000000000001'::uuid, 'Kathmandu Mavericks', 3::smallint,
   'Thamel, Kathmandu', 27.71530, 85.31200,
   'Weekend football in the heart of the capital.', 'pro', 'Thamel Football Ground', 7),
  ('11111111-1111-4111-8111-000000000002'::uuid, 'Pokhara Falcons', 3::smallint,
   'Lakeside, Pokhara', 28.20960, 83.98560,
   'Playing beside Phewa Lake every Sunday.', 'intermediate', 'Lakeside Sports Ground', 7),
  ('11111111-1111-4111-8111-000000000003'::uuid, 'Chitwan Titans', 1::smallint,
   'Bharatpur, Chitwan', 27.67680, 84.43340,
   'Cricket club from the Jungle.', 'pro', 'Bharatpur cricket field', 11),
  ('11111111-1111-4111-8111-000000000004'::uuid, 'Butwal Blazers', 1::smallint,
   'Butwal, Rupandehi', 27.70060, 83.44820,
   'Street cricket, big hearts.', 'intermediate', 'Butwal stadium', 11),
  ('11111111-1111-4111-8111-000000000005'::uuid, 'Lalitpur Lions', 4::smallint,
   'Jhamsikhel, Lalitpur', 27.67280, 85.31800,
   'Hoops after sunset in Jhamsikhel.', 'intermediate', 'Jhamsikhel basketball court', 5),
  ('11111111-1111-4111-8111-000000000006'::uuid, 'Bhaktapur Blades', 5::smallint,
   'Taumadhi, Bhaktapur', 27.67100, 85.42980,
   'Volleyball on the old square.', 'beginner', 'Taumadhi volleyball court', 6)
) as v(id, name, sport_id, home_area, home_lat, home_lng, about, skill, home_ground, team_size)
on conflict do nothing;

-- "Top teams" needs played >= 3.
insert into public.team_stats (
  team_id, played, won, lost, draw, late_cancels, no_shows,
  r_count, r_sum, sportsmanship_sum, punctuality_sum, skill_sum
)
select v.team_id, v.played, v.won, v.lost, v.draw, 0, 0,
       8, 32, 24, 23, 25
from (values
  ('11111111-1111-4111-8111-000000000001'::uuid, 12, 8, 2, 2),
  ('11111111-1111-4111-8111-000000000002'::uuid,  9, 5, 3, 1),
  ('11111111-1111-4111-8111-000000000003'::uuid, 14, 9, 3, 2),
  ('11111111-1111-4111-8111-000000000004'::uuid,  7, 4, 3, 0),
  ('11111111-1111-4111-8111-000000000005'::uuid, 10, 6, 2, 2),
  ('11111111-1111-4111-8111-000000000006'::uuid,  6, 3, 2, 1)
) as v(team_id, played, won, lost, draw)
on conflict (team_id) do update set
  played = greatest(public.team_stats.played, v.played),
  won    = greatest(public.team_stats.won, v.won),
  lost   = greatest(public.team_stats.lost, v.lost),
  draw   = greatest(public.team_stats.draw, v.draw),
  r_count = greatest(public.team_stats.r_count, 8),
  r_sum   = greatest(public.team_stats.r_sum, 32),
  skill_sum = greatest(public.team_stats.skill_sum, 25),
  teamwork_sum = greatest(public.team_stats.teamwork_sum, 24),
  punctuality_sum = greatest(public.team_stats.punctuality_sum, 23),
  sportsmanship_sum = greatest(public.team_stats.sportsmanship_sum, 24);

-- Rosters: rebuilt on every run so newly signed-up users join a team too.
delete from public.team_members
 where team_id in (select id from public.teams where id::text like '11111111-1111-4111-8111-%');

with pool as (
  select id,
         row_number() over (order by created_at, id) as rn,
         count(*) over () as total
    from public.profiles
),
teams as (
  select id, row_number() over (order by id) as idx
    from public.teams
   where id::text like '11111111-1111-4111-8111-%'
),
roster as (
  select t.id as team_id, p.id as user_id,
         row_number() over (partition by t.id order by p.rn) as seat
    from teams t
    join pool p on ((p.rn - 1 + t.idx - 1) % p.total) < 5
)
insert into public.team_members (team_id, user_id, role, position)
select r.team_id, r.user_id,
       case when r.seat = 1 then 'captain' else 'player' end,
       null
from roster r
on conflict do nothing;

-- Team chats (kind = 'team').
insert into public.conversations (id, kind, team_id)
select md5('nsl-team-chat-' || t.id::text)::uuid, 'team', t.id
  from public.teams t
 where t.id::text like '11111111-1111-4111-8111-%'
on conflict do nothing;

insert into public.conversation_members (conversation_id, user_id)
select c.id, tm.user_id
  from public.conversations c
  join public.team_members tm on tm.team_id = c.team_id
 where c.kind = 'team'
on conflict do nothing;

-- ---------------------------------------------------------------------
-- 3. Open challenges  -> "Challenges" rail
-- ---------------------------------------------------------------------
insert into public.challenges (
  id, team_id, created_by, sport_id, ground_name, lat, lng, starts_at,
  players_per_side, skill, notes, format, status
)
select v.id, v.team_id,
       (select tm.user_id from public.team_members tm
         where tm.team_id = v.team_id and tm.role = 'captain' limit 1),
       v.sport_id, v.ground_name, v.lat, v.lng, v.starts_at,
       v.players_per_side, v.skill, v.notes, v.format, 'open'
from (values
  ('33333333-3333-4333-8333-000000000001'::uuid, '11111111-1111-4111-8111-000000000001'::uuid,
   3::smallint, 'Thamel Football Ground', 27.71530, 85.31200,
   now() + interval '2 days  4 hours', 7, 'pro', 'Full pitch, bring both kits.', '11 a side'),
  ('33333333-3333-4333-8333-000000000002'::uuid, '11111111-1111-4111-8111-000000000002'::uuid,
   3::smallint, 'Lakeside Sports Ground', 28.20960, 83.98560,
   now() + interval '3 days  3 hours', 7, 'intermediate', 'Casual match, flexible on time.', '7 a side'),
  ('33333333-3333-4333-8333-000000000003'::uuid, '11111111-1111-4111-8111-000000000003'::uuid,
   1::smallint, 'Bharatpur cricket field', 27.67680, 84.43340,
   now() + interval '5 days  5 hours', 11, 'pro', 'T20 friendly, we have the stumps.', 'T20'),
  ('33333333-3333-4333-8333-000000000004'::uuid, '11111111-1111-4111-8111-000000000004'::uuid,
   1::smallint, 'Butwal stadium', 27.70060, 83.44820,
   now() + interval '4 days  6 hours', 11, 'intermediate', 'Looking for a batting partner.', 'T20'),
  ('33333333-3333-4333-8333-000000000005'::uuid, '11111111-1111-4111-8111-000000000005'::uuid,
   4::smallint, 'Jhamsikhel basketball court', 27.67280, 85.31800,
   now() + interval '1 day  5 hours', 5, 'intermediate', '5v5, winner stays on.', '5v5'),
  ('33333333-3333-4333-8333-000000000006'::uuid, '11111111-1111-4111-8111-000000000006'::uuid,
   5::smallint, 'Taumadhi volleyball court', 27.67100, 85.42980,
   now() + interval '6 days  2 hours', 6, 'beginner', 'Everyone welcome, no experience needed.', '6v6'),
  ('33333333-3333-4333-8333-000000000007'::uuid, '11111111-1111-4111-8111-000000000001'::uuid,
   5::smallint, 'Thamel Volleyball Court', 27.71610, 85.31310,
   now() + interval '7 days  4 hours', 6, 'intermediate', 'Evening game, floodlights on.', '6v6'),
  ('33333333-3333-4333-8333-000000000008'::uuid, '11111111-1111-4111-8111-000000000002'::uuid,
   1::smallint, 'Pokhara cricket field', 28.21050, 83.98610,
   now() + interval '8 days  3 hours', 11, 'intermediate', 'Series match, all welcome.', 'T20')
) as v(id, team_id, sport_id, ground_name, lat, lng, starts_at, players_per_side, skill, notes, format)
on conflict do nothing;

-- ---------------------------------------------------------------------
-- 4. Upcoming matches + open spots  -> "Upcoming matches" / "Players needed"
-- ---------------------------------------------------------------------
-- Each match needs its own challenge row (matches.challenge_id is unique).
insert into public.challenges (
  id, team_id, created_by, sport_id, ground_name, lat, lng, starts_at,
  players_per_side, skill, notes, format, status
)
select v.id, v.team_id,
       (select tm.user_id from public.team_members tm
         where tm.team_id = v.team_id and tm.role = 'captain' limit 1),
       v.sport_id, v.ground_name, v.lat, v.lng, v.starts_at,
       v.players_per_side, v.skill, v.notes, v.format, 'confirmed'
from (values
  ('44444444-4444-4444-8444-000000000001'::uuid, '11111111-1111-4111-8111-000000000001'::uuid,
   3::smallint, 'Thamel Football Ground', 27.71530, 85.31200,
   now() + interval '1 day  2 hours', 7, 'pro', 'League match week 3.', '7 a side'),
  ('44444444-4444-4444-8444-000000000002'::uuid, '11111111-1111-4111-8111-000000000002'::uuid,
   3::smallint, 'Lakeside Sports Ground', 28.20960, 83.98560,
   now() + interval '2 days  6 hours', 7, 'intermediate', 'Friendly derby.', '7 a side'),
  ('44444444-4444-4444-8444-000000000003'::uuid, '11111111-1111-4111-8111-000000000003'::uuid,
   1::smallint, 'Bharatpur cricket field', 27.67680, 84.43340,
   now() + interval '3 days  7 hours', 11, 'pro', 'T20 league match.', 'T20'),
  ('44444444-4444-4444-8444-000000000004'::uuid, '11111111-1111-4111-8111-000000000005'::uuid,
   4::smallint, 'Jhamsikhel basketball court', 27.67280, 85.31800,
   now() + interval '4 days  4 hours', 5, 'intermediate', '5v5 open game.', '5v5'),
  ('44444444-4444-4444-8444-000000000005'::uuid, '11111111-1111-4111-8111-000000000006'::uuid,
   5::smallint, 'Taumadhi volleyball court', 27.67100, 85.42980,
   now() + interval '5 days  8 hours', 6, 'beginner', 'Casual volleyball.', '6v6'),
  ('44444444-4444-4444-8444-000000000006'::uuid, '11111111-1111-4111-8111-000000000004'::uuid,
   1::smallint, 'Butwal stadium', 27.70060, 83.44820,
   now() + interval '6 days  9 hours', 11, 'intermediate', 'Evening T20.', 'T20')
) as v(id, team_id, sport_id, ground_name, lat, lng, starts_at, players_per_side, skill, notes, format)
on conflict do nothing;

insert into public.matches (
  id, challenge_id, sport_id, team_a, team_b, ground_name, lat, lng,
  format, starts_at, players_per_side, status
)
select v.id, v.challenge_id, v.sport_id, v.team_a, v.team_b, v.ground_name,
       v.lat, v.lng, v.format, v.starts_at, v.players_per_side, 'scheduled'
from (values
  ('55555555-5555-4555-8555-000000000001'::uuid, '44444444-4444-4444-8444-000000000001'::uuid,
   3::smallint, '11111111-1111-4111-8111-000000000001'::uuid, '11111111-1111-4111-8111-000000000002'::uuid,
   'Thamel Football Ground', 27.71530, 85.31200, '7 a side', now() + interval '1 day  2 hours', 7),
  ('55555555-5555-4555-8555-000000000002'::uuid, '44444444-4444-4444-8444-000000000002'::uuid,
   3::smallint, '11111111-1111-4111-8111-000000000002'::uuid, '11111111-1111-4111-8111-000000000005'::uuid,
   'Lakeside Sports Ground', 28.20960, 83.98560, '7 a side', now() + interval '2 days  6 hours', 7),
  ('55555555-5555-4555-8555-000000000003'::uuid, '44444444-4444-4444-8444-000000000003'::uuid,
   1::smallint, '11111111-1111-4111-8111-000000000003'::uuid, '11111111-1111-4111-8111-000000000004'::uuid,
   'Bharatpur cricket field', 27.67680, 84.43340, 'T20', now() + interval '3 days  7 hours', 11),
  ('55555555-5555-4555-8555-000000000004'::uuid, '44444444-4444-4444-8444-000000000004'::uuid,
   4::smallint, '11111111-1111-4111-8111-000000000005'::uuid, '11111111-1111-4111-8111-000000000006'::uuid,
   'Jhamsikhel basketball court', 27.67280, 85.31800, '5v5', now() + interval '4 days  4 hours', 5),
  ('55555555-5555-4555-8555-000000000005'::uuid, '44444444-4444-4444-8444-000000000005'::uuid,
   5::smallint, '11111111-1111-4111-8111-000000000006'::uuid, '11111111-1111-4111-8111-000000000001'::uuid,
   'Taumadhi volleyball court', 27.67100, 85.42980, '6v6', now() + interval '5 days  8 hours', 6),
  ('55555555-5555-4555-8555-000000000006'::uuid, '44444444-4444-4444-8444-000000000006'::uuid,
   1::smallint, '11111111-1111-4111-8111-000000000004'::uuid, '11111111-1111-4111-8111-000000000003'::uuid,
   'Butwal stadium', 27.70060, 83.44820, 'T20', now() + interval '6 days  9 hours', 11)
) as v(id, challenge_id, sport_id, team_a, team_b, ground_name, lat, lng, format, starts_at, players_per_side)
on conflict do nothing;

-- Every member of both teams plays, so "Upcoming matches" is populated for
-- all players (the RPC reads match_players or team captaincy).
insert into public.match_players (match_id, user_id, team_id, source)
select m.id, tm.user_id, tm.team_id, 'team'
  from public.matches m
  join public.team_members tm on tm.team_id in (m.team_a, m.team_b)
 where m.id::text like '55555555-5555-4555-8555-%'
on conflict do nothing;

-- Open spots -> "Players needed" rail.
insert into public.spot_posts (
  id, match_id, team_id, sport_id, starts_at, ground_name, lat, lng,
  players_per_side, min_skill, positions, spots, note, status, created_by
)
select v.id, v.match_id, v.team_id, v.sport_id, m.starts_at, m.ground_name,
       m.lat, m.lng, m.players_per_side, v.min_skill, v.positions, v.spots,
       v.note, 'open',
       (select tm.user_id from public.team_members tm
         where tm.team_id = v.team_id and tm.role = 'captain' limit 1)
from (values
  ('66666666-6666-4666-8666-000000000001'::uuid, '55555555-5555-4555-8555-000000000001'::uuid,
   '11111111-1111-4111-8111-000000000001'::uuid, 3::smallint, 'any',
   array['striker', 'goalkeeper']::text[], 2, 'Need a striker and a keeper.'),
  ('66666666-6666-4666-8666-000000000002'::uuid, '55555555-5555-4555-8555-000000000001'::uuid,
   '11111111-1111-4111-8111-000000000002'::uuid, 3::smallint, 'intermediate',
   array['defender']::text[], 1, 'One defender short.'),
  ('66666666-6666-4666-8666-000000000003'::uuid, '55555555-5555-4555-8555-000000000003'::uuid,
   '11111111-1111-4111-8111-000000000003'::uuid, 1::smallint, 'any',
   array['batsman']::text[], 3, 'Three batsmen needed for the T20.'),
  ('66666666-6666-4666-8666-000000000004'::uuid, '55555555-5555-4555-8555-000000000004'::uuid,
   '11111111-1111-4111-8111-000000000005'::uuid, 4::smallint, 'any',
   array['point guard']::text[], 1, 'Looking for a ball handler.'),
  ('66666666-6666-4666-8666-000000000005'::uuid, '55555555-5555-4555-8555-000000000005'::uuid,
   '11111111-1111-4111-8111-000000000006'::uuid, 5::smallint, 'beginner',
   array['setter']::text[], 2, 'Two players wanted, all levels welcome.'),
  ('66666666-6666-4666-8666-000000000006'::uuid, '55555555-5555-4555-8555-000000000006'::uuid,
   '11111111-1111-4111-8111-000000000004'::uuid, 1::smallint, 'intermediate',
   array['all-rounder']::text[], 2, 'Two all-rounders needed.')
) as v(id, match_id, team_id, sport_id, min_skill, positions, spots, note)
join public.matches m on m.id = v.match_id
on conflict do nothing;

-- ---------------------------------------------------------------------
-- 5. Live match  -> "LIVE NOW" card
-- ---------------------------------------------------------------------
insert into public.match_live (
  match_id, a_primary, a_secondary, b_primary, b_secondary, status_text,
  is_live, updated_by, updated_at
)
select
  '55555555-5555-4555-8555-000000000001'::uuid, 1, 0, 0, 1, '2nd half',
  true,
  (select tm.user_id from public.team_members tm
    join public.matches m on m.team_a = tm.team_id
   where m.id = '55555555-5555-4555-8555-000000000001'::uuid
     and tm.role = 'captain' limit 1),
  now()
on conflict (match_id) do update set
  status_text = excluded.status_text,
  is_live = true,
  updated_at = now();

-- ---------------------------------------------------------------------
-- 6. Completed matches + results + ratings  -> "Played" tab
-- ---------------------------------------------------------------------
insert into public.challenges (
  id, team_id, created_by, sport_id, ground_name, lat, lng, starts_at,
  players_per_side, skill, notes, format, status
)
select v.id, v.team_id,
       (select tm.user_id from public.team_members tm
         where tm.team_id = v.team_id and tm.role = 'captain' limit 1),
       v.sport_id, v.ground_name, v.lat, v.lng, v.starts_at,
       v.players_per_side, v.skill, v.notes, v.format, 'expired'
from (values
  ('77777777-7777-4777-8777-000000000001'::uuid, '11111111-1111-4111-8111-000000000001'::uuid,
   3::smallint, 'Thamel Football Ground', 27.71530, 85.31200,
   now() - interval '4 days', 7, 'pro', 'Played.', '7 a side'),
  ('77777777-7777-4777-8777-000000000002'::uuid, '11111111-1111-4111-8111-000000000002'::uuid,
   3::smallint, 'Lakeside Sports Ground', 28.20960, 83.98560,
   now() - interval '6 days', 7, 'intermediate', 'Played.', '7 a side'),
  ('77777777-7777-4777-8777-000000000003'::uuid, '11111111-1111-4111-8111-000000000003'::uuid,
   1::smallint, 'Bharatpur cricket field', 27.67680, 84.43340,
   now() - interval '5 days', 11, 'pro', 'Played.', 'T20'),
  ('77777777-7777-4777-8777-000000000004'::uuid, '11111111-1111-4111-8111-000000000005'::uuid,
   4::smallint, 'Jhamsikhel basketball court', 27.67280, 85.31800,
   now() - interval '3 days', 5, 'intermediate', 'Played.', '5v5'),
  ('77777777-7777-4777-8777-000000000005'::uuid, '11111111-1111-4111-8111-000000000006'::uuid,
   5::smallint, 'Taumadhi volleyball court', 27.67100, 85.42980,
   now() - interval '2 days', 6, 'beginner', 'Played.', '6v6'),
  ('77777777-7777-4777-8777-000000000006'::uuid, '11111111-1111-4111-8111-000000000004'::uuid,
   1::smallint, 'Butwal stadium', 27.70060, 83.44820,
   now() - interval '9 days', 11, 'intermediate', 'Played.', 'T20')
) as v(id, team_id, sport_id, ground_name, lat, lng, starts_at, players_per_side, skill, notes, format)
on conflict do nothing;

insert into public.matches (
  id, challenge_id, sport_id, team_a, team_b, ground_name, lat, lng,
  format, starts_at, players_per_side, status, completed_at
)
select v.id, v.challenge_id, v.sport_id, v.team_a, v.team_b, v.ground_name,
       v.lat, v.lng, v.format, v.starts_at, v.players_per_side,
       'completed', v.starts_at + interval '2 hours'
from (values
  ('88888888-8888-4888-8888-000000000001'::uuid, '77777777-7777-4777-8777-000000000001'::uuid,
   3::smallint, '11111111-1111-4111-8111-000000000001'::uuid, '11111111-1111-4111-8111-000000000002'::uuid,
   'Thamel Football Ground', 27.71530, 85.31200, '7 a side', now() - interval '4 days', 7),
  ('88888888-8888-4888-8888-000000000002'::uuid, '77777777-7777-4777-8777-000000000002'::uuid,
   3::smallint, '11111111-1111-4111-8111-000000000002'::uuid, '11111111-1111-4111-8111-000000000001'::uuid,
   'Lakeside Sports Ground', 28.20960, 83.98560, '7 a side', now() - interval '6 days', 7),
  ('88888888-8888-4888-8888-000000000003'::uuid, '77777777-7777-4777-8777-000000000003'::uuid,
   1::smallint, '11111111-1111-4111-8111-000000000003'::uuid, '11111111-1111-4111-8111-000000000004'::uuid,
   'Bharatpur cricket field', 27.67680, 84.43340, 'T20', now() - interval '5 days', 11),
  ('88888888-8888-4888-8888-000000000004'::uuid, '77777777-7777-4777-8777-000000000004'::uuid,
   4::smallint, '11111111-1111-4111-8111-000000000005'::uuid, '11111111-1111-4111-8111-000000000006'::uuid,
   'Jhamsikhel basketball court', 27.67280, 85.31800, '5v5', now() - interval '3 days', 5),
  ('88888888-8888-4888-8888-000000000005'::uuid, '77777777-7777-4777-8777-000000000005'::uuid,
   5::smallint, '11111111-1111-4111-8111-000000000006'::uuid, '11111111-1111-4111-8111-000000000001'::uuid,
   'Taumadhi volleyball court', 27.67100, 85.42980, '6v6', now() - interval '2 days', 6),
  ('88888888-8888-4888-8888-000000000006'::uuid, '77777777-7777-4777-8777-000000000006'::uuid,
   1::smallint, '11111111-1111-4111-8111-000000000004'::uuid, '11111111-1111-4111-8111-000000000003'::uuid,
   'Butwal stadium', 27.70060, 83.44820, 'T20', now() - interval '9 days', 11)
) as v(id, challenge_id, sport_id, team_a, team_b, ground_name, lat, lng, format, starts_at, players_per_side)
on conflict do nothing;

insert into public.match_players (match_id, user_id, team_id, source)
select m.id, tm.user_id, tm.team_id, 'team'
  from public.matches m
  join public.team_members tm on tm.team_id in (m.team_a, m.team_b)
 where m.id::text like '88888888-8888-4888-8888-%'
on conflict do nothing;

insert into public.match_results (
  match_id, submitted_by_team, submitted_by, a_primary, a_secondary,
  b_primary, b_secondary, winner, notes, status, attempts, responded_by, responded_at
)
select v.match_id, v.team_a,
       (select tm.user_id from public.team_members tm
         where tm.team_id = v.team_a and tm.role = 'captain' limit 1),
       v.a_primary, 0, v.b_primary, 0, v.winner, 'Great game, see you next week.',
       'confirmed', 1,
       (select tm.user_id from public.team_members tm
         where tm.team_id = v.team_b and tm.role = 'captain' limit 1),
       now()
from (values
  ('88888888-8888-4888-8888-000000000001'::uuid, '11111111-1111-4111-8111-000000000001'::uuid,
   '11111111-1111-4111-8111-000000000002'::uuid, 3, 1, 'team_a'),
  ('88888888-8888-4888-8888-000000000002'::uuid, '11111111-1111-4111-8111-000000000002'::uuid,
   '11111111-1111-4111-8111-000000000001'::uuid, 2, 2, 'draw'),
  ('88888888-8888-4888-8888-000000000003'::uuid, '11111111-1111-4111-8111-000000000003'::uuid,
   '11111111-1111-4111-8111-000000000004'::uuid, 168, 4, 'team_a'),
  ('88888888-8888-4888-8888-000000000004'::uuid, '11111111-1111-4111-8111-000000000005'::uuid,
   '11111111-1111-4111-8111-000000000006'::uuid, 68, 55, 'team_a'),
  ('88888888-8888-4888-8888-000000000005'::uuid, '11111111-1111-4111-8111-000000000006'::uuid,
   '11111111-1111-4111-8111-000000000001'::uuid, 3, 1, 'team_b'),
  ('88888888-8888-4888-8888-000000000006'::uuid, '11111111-1111-4111-8111-000000000004'::uuid,
   '11111111-1111-4111-8111-000000000003'::uuid, 140, 7, 'team_b')
) as v(match_id, team_a, team_b, a_primary, b_primary, winner)
on conflict (match_id) do nothing;

-- Ratings between opponents of the completed matches.
insert into public.player_ratings (
  id, match_id, rater_id, ratee_id, skill, teamwork, punctuality, sportsmanship, comment
)
select
  md5('nsl-rating-' || m.id::text || '-' || mp.user_id::text || '-' || opp.user_id::text)::uuid,
  m.id, mp.user_id, opp.user_id, 4, 4, 5, 4, 'Played fair and enjoyed the game.'
from public.matches m
join public.match_players mp on mp.match_id = m.id
join public.match_players opp
  on opp.match_id = m.id
 and opp.user_id <> mp.user_id
 and opp.team_id <> mp.team_id
where m.id::text like '88888888-8888-4888-8888-%'
on conflict do nothing;

commit;

-- ---------------------------------------------------------------------
-- Summary
-- ---------------------------------------------------------------------
select
  (select count(*) from public.teams)                                   as teams,
  (select count(*) from public.challenges where status = 'open')       as open_challenges,
  (select count(*) from public.matches where status = 'scheduled')      as upcoming_matches,
  (select count(*) from public.matches where status = 'completed')      as completed_matches,
  (select count(*) from public.spot_posts where status = 'open')        as open_spots,
  (select count(*) from public.player_ratings)                          as ratings;
