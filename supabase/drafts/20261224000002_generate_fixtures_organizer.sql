-- =====================================================================
-- NSL DRAFT (NOT APPLIED — deployment requires explicit user approval):
-- generate_league_fixtures() organizer permission widen.
--
-- Current effective definition (20261218000011) requires
-- private.require_admin(), so the tournament CREATOR (leagues.created_by)
-- cannot generate their own fixtures — only platform admins can, while the
-- Details screen shows the organizer "Connect Participating Teams" tools.
--
-- This draft copies the effective 20261218000011 definition verbatim and
-- replaces the permission gate with: platform admin OR league creator.
-- Forward-only: CREATE OR REPLACE on the same function, no table changes.
-- =====================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.generate_league_fixtures(p_league_id UUID)
returns JSONB
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid UUID := private.require_user(true);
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
  -- CHANGED vs 20261218000011: platform admin OR the tournament creator.
  -- (was: v_uid UUID := private.require_admin();)
  if not (private.is_platform_admin() or v_uid = (
    select created_by from public.leagues where id = p_league_id
  )) then
    perform private.fail('forbidden', 403);
  end if;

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
REVOKE ALL ON FUNCTION public.generate_league_fixtures(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_league_fixtures(UUID) TO authenticated;

COMMIT;
