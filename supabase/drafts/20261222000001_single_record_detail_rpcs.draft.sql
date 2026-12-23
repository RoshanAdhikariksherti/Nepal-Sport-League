-- ============================================================================
-- DRAFT — NOT APPLIED. DO NOT deploy without review + explicit approval.
-- Placed under supabase/drafts/ (NOT supabase/migrations/) so that
-- `supabase db push` never applies it, and it is excluded from the migration
-- ledger. To apply deliberately after review:
--   supabase db query --remote --yes --file supabase/drafts/<this>.sql
-- then insert ONLY this version's row into supabase_migrations.schema_migrations
-- (do NOT run the full sync_schema_migrations.sql — the hosted history is
-- out-of-order; see PROJECT_STATUS.md §6).
--
-- Purpose (perf H2 / H3): replace whole-table / multi-hundred-row reads with a
-- single-record, viewer-aware RPC so the two hottest detail screens issue ONE
-- round-trip instead of (getUser + 2×list_my_matches up to 100 rows) and
-- (list_leagues of ALL leagues + select('*')).
--
-- VERIFY BEFORE DEPLOY against the live schema:
--   * private.in_match(uuid) and private.is_platform_admin() signatures exist.
--   * leagues.invite_code column exists (added post-20261020000010).
--   * match_results columns a_primary/b_primary/winner/status names.
--   * match_players / lineup shape used by the screens is unchanged.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- H2: public.get_match_detail — single match, viewer-aware.
-- ---------------------------------------------------------------------------
create or replace function public.get_match_detail(p_match_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid        uuid := auth.uid();
  v_my_team_id uuid;
  v_is_admin   boolean := false;
  v_row        jsonb;
begin
  if v_uid is null then
    raise exception 'unauthenticated' using errcode = '42501';
  end if;

  -- RLS-equivalent guard: only participants (or platform admins) may read.
  if not (private.in_match(p_match_id) or private.is_platform_admin()) then
    return null;
  end if;

  select jsonb_build_object(
    'match_id',      m.id,
    'status',        m.status,
    'starts_at',     m.starts_at,
    'ground_name',   m.ground_name,
    'ground_id',     c.ground_id,
    'ground_lat',    coalesce(m.lat, c.lat),
    'ground_lng',    coalesce(m.lng, c.lng),
    'format',        m.format,
    'team_a_id',     m.team_a,
    'team_b_id',     m.team_b,
    'team_a_name',   ta.name,
    'team_b_name',   tb.name,
    'my_score',      case when r.status = 'confirmed' then r.a_primary end,
    'opponent_score',case when r.status = 'confirmed' then r.b_primary end,
    'result',        case
                       when r.status = 'confirmed' and r.winner = 'draw'      then 'draw'
                       when r.status = 'confirmed' and r.winner = 'no_result' then 'no_result'
                       else null
                     end,
    'result_status', r.status,
    'cancel_reason', m.cancel_reason,
    'league_id',     m.league_id
  )
  into v_row
  from public.matches m
  join public.challenges c  on c.id = m.challenge_id
  join public.teams ta      on ta.id = m.team_a
  join public.teams tb      on tb.id = m.team_b
  left join public.match_results r on r.match_id = m.id
  where m.id = p_match_id;

  if v_row is null then
    return null;
  end if;

  -- Which side is "mine": the caller's membership among the two teams.
  select tm.team_id into v_my_team_id
  from public.team_members tm
  where tm.user_id = v_uid
    and tm.team_id in ((v_row->>'team_a_id')::uuid, (v_row->>'team_b_id')::uuid)
  limit 1;

  select bool_or(tm.role in ('admin','captain','vice_captain')) into v_is_admin
  from public.team_members tm
  where tm.user_id = v_uid
    and tm.team_id in ((v_row->>'team_a_id')::uuid, (v_row->>'team_b_id')::uuid);

  return v_row || jsonb_build_object(
    'is_captain_or_admin', coalesce(v_is_admin, false),
    'my_team_id',          v_my_team_id,
    'my_team_name',        case
                             when v_my_team_id = (v_row->>'team_a_id')::uuid then v_row->>'team_a_name'
                             when v_my_team_id = (v_row->>'team_b_id')::uuid then v_row->>'team_b_name'
                             else v_row->>'team_a_name'
                           end,
    'opponent_name',       case
                             when v_my_team_id = (v_row->>'team_a_id')::uuid then v_row->>'team_b_name'
                             when v_my_team_id = (v_row->>'team_b_id')::uuid then v_row->>'team_a_name'
                             else v_row->>'team_b_name'
                           end
  );
end;
$$;

revoke all on function public.get_match_detail(uuid) from public, anon, authenticated;
grant execute on function public.get_match_detail(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- H3: public.get_league_detail — single league, viewer-aware.
-- ---------------------------------------------------------------------------
create or replace function public.get_league_detail(p_league_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_joined  boolean := false;
  v_row     jsonb;
begin
  select jsonb_build_object(
    'id',           l.id,
    'name',         l.name,
    'sport_id',     l.sport_id,
    'description',  l.description,
    'starts_on',    l.starts_on,
    'ends_on',      l.ends_on,
    'status',       l.status,
    'invite_code',  l.invite_code,
    'teams_count',  (select count(*)::int from public.league_teams lt where lt.league_id = l.id)
  )
  into v_row
  from public.leagues l
  where l.id = p_league_id;

  if v_row is null then
    return null;
  end if;

  if v_uid is not null then
    select exists (
      select 1
      from public.league_teams lt
      join public.team_members tm on tm.team_id = lt.team_id and tm.user_id = v_uid
      where lt.league_id = p_league_id
    ) into v_joined;
  end if;

  return v_row || jsonb_build_object('my_team_joined', v_joined);
end;
$$;

revoke all on function public.get_league_detail(uuid) from public, anon, authenticated;
grant execute on function public.get_league_detail(uuid) to authenticated;

-- ============================================================================
-- CLIENT WIRING (to do AFTER this RPC is reviewed + deployed — NOT done now):
--   * matchdetailsscreen: replace [getUser + 2×list_my_matches + matches.select]
--     with a single `supabase.rpc('get_match_detail', { p_match_id })`; keep the
--     existing get_match_lineup + get_match_time_proposals calls.
--   * tournamentdetailsscreen: replace [list_leagues + leagues.select('*') +
--     getUser] with `supabase.rpc('get_league_detail', { p_league_id })`.
-- Until deployed, the current cachedRpc() reads (H4) already bound the cost.
-- ============================================================================
