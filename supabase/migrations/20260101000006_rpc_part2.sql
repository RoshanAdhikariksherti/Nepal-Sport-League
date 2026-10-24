-- =====================================================================
-- NSL - 0006 RPC: challenges, matches, results, ratings
-- =====================================================================

-- ---------- stats application (only called from locked, state-checked RPCs) ----------
create or replace function private.apply_result(p_match uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare m public.matches%rowtype; r public.match_results%rowtype;
begin
  select * into m from public.matches where id = p_match for update;
  select * into r from public.match_results where match_id = p_match;
  if m.status = 'completed' or r.winner = 'no_result' then
    update public.matches set status = 'completed', completed_at = coalesce(completed_at, now()) where id = p_match;
    return;
  end if;
  update public.matches set status = 'completed', completed_at = now() where id = p_match;

  update public.team_stats set played = played + 1,
    won  = won  + (case when r.winner = 'team_a' then 1 else 0 end),
    lost = lost + (case when r.winner = 'team_b' then 1 else 0 end),
    draw = draw + (case when r.winner = 'draw'   then 1 else 0 end)
   where team_id = m.team_a;
  update public.team_stats set played = played + 1,
    won  = won  + (case when r.winner = 'team_b' then 1 else 0 end),
    lost = lost + (case when r.winner = 'team_a' then 1 else 0 end),
    draw = draw + (case when r.winner = 'draw'   then 1 else 0 end)
   where team_id = m.team_b;

  update public.player_stats ps set
    matches_played = ps.matches_played + 1,
    wins   = ps.wins   + (case when (r.winner = 'team_a' and mp.team_id = m.team_a) or (r.winner = 'team_b' and mp.team_id = m.team_b) then 1 else 0 end),
    losses = ps.losses + (case when (r.winner = 'team_a' and mp.team_id = m.team_b) or (r.winner = 'team_b' and mp.team_id = m.team_a) then 1 else 0 end),
    draws  = ps.draws  + (case when r.winner = 'draw' then 1 else 0 end)
   from public.match_players mp
   where mp.match_id = p_match and ps.user_id = mp.user_id;

  insert into public.notifications (user_id, kind, title, body, data)
  select distinct mp.user_id, 'match_completed', 'Match completed', 'You can now rate players and the opponent.',
         jsonb_build_object('match_id', p_match)
    from public.match_players mp where mp.match_id = p_match
     and exists (select 1 from public.profiles p where p.id = mp.user_id and p.status = 'active');
end;
$$;

-- ---------------------------------------------------------------------
-- Challenges
-- ---------------------------------------------------------------------
create or replace function public.create_challenge(
  p_team_id uuid, p_ground_id uuid, p_ground_name text, p_lat numeric, p_lng numeric,
  p_starts_at timestamptz, p_players_per_side smallint, p_skill text, p_notes text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := private.require_user(true);
  v_notes text := private.v_opt_text(p_notes, 200);
  t public.teams%rowtype;
  g public.grounds%rowtype;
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
  if (select count(*) from public.challenges where team_id = p_team_id and status = 'open') >= 5 then
    perform private.fail('limit_reached', 409);
  end if;
  if private.has_overlap(p_team_id, p_starts_at) then perform private.fail('time_conflict', 409); end if;
  insert into public.challenges (team_id, created_by, sport_id, ground_id, ground_name, lat, lng, starts_at,
                                 players_per_side, skill, notes)
  values (p_team_id, v_uid, t.sport_id, p_ground_id, v_name, round(v_lat, 5), round(v_lng, 5), p_starts_at,
          p_players_per_side, p_skill, v_notes)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.cancel_challenge(p_challenge_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(true); c public.challenges%rowtype; r record;
begin
  select * into c from public.challenges where id = p_challenge_id for update;
  if not found or not private.is_team_admin(c.team_id, v_uid) then perform private.fail('not_found', 404); end if;
  if c.status <> 'open' then perform private.fail('invalid_state', 409); end if;
  update public.challenges set status = 'cancelled' where id = c.id;
  for r in update public.challenge_requests set status = 'declined', decided_at = now()
            where challenge_id = c.id and status = 'pending' returning team_id loop
    perform private.notify_team_admins(r.team_id, 'challenge_cancelled', 'Challenge cancelled',
                                       'A challenge you requested was cancelled.', jsonb_build_object('challenge_id', c.id));
  end loop;
end;
$$;

create or replace function public.request_challenge(p_challenge_id uuid, p_team_id uuid, p_message text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_msg text := private.v_opt_text(p_message, 200);
  c public.challenges%rowtype; t public.teams%rowtype; v_id uuid;
begin
  perform private.rate_limit('challenge_request', 30, interval '1 day');
  if not private.is_team_admin(p_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  select * into t from public.teams where id = p_team_id and status = 'active';
  if not found then perform private.fail('not_found', 404); end if;
  select * into c from public.challenges where id = p_challenge_id and status = 'open' for share;
  if not found or c.starts_at < now() + interval '30 minutes' then perform private.fail('not_found', 404); end if;
  if c.team_id = p_team_id or c.sport_id <> t.sport_id then perform private.fail('validation', 400); end if;
  if private.is_blocked_between(v_uid, c.created_by) then perform private.fail('not_found', 404); end if;
  if private.has_overlap(p_team_id, c.starts_at) then perform private.fail('time_conflict', 409); end if;
  begin
    insert into public.challenge_requests (challenge_id, team_id, requested_by, message)
    values (c.id, p_team_id, v_uid, v_msg) returning id into v_id;
  exception when unique_violation then
    perform private.fail('already_requested', 409);
  end;
  perform private.notify_team_admins(c.team_id, 'challenge_request', 'New match request',
                                     t.name || ' wants to play your challenge.',
                                     jsonb_build_object('challenge_id', c.id, 'request_id', v_id));
  return v_id;
end;
$$;

create or replace function public.withdraw_challenge_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(); r public.challenge_requests%rowtype;
begin
  select * into r from public.challenge_requests where id = p_request_id for update;
  if not found or not private.is_team_admin(r.team_id, v_uid) then perform private.fail('not_found', 404); end if;
  if r.status <> 'pending' then perform private.fail('invalid_state', 409); end if;
  update public.challenge_requests set status = 'withdrawn', decided_at = now() where id = r.id;
end;
$$;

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

  insert into public.matches (challenge_id, sport_id, team_a, team_b, ground_name, starts_at, players_per_side)
  values (c.id, c.sport_id, c.team_id, r.team_id, c.ground_name, c.starts_at, c.players_per_side)
  returning id into v_match;
  insert into public.conversations (kind, match_id) values ('match', v_match);
  perform private.sync_match_conv(v_match);

  -- seed lineups: captain, vice, then earliest members, up to players_per_side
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

-- ---------------------------------------------------------------------
-- Matches
-- ---------------------------------------------------------------------
create or replace function public.set_match_lineup(p_match_id uuid, p_user_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  m public.matches%rowtype; v_team uuid; v_ids uuid[]; v_spot int;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform private.fail('not_found', 404); end if;
  v_team := private.admin_team_in_match(p_match_id, v_uid);
  if v_team is null then perform private.fail('forbidden', 403); end if;
  if m.status <> 'scheduled' or m.starts_at <= now() then perform private.fail('invalid_state', 409); end if;
  select coalesce(array_agg(distinct u), '{}') into v_ids from unnest(coalesce(p_user_ids, '{}')) u where u is not null;
  select count(*) into v_spot from public.match_players where match_id = p_match_id and team_id = v_team and source = 'spot';
  if cardinality(v_ids) + v_spot > m.players_per_side then perform private.fail('validation', 400); end if;
  if exists (select 1 from unnest(v_ids) u where not private.is_team_member(v_team, u)) then
    perform private.fail('validation', 400);
  end if;
  delete from public.match_players where match_id = p_match_id and team_id = v_team and source = 'team';
  insert into public.match_players (match_id, user_id, team_id, source, position)
  select p_match_id, u, v_team, 'team', tm.position
    from unnest(v_ids) u join public.team_members tm on tm.team_id = v_team and tm.user_id = u
  on conflict do nothing;
end;
$$;

create or replace function private.late_penalty(p_match uuid, p_team uuid, p_user uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user is null then
    update public.player_stats set late_cancels = late_cancels + 1
     where user_id in (select user_id from public.match_players where match_id = p_match and team_id = p_team);
    update public.team_stats set late_cancels = late_cancels + 1 where team_id = p_team;
  else
    update public.player_stats set late_cancels = late_cancels + 1 where user_id = p_user;
  end if;
end;
$$;

create or replace function public.cancel_match(p_match_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_reason text := private.v_opt_text(p_reason, 200);
  m public.matches%rowtype; v_team uuid; v_other uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform private.fail('not_found', 404); end if;
  v_team := private.admin_team_in_match(p_match_id, v_uid);
  if v_team is null then perform private.fail('forbidden', 403); end if;
  if m.status <> 'scheduled' then perform private.fail('invalid_state', 409); end if;
  if m.starts_at - now() < interval '6 hours' then perform private.late_penalty(m.id, v_team); end if;
  update public.matches set status = 'cancelled', cancelled_by = v_uid, cancel_reason = v_reason where id = m.id;
  update public.spot_posts set status = 'closed' where match_id = m.id and status = 'open';
  update public.match_time_proposals set status = 'withdrawn' where match_id = m.id and status = 'pending';
  v_other := case when v_team = m.team_a then m.team_b else m.team_a end;
  perform private.notify_team_admins(v_other, 'match_cancelled', 'Match cancelled', 'The other team cancelled the match.',
                                     jsonb_build_object('match_id', m.id));
  insert into public.notifications (user_id, kind, title, body, data)
  select mp.user_id, 'match_cancelled', 'Match cancelled', 'Your match was cancelled.', jsonb_build_object('match_id', m.id)
    from public.match_players mp
   where mp.match_id = m.id and mp.user_id <> v_uid
     and not exists (select 1 from public.team_members tm where tm.user_id = mp.user_id and tm.team_id in (m.team_a, m.team_b)
                       and tm.role in ('captain', 'vice_captain'));
  perform private.audit('match_cancel', 'match', m.id::text);
end;
$$;

create or replace function public.leave_match(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(); m public.matches%rowtype; mp public.match_players%rowtype;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform private.fail('not_found', 404); end if;
  select * into mp from public.match_players where match_id = p_match_id and user_id = v_uid;
  if not found then perform private.fail('not_found', 404); end if;
  if m.status <> 'scheduled' or m.starts_at <= now() then perform private.fail('invalid_state', 409); end if;
  if m.starts_at - now() < interval '6 hours' then perform private.late_penalty(m.id, mp.team_id, v_uid); end if;
  delete from public.match_players where match_id = p_match_id and user_id = v_uid;
  perform private.notify_team_admins(mp.team_id, 'player_left', 'Player left the match', 'A player dropped out of your match.',
                                     jsonb_build_object('match_id', m.id));
end;
$$;

create or replace function public.propose_match_time(p_match_id uuid, p_starts_at timestamptz, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_note text := private.v_opt_text(p_note, 200);
  m public.matches%rowtype; v_team uuid; v_id uuid; v_other uuid;
begin
  perform private.rate_limit('propose_time', 20, interval '1 day');
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform private.fail('not_found', 404); end if;
  v_team := private.admin_team_in_match(p_match_id, v_uid);
  if v_team is null then perform private.fail('forbidden', 403); end if;
  if m.status <> 'scheduled' or m.starts_at <= now() then perform private.fail('invalid_state', 409); end if;
  if p_starts_at is null or p_starts_at < now() + interval '1 hour' or p_starts_at > now() + interval '90 days' then
    perform private.fail('validation', 400);
  end if;
  v_other := case when v_team = m.team_a then m.team_b else m.team_a end;
  if private.has_overlap(v_team, p_starts_at, m.id) or private.has_overlap(v_other, p_starts_at, m.id) then
    perform private.fail('time_conflict', 409);
  end if;
  update public.match_time_proposals set status = 'withdrawn' where match_id = m.id and status = 'pending';
  insert into public.match_time_proposals (match_id, proposed_by, proposed_by_team, starts_at, note)
  values (m.id, v_uid, v_team, p_starts_at, v_note) returning id into v_id;
  perform private.notify_team_admins(v_other, 'time_proposal', 'New time proposed', 'The other team proposed a new match time.',
                                     jsonb_build_object('match_id', m.id, 'proposal_id', v_id));
  return v_id;
end;
$$;

create or replace function public.respond_match_time(p_proposal_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  pr public.match_time_proposals%rowtype; m public.matches%rowtype; v_team uuid;
begin
  select * into pr from public.match_time_proposals where id = p_proposal_id;
  if not found then perform private.fail('not_found', 404); end if;
  select * into m from public.matches where id = pr.match_id for update;
  select * into pr from public.match_time_proposals where id = p_proposal_id for update;
  v_team := private.admin_team_in_match(m.id, v_uid);
  if v_team is null or v_team = pr.proposed_by_team then perform private.fail('forbidden', 403); end if;
  if pr.status <> 'pending' or m.status <> 'scheduled' then perform private.fail('invalid_state', 409); end if;
  if p_accept then
    if pr.starts_at < now() + interval '30 minutes'
       or private.has_overlap(m.team_a, pr.starts_at, m.id) or private.has_overlap(m.team_b, pr.starts_at, m.id) then
      perform private.fail('time_conflict', 409);
    end if;
    update public.matches set starts_at = pr.starts_at where id = m.id;
    update public.challenges set starts_at = pr.starts_at where id = m.challenge_id;
    update public.spot_posts set starts_at = pr.starts_at where match_id = m.id and status = 'open';
  end if;
  update public.match_time_proposals set status = case when p_accept then 'accepted' else 'declined' end where id = pr.id;
  perform private.notify_team_admins(pr.proposed_by_team, 'time_response',
    case when p_accept then 'New time accepted' else 'New time declined' end, 'Check the match details.',
    jsonb_build_object('match_id', m.id));
end;
$$;

-- ---------------------------------------------------------------------
-- Results (winner is computed here, never trusted from the client)
-- ---------------------------------------------------------------------
create or replace function public.submit_result(
  p_match_id uuid, p_a_primary int, p_a_secondary int, p_b_primary int, p_b_secondary int,
  p_no_result boolean default false, p_notes text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_notes text := private.v_opt_text(p_notes, 200);
  m public.matches%rowtype; r public.match_results%rowtype; v_team uuid; v_win text; v_other uuid;
begin
  perform private.rate_limit('submit_result', 20, interval '1 day');
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform private.fail('not_found', 404); end if;
  v_team := private.admin_team_in_match(p_match_id, v_uid);
  if v_team is null then perform private.fail('forbidden', 403); end if;
  if m.status not in ('scheduled', 'awaiting_result') or m.starts_at > now() then perform private.fail('invalid_state', 409); end if;
  if p_a_primary is null or p_b_primary is null or p_a_primary not between 0 and 9999 or p_b_primary not between 0 and 9999
     or (p_a_secondary is not null and p_a_secondary not between 0 and 99)
     or (p_b_secondary is not null and p_b_secondary not between 0 and 99) then
    perform private.fail('validation', 400);
  end if;
  v_win := case when coalesce(p_no_result, false) then 'no_result'
                when p_a_primary > p_b_primary then 'team_a'
                when p_a_primary < p_b_primary then 'team_b'
                else 'draw' end;
  select * into r from public.match_results where match_id = p_match_id for update;
  if found then
    if r.status <> 'disputed' or r.attempts >= 3 then perform private.fail('invalid_state', 409); end if;
    update public.match_results set submitted_by_team = v_team, submitted_by = v_uid,
      a_primary = p_a_primary, a_secondary = p_a_secondary, b_primary = p_b_primary, b_secondary = p_b_secondary,
      winner = v_win, notes = v_notes, status = 'pending', attempts = attempts + 1, responded_by = null, responded_at = null
     where match_id = p_match_id;
  else
    insert into public.match_results (match_id, submitted_by_team, submitted_by, a_primary, a_secondary, b_primary, b_secondary, winner, notes)
    values (p_match_id, v_team, v_uid, p_a_primary, p_a_secondary, p_b_primary, p_b_secondary, v_win, v_notes);
  end if;
  update public.matches set status = 'awaiting_result' where id = p_match_id;
  v_other := case when v_team = m.team_a then m.team_b else m.team_a end;
  perform private.notify_team_admins(v_other, 'result_submitted', 'Confirm the result', 'The other team submitted the score.',
                                     jsonb_build_object('match_id', p_match_id));
end;
$$;

create or replace function public.respond_result(p_match_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  m public.matches%rowtype; r public.match_results%rowtype; v_team uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform private.fail('not_found', 404); end if;
  v_team := private.admin_team_in_match(p_match_id, v_uid);
  select * into r from public.match_results where match_id = p_match_id for update;
  if v_team is null or not found or v_team = r.submitted_by_team then perform private.fail('forbidden', 403); end if;
  if r.status <> 'pending' or m.status <> 'awaiting_result' then perform private.fail('invalid_state', 409); end if;
  update public.match_results set status = case when p_accept then 'confirmed' else 'disputed' end,
         responded_by = v_uid, responded_at = now() where match_id = p_match_id;
  if p_accept then
    perform private.apply_result(p_match_id);
  elsif r.attempts >= 3 then
    update public.matches set status = 'disputed' where id = p_match_id;
  end if;
  perform private.notify_team_admins(r.submitted_by_team, 'result_response',
    case when p_accept then 'Result confirmed' else 'Result disputed' end, 'Open the match for details.',
    jsonb_build_object('match_id', p_match_id));
  perform private.audit('result_respond', 'match', p_match_id::text, jsonb_build_object('accepted', p_accept));
end;
$$;

-- ---------------------------------------------------------------------
-- Ratings: only verified players of a completed match, within 7 days
-- ---------------------------------------------------------------------
create or replace function public.rate_player(
  p_match_id uuid, p_ratee uuid, p_skill smallint, p_teamwork smallint, p_punctuality smallint,
  p_sportsmanship smallint, p_comment text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_comment text := private.v_opt_text(p_comment, 280);
  m public.matches%rowtype;
begin
  perform private.rate_limit('rate_player', 60, interval '1 day');
  if p_ratee is null or p_ratee = v_uid
     or coalesce(p_skill, 0) not between 1 and 5 or coalesce(p_teamwork, 0) not between 1 and 5
     or coalesce(p_punctuality, 0) not between 1 and 5 or coalesce(p_sportsmanship, 0) not between 1 and 5 then
    perform private.fail('validation', 400);
  end if;
  select * into m from public.matches where id = p_match_id and status = 'completed';
  if not found or m.completed_at < now() - interval '7 days' then perform private.fail('rating_closed', 409); end if;
  if not exists (select 1 from public.match_players where match_id = p_match_id and user_id = v_uid)
     or not exists (select 1 from public.match_players where match_id = p_match_id and user_id = p_ratee) then
    perform private.fail('forbidden', 403);
  end if;
  if private.is_blocked_between(v_uid, p_ratee) then perform private.fail('forbidden', 403); end if;
  begin
    insert into public.player_ratings (match_id, rater_id, ratee_id, skill, teamwork, punctuality, sportsmanship, comment)
    values (p_match_id, v_uid, p_ratee, p_skill, p_teamwork, p_punctuality, p_sportsmanship, v_comment);
  exception when unique_violation then
    perform private.fail('already_rated', 409);
  end;
  update public.player_stats set r_count = r_count + 1, skill_sum = skill_sum + p_skill, teamwork_sum = teamwork_sum + p_teamwork,
         punctuality_sum = punctuality_sum + p_punctuality, sportsmanship_sum = sportsmanship_sum + p_sportsmanship
   where user_id = p_ratee;
  perform private.notify(p_ratee, 'rated', 'You were rated', 'A teammate or opponent rated you.', jsonb_build_object('match_id', p_match_id));
end;
$$;

create or replace function public.rate_team(p_match_id uuid, p_team_id uuid, p_stars smallint, p_comment text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_comment text := private.v_opt_text(p_comment, 280);
  m public.matches%rowtype; v_my_team uuid;
begin
  perform private.rate_limit('rate_team', 30, interval '1 day');
  if coalesce(p_stars, 0) not between 1 and 5 then perform private.fail('validation', 400); end if;
  select * into m from public.matches where id = p_match_id and status = 'completed';
  if not found or m.completed_at < now() - interval '7 days' then perform private.fail('rating_closed', 409); end if;
  select team_id into v_my_team from public.match_players where match_id = p_match_id and user_id = v_uid;
  -- only the opponent's players may rate a team
  if v_my_team is null or p_team_id is null or p_team_id = v_my_team or p_team_id not in (m.team_a, m.team_b) then
    perform private.fail('forbidden', 403);
  end if;
  begin
    insert into public.team_ratings (match_id, rater_id, team_id, stars, comment) values (p_match_id, v_uid, p_team_id, p_stars, v_comment);
  exception when unique_violation then
    perform private.fail('already_rated', 409);
  end;
  update public.team_stats set r_count = r_count + 1, r_sum = r_sum + p_stars where team_id = p_team_id;
end;
$$;
