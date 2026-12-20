-- Adds single-elimination fixture generation for knockout/cup tournaments, and enforces
-- max_teams when an invitation is accepted.
--
-- Builds ON TOP of 20261218000007_tournament_format_cap_venue.sql, which added
-- leagues.format / max_teams / ground_id, wired create_tournament, and enforced max_teams
-- on join_league / join_league_by_code — but STILL generated round-robin fixtures for
-- every format. This migration:
--   * keeps 000007's real venue + coords + match.format behaviour,
--   * adds a single-elimination first round when format is 'knockout' or 'cup',
--   * closes the one cap gap 000007 left (respond_league_invite accept path).
-- Forward-only. generate_league_fixtures / respond_league_invite keep their signatures
-- (body-only CREATE OR REPLACE); no create_tournament change here (000007 owns it).

-- ---------------------------------------------------------------------------
-- 1) shared fixture-match helper (both branches use it). Matches carry the real
--    ground name + coords + format resolved by the caller.
-- ---------------------------------------------------------------------------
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
   where x.rn <= p_players;

  return v_match_id;
end;
$$;
revoke all on function private.create_league_fixture_match(uuid, smallint, uuid, uuid, text, numeric, numeric, text, timestamptz, smallint) from public;

-- ---------------------------------------------------------------------------
-- 2) generate_league_fixtures: format-aware (round-robin vs single-elimination)
-- ---------------------------------------------------------------------------
create or replace function public.generate_league_fixtures(p_league_id UUID)
returns JSONB
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid UUID := private.require_admin();
  v_league public.leagues%ROWTYPE;
  v_teams UUID[];
  v_count INT;
  v_rounds INT;
  v_round INT;
  v_match_idx INT;
  v_t1 UUID;
  v_t2 UUID;
  v_t1_idx INT;
  v_t2_idx INT;
  v_matches_created INT := 0;
  v_match_id UUID;
  v_match_start TIMESTAMPTZ;
  v_day_interval INTERVAL;
  v_players_per_side SMALLINT;
  v_ground_name TEXT;
  v_glat NUMERIC;
  v_glng NUMERIC;
  v_bracket INT;
  v_byes INT;
  v_pair_idx INT;
