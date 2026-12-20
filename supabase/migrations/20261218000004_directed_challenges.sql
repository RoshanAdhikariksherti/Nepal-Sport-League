-- ============================================================================
-- NSL: DIRECTED CHALLENGES ("Challenge This Team")
-- Migration: 20261218000004_directed_challenges.sql
--
-- Adds a real "team A challenges team B" flow on top of the existing open
-- challenge -> request -> accept model:
--   * challenges.target_team_id  — the invited team (nullable; NULL = open)
--   * create_challenge          — accepts p_target_team_id (validated)
--   * list_directed_challenges() — open challenges aimed at a team I manage
--   * respond_directed_challenge(p_challenge_id, p_accept) — the invited team
--     accepts (creates the match, mirroring decide_challenge_request) or declines.
--
-- Forward-only. Existing create_challenge callers pass named args and omit
-- p_target_team_id (defaults NULL) -> unchanged behaviour.
-- ============================================================================

-- 1. Column -----------------------------------------------------------------
ALTER TABLE public.challenges
  ADD COLUMN IF NOT EXISTS target_team_id uuid
  REFERENCES public.teams(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS challenges_target_open
  ON public.challenges (target_team_id) WHERE status = 'open';

-- 2. create_challenge with optional target ----------------------------------
DROP FUNCTION IF EXISTS public.create_challenge(
  uuid, uuid, text, numeric, numeric, timestamptz, smallint, text, text, text, uuid
);

create or replace function public.create_challenge(
  p_team_id uuid, p_ground_id uuid, p_ground_name text, p_lat numeric, p_lng numeric,
  p_starts_at timestamptz, p_players_per_side smallint, p_skill text, p_notes text default null,
  p_format text default null, p_league_id uuid default null, p_target_team_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := private.require_user(true);
  v_notes text := private.v_opt_text(p_notes, 200);
  v_format text := private.v_opt_text(p_format, 40);
  t public.teams%rowtype;
  g public.grounds%rowtype;
  lg public.leagues%rowtype;
  v_name text; v_lat numeric; v_lng numeric; v_id uuid;
begin
  perform private.rate_limit('create_challenge', 20, interval '1 day');
  select * into t from public.teams where id = p_team_id and status = 'active';
  if not found or not private.is_team_admin(p_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  if p_starts_at is null or p_starts_at < now() + interval '1 hour' or p_starts_at > now() + interval '90 days' then
    perform private.fail('validation', 400);
  end if;
  if p_skill is null or p_skill not in ('beginner', 'intermediate', 'pro')
     or p_players_per_side is null or p_players_per_side not between 2 and 22 then
    perform private.fail('validation', 400);
  end if;
  if p_ground_id is not null then
    select * into g from public.grounds where id = p_ground_id and (verified or created_by = v_uid);
    if not found then perform private.fail('validation', 400); end if;
    v_name := g.name; v_lat := g.lat; v_lng := g.lng;
  else
    v_name := private.v_text(p_ground_name, 2, 80);
    if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
      perform private.fail('validation', 400);
    end if;
    v_lat := p_lat; v_lng := p_lng;
  end if;
  if p_league_id is not null then
    select * into lg from public.leagues where id = p_league_id and status in ('upcoming', 'active');
    if not found or lg.sport_id <> t.sport_id
       or not exists (select 1 from public.league_teams where league_id = p_league_id and team_id = p_team_id)
       or p_starts_at::date < lg.starts_on or p_starts_at::date > lg.ends_on then
      perform private.fail('validation', 400);
    end if;
  end if;
  -- Directed challenge validation: target must be an active team, not self, same sport.
  if p_target_team_id is not null then
    if p_target_team_id = p_team_id
       or not exists (select 1 from public.teams where id = p_target_team_id and status = 'active' and sport_id = t.sport_id) then
      perform private.fail('validation', 400);
    end if;
  end if;
  if (select count(*) from public.challenges where team_id = p_team_id and status = 'open') >= 5 then
    perform private.fail('limit_reached', 409);
  end if;
  if private.has_overlap(p_team_id, p_starts_at) then perform private.fail('time_conflict', 409); end if;
  insert into public.challenges (team_id, created_by, sport_id, ground_id, ground_name, lat, lng, starts_at,
                                 players_per_side, skill, notes, format, league_id, target_team_id)
  values (p_team_id, v_uid, t.sport_id, p_ground_id, v_name, round(v_lat, 5), round(v_lng, 5), p_starts_at,
          p_players_per_side, p_skill, v_notes, v_format, p_league_id, p_target_team_id)
  returning id into v_id;
  if p_target_team_id is not null then
    perform private.notify_team_admins(p_target_team_id, 'challenge_received', 'You were challenged',
                                       t.name || ' challenged your team to a match.',
                                       jsonb_build_object('challenge_id', v_id, 'target_team_id', p_target_team_id));
  end if;
  return v_id;
end;
$$;

GRANT EXECUTE ON FUNCTION public.create_challenge(
  uuid, uuid, text, numeric, numeric, timestamptz, smallint, text, text, text, uuid, uuid
) TO authenticated;

-- 3. List open challenges aimed at teams I manage ---------------------------
create or replace function public.list_directed_challenges()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
begin
  return jsonb_build_object(
    'challenges', coalesce((
      select jsonb_agg(row_to_json(x)::jsonb order by x.starts_at)
      from (
        select c.id, c.sport_id, c.ground_name, c.lat, c.lng, c.starts_at,
               c.players_per_side, c.skill, c.format, c.notes,
               h.name as host_team_name, h.id as host_team_id,
               tt.name as target_team_name
        from public.challenges c
        join public.teams h on h.id = c.team_id
        join public.teams tt on tt.id = c.target_team_id
        where c.status = 'open'
          and c.starts_at > now()
          and exists (
            select 1 from public.team_members tm
            where tm.team_id = c.target_team_id and tm.user_id = v_uid
              and tm.role in ('admin', 'captain')
          )
        limit 50
      ) x
    ), '[]'::jsonb)
  );
end;
$$;

GRANT EXECUTE ON FUNCTION public.list_directed_challenges() TO authenticated;

-- 4. Target team accepts / declines a directed challenge --------------------
create or replace function public.respond_directed_challenge(p_challenge_id uuid, p_accept boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  c public.challenges%rowtype;
  v_match uuid;
  v_req uuid;
begin
  select * into c from public.challenges where id = p_challenge_id for update;
  if not found or c.target_team_id is null or c.status <> 'open' then
    perform private.fail('not_found', 404);
  end if;
  -- only the invited team's admins may respond
  if not private.is_team_admin(c.target_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  if c.starts_at < now() + interval '30 minutes' then perform private.fail('invalid_state', 409); end if;

  if not p_accept then
    -- release the direction so the challenge is open to others again
    update public.challenges set target_team_id = null where id = c.id;
    perform private.notify_team_admins(c.team_id, 'challenge_declined', 'Challenge declined',
                                       'The invited team declined your challenge.',
                                       jsonb_build_object('challenge_id', c.id));
    return null;
  end if;

  if not exists (select 1 from public.teams where id = c.target_team_id and status = 'active')
     or private.has_overlap(c.team_id, c.starts_at)
     or private.has_overlap(c.target_team_id, c.starts_at) then
    perform private.fail('time_conflict', 409);
  end if;

  -- mirror decide_challenge_request match creation
  insert into public.matches (challenge_id, sport_id, team_a, team_b, ground_name, starts_at, players_per_side)
  values (c.id, c.sport_id, c.team_id, c.target_team_id, c.ground_name, c.starts_at, c.players_per_side)
  returning id into v_match;
  insert into public.conversations (kind, match_id) values ('match', v_match);
  perform private.sync_match_conv(v_match);

  insert into public.match_players (match_id, user_id, team_id, source, position)
  select v_match, x.user_id, x.team_id, 'team', x.position
    from (select tm.user_id, tm.team_id, tm.position,
                 row_number() over (partition by tm.team_id order by
                   case tm.role when 'captain' then 0 when 'vice_captain' then 1 else 2 end, tm.joined_at, tm.user_id) rn
            from public.team_members tm
            join public.profiles p on p.id = tm.user_id and p.status = 'active'
           where tm.team_id in (c.team_id, c.target_team_id)) x
   where x.rn <= c.players_per_side;

  -- record an accepted request for auditability + link it
  insert into public.challenge_requests (challenge_id, team_id, requested_by, status, decided_at)
  values (c.id, c.target_team_id, v_uid, 'accepted', now())
  returning id into v_req;
  update public.challenges set status = 'confirmed', accepted_request_id = v_req where id = c.id;

  perform private.notify_team_admins(c.team_id, 'match_confirmed', 'Challenge accepted',
                                     'The invited team accepted your challenge. Chat with the other captain.',
                                     jsonb_build_object('match_id', v_match));
  perform private.notify_team_admins(c.target_team_id, 'match_confirmed', 'Match confirmed',
                                     'You accepted the challenge. Chat with the other captain.',
                                     jsonb_build_object('match_id', v_match));
  perform private.audit('match_create', 'match', v_match::text);
  return v_match;
end;
$$;

GRANT EXECUTE ON FUNCTION public.respond_directed_challenge(uuid, boolean) TO authenticated;
