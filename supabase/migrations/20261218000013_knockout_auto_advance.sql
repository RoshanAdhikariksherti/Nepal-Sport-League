-- Auto-advance knockout bracket: when a match result is confirmed for a
-- knockout/cup tournament, create the next-round match once both participants
-- are determined. This makes the bracket fully dynamic without manual intervention.
--
-- Forward-only, idempotent (ON CONFLICT DO NOTHING), SECURITY DEFINER.

-- ---------------------------------------------------------------------------
-- 1) Helper: advance_knockout_round
--    Called when a confirmed result comes in. Finds the paired match in the
--    same round and, if both have winners, creates the next-round fixture.
-- ---------------------------------------------------------------------------
create or replace function private.advance_knockout_round(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_match      public.matches%rowtype;
  v_league     public.leagues%rowtype;
  v_result     public.match_results%rowtype;
  v_winner_id  uuid;
  v_loser_id   uuid;
  v_adjacent   public.matches%rowtype;
  v_adj_result public.match_results%rowtype;
  v_adj_winner uuid;
  v_next_start timestamptz;
  v_round_size int;
  v_bracket_pos int;
  v_next_round_matches int;
  v_ground_name text;
  v_glat numeric;
  v_glng numeric;
begin
  -- Load the match
  select * into v_match from public.matches where id = p_match_id;
  if not found or v_match.league_id is null then return; end if;

  -- Only for knockout/cup tournaments
  select * into v_league from public.leagues where id = v_match.league_id;
  if not found or v_league.format not in ('knockout', 'cup') then return; end if;

  -- Only if result is confirmed
  select * into v_result from public.match_results where match_id = p_match_id and status = 'confirmed';
  if not found then return; end if;

  -- Determine winner team_id
  if v_result.winner = 'team_a' then
    v_winner_id := v_match.team_a;
    v_loser_id  := v_match.team_b;
  elsif v_result.winner = 'team_b' then
    v_winner_id := v_match.team_b;
    v_loser_id  := v_match.team_a;
  else
    return; -- draw/no_result: skip (shouldn't happen in knockout but guard)
  end if;

  -- Find all matches in the same round (same starts_at date grouping)
  -- Knockout matches are created in pairs; find the adjacent match that feeds
  -- into the same next-round slot.
  -- Strategy: count matches in this league ordered by starts_at.
  -- The adjacent match is the one that, together with this match, produces one next-round slot.

  -- Get all matches in this league ordered by starts_at
  select count(*) into v_round_size from public.matches where league_id = v_match.league_id;

  -- Find position of this match in the ordered list
  select count(*) into v_bracket_pos
    from public.matches
   where league_id = v_match.league_id
     and (starts_at, id) < (v_match.starts_at, v_match.id);

  -- Adjacent match: if at even position (0-based), adjacent is +1; if odd, adjacent is -1
  -- They are paired: (0,1), (2,3), (4,5), ...
  if v_bracket_pos % 2 = 0 then
    -- Adjacent is the next one
    select * into v_adjacent
      from public.matches
     where league_id = v_match.league_id
     order by starts_at, id
     offset v_bracket_pos + 1 limit 1;
  else
    -- Adjacent is the previous one
    select * into v_adjacent
      from public.matches
     where league_id = v_match.league_id
     order by starts_at, id
     offset v_bracket_pos - 1 limit 1;
  end if;

  if not found then return; end if;

  -- Check if adjacent match also has a confirmed result
  select * into v_adj_result from public.match_results where match_id = v_adjacent.id and status = 'confirmed';
  if not found then return; end if;

  -- Determine adjacent winner
  if v_adj_result.winner = 'team_a' then
    v_adj_winner := v_adjacent.team_a;
  elsif v_adj_result.winner = 'team_b' then
    v_adj_winner := v_adjacent.team_b;
  else
    return;
  end if;

  -- Both winners known — create the next-round match.
  -- Resolve ground from league config.
  if v_league.ground_id is not null then
    select g.name, g.lat, g.lng into v_ground_name, v_glat, v_glng
      from public.grounds g where g.id = v_league.ground_id;
  end if;
  v_ground_name := coalesce(v_ground_name, v_league.name || ' Ground', 'League Ground');

  -- Next match starts 2 days after the later of the two current matches
  v_next_start := greatest(v_match.starts_at, v_adjacent.starts_at) + interval '2 days';
  -- Normalize to 15:00 Asia/Kathmandu
  v_next_start := (v_next_start::date::text || ' 15:00:00')::timestamp at time zone 'Asia/Kathmandu';

  -- Create the fixture (idempotent via unique constraint on league+teams)
  perform private.create_league_fixture_match(
    v_league.id, v_league.sport_id, v_winner_id, v_adj_winner,
    v_ground_name, v_glat, v_glng, v_league.format,
    v_next_start,
    case v_league.sport_id
      when 1 then 11 when 2 then 5 when 3 then 11 when 4 then 5
      when 5 then 6 when 6 then 2 else 7
    end::smallint
  );
end;
$$;

revoke all on function private.advance_knockout_round(uuid) from public;
grant execute on function private.advance_knockout_round(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 2) Trigger on match_results: fire when status changes to 'confirmed'
-- ---------------------------------------------------------------------------
create or replace function private.trigger_knockout_advance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'confirmed' and (old.status is null or old.status <> 'confirmed') then
    perform private.advance_knockout_round(new.match_id);
  end if;
  return new;
end;
$$;

-- Attach to match_results (AFTER UPDATE + AFTER INSERT for completeness)
drop trigger if exists knockout_advance_on_confirm on public.match_results;
create trigger knockout_advance_on_confirm
  after insert or update of status on public.match_results
  for each row
  execute function private.trigger_knockout_advance();