begin
  select * into v_league from public.leagues where id = p_league_id for update;
  if not found then perform private.fail('not_found', 404); end if;

  -- Deterministic ordering so bracket seeding / byes are stable.
  select array_agg(team_id order by joined_at, team_id) into v_teams
    from public.league_teams
   where league_id = p_league_id;

  v_count := coalesce(cardinality(v_teams), 0);
  if v_count < 2 then
    perform private.fail('insufficient_teams', 400);
  end if;

  if exists (select 1 from public.matches where league_id = p_league_id) then
    perform private.fail('fixtures_already_exist', 409);
  end if;

  -- Resolve the configured venue (real name + coords) when set (000007 behaviour).
  if v_league.ground_id is not null then
    select g.name, g.lat, g.lng into v_ground_name, v_glat, v_glng
      from public.grounds g where g.id = v_league.ground_id;
  end if;
  v_ground_name := coalesce(v_ground_name, v_league.name || ' Ground', 'League Ground');

  v_players_per_side := case v_league.sport_id
    when 1 then 11 when 2 then 5 when 3 then 11 when 4 then 5
    when 5 then 6 when 6 then 2 else 7
  end;

  v_match_start := (v_league.starts_on::TEXT || ' 15:00:00')::TIMESTAMP AT TIME ZONE 'Asia/Kathmandu';

  if v_league.format = 'league' then
    -- Round-robin (circle method) — unchanged from 000007.
    if v_league.ends_on > v_league.starts_on then
      v_day_interval := ((v_league.ends_on - v_league.starts_on)::INT / greatest(v_count - 1, 1)) * INTERVAL '1 day';
    else
      v_day_interval := INTERVAL '2 days';
    end if;
    if v_count % 2 <> 0 then
      v_teams := array_append(v_teams, NULL);
      v_count := v_count + 1;
    end if;
    v_rounds := v_count - 1;

    for v_round in 0..(v_rounds - 1) loop
      for v_match_idx in 0..((v_count / 2) - 1) loop
        if v_match_idx = 0 then
          v_t1_idx := 1;
          v_t2_idx := ((v_round + v_count - 1) % (v_count - 1)) + 2;
        else
          v_t1_idx := ((v_round + v_match_idx) % (v_count - 1)) + 2;
          v_t2_idx := ((v_round + v_count - 1 - v_match_idx) % (v_count - 1)) + 2;
        end if;
        v_t1 := v_teams[v_t1_idx];
        v_t2 := v_teams[v_t2_idx];
        if v_t1 is not null and v_t2 is not null then
          if v_round % 2 = 1 then
            select v_t2, v_t1 into v_t1, v_t2;
          end if;
          v_match_id := private.create_league_fixture_match(
            v_league.id, v_league.sport_id, v_t1, v_t2,
            v_ground_name, v_glat, v_glng, v_league.format,
            v_match_start + (v_round * v_day_interval) + (v_match_idx * INTERVAL '2 hours'),
            v_players_per_side);
          v_matches_created := v_matches_created + 1;
        end if;
      end loop;
    end loop;
  else
    -- Single-elimination: seed into the next power-of-two bracket; top seeds get byes.
    -- Only round 1 can be scheduled now (later rounds depend on winners).
    v_bracket := 1;
    while v_bracket < v_count loop v_bracket := v_bracket * 2; end loop;
    v_byes := v_bracket - v_count;
    v_pair_idx := v_byes + 1;
    while v_pair_idx + 1 <= v_count loop
      v_t1 := v_teams[v_pair_idx];
      v_t2 := v_teams[v_pair_idx + 1];
      if v_t1 is not null and v_t2 is not null then
        v_match_id := private.create_league_fixture_match(
          v_league.id, v_league.sport_id, v_t1, v_t2,
          v_ground_name, v_glat, v_glng, v_league.format,
          v_match_start + (((v_pair_idx - v_byes - 1) / 2) * INTERVAL '2 hours'),
          v_players_per_side);
        v_matches_created := v_matches_created + 1;
      end if;
      v_pair_idx := v_pair_idx + 2;
    end loop;
    v_rounds := 1;
  end if;

  if v_league.status = 'upcoming' then
    update public.leagues set status = 'active' where id = p_league_id;
  end if;

  perform private.audit('generate_fixtures', 'league', p_league_id::TEXT,
    jsonb_build_object('matches_created', v_matches_created, 'rounds', v_rounds, 'format', v_league.format));

  return jsonb_build_object(
    'success', true,
    'matches_created', v_matches_created,
    'rounds', v_rounds,
    'format', v_league.format
  );
end;
$$;
grant execute on function public.generate_league_fixtures(UUID) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) respond_league_invite: enforce max_teams when an invite is accepted
--    (000007 capped join_league / join_league_by_code but not the accept path).
-- ---------------------------------------------------------------------------
create or replace function public.respond_league_invite(p_league_id uuid, p_team_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_inv public.league_team_invites%rowtype;
  v_league public.leagues%rowtype;
  v_count int;
begin
  if not private.is_team_admin(p_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  select * into v_inv from public.league_team_invites where league_id = p_league_id and team_id = p_team_id and status = 'pending' for update;
  if not found then perform private.fail('not_found', 404); end if;
  update public.league_team_invites set status = case when p_accept then 'accepted' else 'declined' end where id = v_inv.id;
  if p_accept then
    if not exists (select 1 from public.league_teams where league_id = p_league_id and team_id = p_team_id) then
      select * into v_league from public.leagues where id = p_league_id for update;
      select count(*) into v_count from public.league_teams where league_id = p_league_id;
      if v_count >= coalesce(v_league.max_teams, 64) then
        perform private.fail('league_full', 409);
      end if;
    end if;
    insert into public.league_teams (league_id, team_id) values (p_league_id, p_team_id) on conflict do nothing;
  end if;
end;
$$;
grant execute on function public.respond_league_invite(uuid, uuid, boolean) to authenticated;
