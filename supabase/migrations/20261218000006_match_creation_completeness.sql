-- ============================================================================
-- NSL: MATCH-CREATION COMPLETENESS (lat/lng/format/league_id)
-- Migration: 20261218000005_match_creation_completeness.sql
--
-- The matches table has lat/lng/format/league_id columns (added in
-- 20261020000010), but the two challenge->match functions insert a match
-- WITHOUT them, so every match created from a challenge gets NULL coords/format/
-- league. That silently breaks the match map/distance, the format label, and the
-- league association on matchdetailsscreen / livescorescreen / fixtures.
--
-- This forward-only migration redefines both functions to copy those fields from
-- the source challenge row. Same signatures -> CREATE OR REPLACE preserves grants.
-- ============================================================================

-- 1. decide_challenge_request (host accepts a request) ------------------------
create or replace function public.decide_challenge_request(p_request_id uuid, p_accept boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  r public.challenge_requests%rowtype;
  c public.challenges%rowtype;
  v_match uuid;
begin
  select * into r from public.challenge_requests where id = p_request_id;
  if not found then perform private.fail('not_found', 404); end if;
  -- lock order: challenge first, then request (same everywhere -> no deadlocks)
  select * into c from public.challenges where id = r.challenge_id for update;
  if not private.is_team_admin(c.team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  select * into r from public.challenge_requests where id = p_request_id for update;
  if r.status <> 'pending' or c.status <> 'open' then perform private.fail('invalid_state', 409); end if;

  if not p_accept then
    update public.challenge_requests set status = 'declined', decided_at = now() where id = r.id;
    perform private.notify_team_admins(r.team_id, 'request_declined', 'Request declined',
                                       'Your match request was declined.', jsonb_build_object('challenge_id', c.id));
    return null;
  end if;

  if c.starts_at < now() + interval '30 minutes' then perform private.fail('invalid_state', 409); end if;
  if not exists (select 1 from public.teams where id = r.team_id and status = 'active')
     or private.has_overlap(c.team_id, c.starts_at) or private.has_overlap(r.team_id, c.starts_at) then
    perform private.fail('time_conflict', 409);
  end if;

  insert into public.matches (challenge_id, sport_id, team_a, team_b, ground_name, lat, lng, format, league_id, starts_at, players_per_side)
  values (c.id, c.sport_id, c.team_id, r.team_id, c.ground_name, c.lat, c.lng, c.format, c.league_id, c.starts_at, c.players_per_side)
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
           where tm.team_id in (c.team_id, r.team_id)) x
   where x.rn <= c.players_per_side;

  update public.challenges set status = 'confirmed', accepted_request_id = r.id where id = c.id;
  update public.challenge_requests set status = 'accepted', decided_at = now() where id = r.id;
  for r in update public.challenge_requests set status = 'declined', decided_at = now()
            where challenge_id = c.id and status = 'pending' returning team_id loop
    perform private.notify_team_admins(r.team_id, 'request_declined', 'Request declined',
                                       'The challenge was taken by another team.', jsonb_build_object('challenge_id', c.id));
  end loop;
  select * into r from public.challenge_requests where id = p_request_id;
  perform private.notify_team_admins(r.team_id, 'match_confirmed', 'Match confirmed',
                                     'Your request was accepted. Chat with the other captain.', jsonb_build_object('match_id', v_match));
  perform private.audit('match_create', 'match', v_match::text);
  return v_match;
end;
$$;

-- 2. respond_directed_challenge (invited team accepts a directed challenge) ---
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
  if not private.is_team_admin(c.target_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  if c.starts_at < now() + interval '30 minutes' then perform private.fail('invalid_state', 409); end if;

  if not p_accept then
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

  insert into public.matches (challenge_id, sport_id, team_a, team_b, ground_name, lat, lng, format, league_id, starts_at, players_per_side)
  values (c.id, c.sport_id, c.team_id, c.target_team_id, c.ground_name, c.lat, c.lng, c.format, c.league_id, c.starts_at, c.players_per_side)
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
