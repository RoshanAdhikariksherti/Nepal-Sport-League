-- Fix: create_league_fixture_match lineup seeding PK conflict.
-- A user who belongs to both teams in a match would cause a duplicate
-- (match_id, user_id) insert. Adding ON CONFLICT DO NOTHING.

create or replace function private.create_league_fixture_match(
  p_league uuid, p_sport smallint, p_t1 uuid, p_t2 uuid,
  p_ground_name text, p_lat numeric, p_lng numeric, p_format text,
  p_starts timestamptz, p_players smallint
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_match_id uuid;
begin
  insert into public.matches (
    league_id, sport_id, team_a, team_b, ground_name, lat, lng, format, starts_at, players_per_side, status
  ) values (
    p_league, p_sport, p_t1, p_t2, p_ground_name, p_lat, p_lng, p_format, p_starts, p_players, 'scheduled'
  )
  returning id into v_match_id;

  insert into public.conversations (kind, match_id) values ('match', v_match_id);
  perform private.sync_match_conv(v_match_id);

  insert into public.match_players (match_id, user_id, team_id, source, position)
  select v_match_id, x.user_id, x.team_id, 'team', x.position
    from (
      select tm.user_id, tm.team_id, tm.position,
             row_number() over (
               partition by tm.team_id
               order by case tm.role when 'captain' then 0 when 'admin' then 1 when 'vice_captain' then 2 else 3 end,
                        tm.joined_at, tm.user_id
             ) rn
        from public.team_members tm
        join public.profiles p on p.id = tm.user_id and p.status = 'active'
       where tm.team_id in (p_t1, p_t2)
    ) x
   where x.rn <= p_players
  on conflict (match_id, user_id) do nothing;

  return v_match_id;
end;
$$;

revoke all on function private.create_league_fixture_match(uuid, smallint, uuid, uuid, text, numeric, numeric, text, timestamptz, smallint) from public;
