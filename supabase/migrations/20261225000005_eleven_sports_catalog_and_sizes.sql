-- =====================================================================
-- NSL Batch 1 (P1-09): 11 Main Sports Categories & Sport-Specific Sizes
--
-- Preserves existing 5 seeded sports untouched (never deletes or rewrites
-- existing foreign keys or historical rows):
--   1 = Cricket     (min 5, max 15, default 11)
--   2 = Futsal      (min 3, max 8,  default 5)
--   3 = Football    (min 5, max 15, default 11)
--   4 = Basketball  (min 3, max 8,  default 5)
--   5 = Volleyball  (min 3, max 12, default 6)
--
-- Idempotently adds the 6 missing launch categories (safely reconciling
-- ID 6 as Badminton):
--   6  = Badminton    (min 1, max 4,  default 2)
--   7  = Athletics    (min 1, max 20, default 1)
--   8  = Table Tennis (min 1, max 4,  default 2)
--   9  = Tennis       (min 1, max 4,  default 2)
--   10 = Esports      (min 1, max 10, default 5)
--   11 = Other Sports (min 1, max 25, default 5)
--
-- Also:
--   - Widens teams.team_size, challenges.players_per_side, and
--     matches.players_per_side CHECK constraints to 1..30 so 1-player
--     singles/individual sports and larger squads work without DB errors.
--   - Updates public.generate_league_fixtures(UUID) (preserving the exact
--     1-arg signature, organizer permission widen, round-robin + bracket
--     logic, and JSONB return shape from 20261224000002) to read
--     default_team_size dynamically from public.sports.
-- =====================================================================

BEGIN;

-- 0. Widen sports.max_team_size CHECK constraint (narrowed to 1..15 in 20261021000012)
--    back to 1..30 so Athletics (20) and Other Sports (25) can be seeded.
ALTER TABLE public.sports DROP CONSTRAINT IF EXISTS sports_max_team_size_check;
ALTER TABLE public.sports
  ADD CONSTRAINT sports_max_team_size_check CHECK (max_team_size BETWEEN 1 AND 30);

-- 1. Idempotently seed the 6 missing main sports without touching IDs 1..5
INSERT INTO public.sports (id, slug, name, min_team_size, max_team_size, default_team_size)
VALUES
  (6,  'badminton',    'Badminton',    1, 4,  2),
  (7,  'athletics',    'Athletics',    1, 20, 1),
  (8,  'table_tennis', 'Table Tennis', 1, 4,  2),
  (9,  'tennis',       'Tennis',       1, 4,  2),
  (10, 'esports',      'Esports',      1, 10, 5),
  (11, 'other_sports', 'Other Sports', 1, 25, 5)
ON CONFLICT (id) DO NOTHING;

-- 2. Widen CHECK constraints to allow sport-specific sizes (1..30)
ALTER TABLE public.teams DROP CONSTRAINT IF EXISTS teams_team_size_check;
ALTER TABLE public.teams
  ADD CONSTRAINT teams_team_size_check CHECK (team_size BETWEEN 1 AND 30);

ALTER TABLE public.challenges DROP CONSTRAINT IF EXISTS challenges_players_per_side_check;
ALTER TABLE public.challenges
  ADD CONSTRAINT challenges_players_per_side_check CHECK (players_per_side BETWEEN 1 AND 30);

ALTER TABLE public.matches DROP CONSTRAINT IF EXISTS matches_players_per_side_check;
ALTER TABLE public.matches
  ADD CONSTRAINT matches_players_per_side_check CHECK (players_per_side BETWEEN 1 AND 30);

-- 3. Dynamic sport default_team_size in generate_league_fixtures(UUID)
--    Preserves verbatim organizer permission widen, guards, bracket logic,
--    audit trail, and JSONB return shape from 20261224000002.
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

  -- Read default_team_size dynamically from public.sports (supports all 11+ sports).
  SELECT coalesce(s.default_team_size, 5)
    INTO v_players_per_side
    FROM public.sports s
   WHERE s.id = v_league.sport_id;
  v_players_per_side := greatest(1, least(coalesce(v_players_per_side, 5), 30));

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

NOTIFY pgrst, 'reload schema';

COMMIT;
