-- =====================================================================
-- NSL - 0007 RPC: spots, posts, chat, safety, devices, search, public cards, maintenance
-- =====================================================================

-- ---------------- open spots ----------------
create or replace function public.create_spot_post(p_match_id uuid, p_positions text[], p_spots smallint, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_note text := private.v_opt_text(p_note, 200);
  m public.matches%rowtype; v_team uuid; v_id uuid; v_pos text[]; x text;
begin
  perform private.rate_limit('spot_post', 10, interval '1 day');
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform private.fail('not_found', 404); end if;
  v_team := private.admin_team_in_match(p_match_id, v_uid);
  if v_team is null then perform private.fail('forbidden', 403); end if;
  if m.status <> 'scheduled' or m.starts_at <= now() then perform private.fail('invalid_state', 409); end if;
  if p_spots is null or p_spots not between 1 and 11 or cardinality(coalesce(p_positions, '{}')) > 8 then
    perform private.fail('validation', 400);
  end if;
  v_pos := '{}';
  foreach x in array coalesce(p_positions, '{}') loop
    v_pos := v_pos || private.v_text(x, 1, 30);
  end loop;
  begin
    insert into public.spot_posts (match_id, team_id, sport_id, starts_at, ground_name, positions, spots, note, created_by)
    values (m.id, v_team, m.sport_id, m.starts_at, m.ground_name, v_pos, p_spots, v_note, v_uid) returning id into v_id;
  exception when unique_violation then
    perform private.fail('already_open', 409);
  end;
  return v_id;
end;
$$;

create or replace function public.close_spot_post(p_post_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(); p public.spot_posts%rowtype;
begin
  select * into p from public.spot_posts where id = p_post_id for update;
  if not found or not private.is_team_admin(p.team_id, v_uid) then perform private.fail('not_found', 404); end if;
  if p.status <> 'open' then perform private.fail('invalid_state', 409); end if;
  update public.spot_posts set status = 'closed' where id = p.id;
  update public.spot_requests set status = 'declined' where spot_post_id = p.id and status = 'pending';
end;
$$;

create or replace function public.request_spot(p_post_id uuid, p_position text default null, p_message text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_pos text := private.v_opt_text(p_position, 30);
  v_msg text := private.v_opt_text(p_message, 200);
  p public.spot_posts%rowtype; v_id uuid;
begin
  perform private.rate_limit('spot_request', 30, interval '1 day');
  select * into p from public.spot_posts where id = p_post_id and status = 'open' and starts_at > now();
  if not found then perform private.fail('not_found', 404); end if;
  if private.in_match(p.match_id, v_uid) then perform private.fail('already_member', 409); end if;
  if private.is_blocked_between(v_uid, p.created_by) then perform private.fail('not_found', 404); end if;
  begin
    insert into public.spot_requests (spot_post_id, user_id, position, message) values (p.id, v_uid, v_pos, v_msg) returning id into v_id;
  exception when unique_violation then
    perform private.fail('already_requested', 409);
  end;
  perform private.notify_team_admins(p.team_id, 'spot_request', 'Player wants to join', 'Someone asked for an open spot.',
                                     jsonb_build_object('match_id', p.match_id, 'request_id', v_id));
  return v_id;
end;
$$;

create or replace function public.withdraw_spot_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  update public.spot_requests set status = 'withdrawn' where id = p_request_id and user_id = v_uid and status = 'pending';
  if not found then perform private.fail('not_found', 404); end if;
end;
$$;

create or replace function public.decide_spot_request(p_request_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  r public.spot_requests%rowtype; p public.spot_posts%rowtype; m public.matches%rowtype; v_cnt int;
begin
  select * into r from public.spot_requests where id = p_request_id;
  if not found then perform private.fail('not_found', 404); end if;
  select * into p from public.spot_posts where id = r.spot_post_id for update;
  if not private.is_team_admin(p.team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  select * into r from public.spot_requests where id = p_request_id for update;
  if r.status <> 'pending' then perform private.fail('invalid_state', 409); end if;
  if p_accept then
    select * into m from public.matches where id = p.match_id for update;
    if p.status <> 'open' or m.status <> 'scheduled' or m.starts_at <= now() then perform private.fail('invalid_state', 409); end if;
    select count(*) into v_cnt from public.match_players where match_id = m.id and team_id = p.team_id;
    if v_cnt >= m.players_per_side or p.spots <= 0 then perform private.fail('team_full', 409); end if;
    if not exists (select 1 from public.profiles where id = r.user_id and status = 'active') then perform private.fail('not_found', 404); end if;
    insert into public.match_players (match_id, user_id, team_id, source, position)
    values (m.id, r.user_id, p.team_id, 'spot', r.position) on conflict do nothing;
    update public.spot_posts set spots = spots - 1, status = case when spots - 1 <= 0 then 'filled' else status end where id = p.id;
  end if;
  update public.spot_requests set status = case when p_accept then 'accepted' else 'declined' end where id = r.id;
  perform private.notify(r.user_id, case when p_accept then 'spot_accepted' else 'spot_declined' end,
    case when p_accept then 'You are in!' else 'Spot request declined' end, 'Open the match for details.',
    jsonb_build_object('match_id', p.match_id));
end;
$$;

-- ---------------- team posts ----------------
create or replace function public.create_team_post(p_team_id uuid, p_kind text, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_body text := private.v_text(p_body, 1, 1000);
  v_id uuid;
begin
  perform private.rate_limit('team_post', 20, interval '1 day');
  if p_kind is null or p_kind not in ('announcement', 'result', 'looking') then perform private.fail('validation', 400); end if;
  if not private.is_team_admin(p_team_id, v_uid)
     or not exists (select 1 from public.teams where id = p_team_id and status = 'active') then
    perform private.fail('forbidden', 403);
  end if;
  insert into public.team_posts (team_id, author_id, kind, body) values (p_team_id, v_uid, p_kind, v_body) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.delete_team_post(p_post_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(); p public.team_posts%rowtype;
begin
  select * into p from public.team_posts where id = p_post_id and deleted_at is null for update;
  if not found or not (p.author_id = v_uid or private.is_team_admin(p.team_id, v_uid)) then perform private.fail('not_found', 404); end if;
  update public.team_posts set deleted_at = now() where id = p.id;
end;
$$;

create or replace function public.toggle_post_like(p_post_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(true); p public.team_posts%rowtype; v_liked boolean;
begin
  perform private.rate_limit('post_like', 200, interval '1 day');
  select * into p from public.team_posts where id = p_post_id and deleted_at is null for update;
  if not found or not private.can_view_team(p.team_id) then perform private.fail('not_found', 404); end if;
  delete from public.team_post_likes where post_id = p.id and user_id = v_uid;
  if found then
    update public.team_posts set like_count = greatest(like_count - 1, 0) where id = p.id;
    v_liked := false;
  else
    insert into public.team_post_likes (post_id, user_id) values (p.id, v_uid);
    update public.team_posts set like_count = like_count + 1 where id = p.id;
    v_liked := true;
  end if;
  return v_liked;
end;
$$;

-- ---------------- chat ----------------
create or replace function public.delete_message(p_message_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  update public.messages set deleted_at = now(), body = '[deleted]'
   where id = p_message_id and sender_id = v_uid and deleted_at is null
     and private.is_conv_member(conversation_id);
  if not found then perform private.fail('not_found', 404); end if;
end;
$$;

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  update public.conversation_members set last_read_at = now() where conversation_id = p_conversation_id and user_id = v_uid;
end;
$$;

create or replace function public.set_conversation_muted(p_conversation_id uuid, p_muted boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  update public.conversation_members set muted = coalesce(p_muted, false) where conversation_id = p_conversation_id and user_id = v_uid;
  if not found then perform private.fail('not_found', 404); end if;
end;
$$;

-- ---------------- safety ----------------
create or replace function public.block_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(true);
begin
  perform private.rate_limit('block_user', 50, interval '1 day');
  if p_user_id is null or p_user_id = v_uid or not exists (select 1 from public.profiles where id = p_user_id) then
    perform private.fail('validation', 400);
  end if;
  insert into public.blocks (blocker_id, blocked_id) values (v_uid, p_user_id) on conflict do nothing;
  update public.team_join_requests set status = 'cancelled', decided_at = now()
   where status = 'pending' and ((user_id = v_uid and team_id in (select id from public.teams where created_by = p_user_id))
                              or (user_id = p_user_id and team_id in (select id from public.teams where created_by = v_uid)));
end;
$$;

create or replace function public.unblock_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  delete from public.blocks where blocker_id = v_uid and blocked_id = p_user_id;
end;
$$;

create or replace function public.report_content(p_type text, p_target_id text, p_reason text, p_details text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_details text := private.v_opt_text(p_details, 500);
begin
  perform private.rate_limit('report', 20, interval '1 day');
  if p_type not in ('user', 'team', 'message', 'post', 'challenge', 'rating')
     or p_reason not in ('spam', 'abuse', 'fake', 'unsafe', 'other')
     or p_target_id is null or char_length(p_target_id) not between 1 and 64 or p_target_id !~ '^[A-Za-z0-9-]+$'
     or p_target_id = v_uid::text then
    perform private.fail('validation', 400);
  end if;
  begin
    insert into public.reports (reporter_id, target_type, target_id, reason, details) values (v_uid, p_type, p_target_id, p_reason, v_details);
  exception when unique_violation then
    perform private.fail('already_reported', 409);
  end;
end;
$$;

-- ---------------- devices ----------------
create or replace function public.register_device_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  perform private.rate_limit('device_token', 30, interval '1 day');
  if p_token is null or char_length(p_token) not between 20 and 300 or p_token ~ '[[:cntrl:][:space:]]'
     or p_platform not in ('ios', 'android', 'web') then
    perform private.fail('validation', 400);
  end if;
  insert into public.device_tokens (user_id, token, platform) values (v_uid, p_token, p_platform)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, last_seen_at = now();
  delete from public.device_tokens where user_id = v_uid and id not in
    (select id from public.device_tokens where user_id = v_uid order by last_seen_at desc limit 10);
end;
$$;

create or replace function public.unregister_device_token(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  delete from public.device_tokens where token = p_token and user_id = v_uid;
end;
$$;

-- ---------------- search (SECURITY INVOKER: RLS decides what is visible) ----------------
create or replace function public.search_challenges(
  p_sport smallint default null, p_lat numeric default null, p_lng numeric default null,
  p_radius_km numeric default 25, p_from timestamptz default null, p_to timestamptz default null,
  p_skill text default null, p_limit int default 20, p_offset int default 0)
returns table (id uuid, team_id uuid, team_name text, sport_id smallint, ground_name text, starts_at timestamptz,
               players_per_side smallint, skill text, notes text, distance_km numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from (
    select c.id, c.team_id, t.name, c.sport_id, c.ground_name, c.starts_at, c.players_per_side, c.skill, c.notes,
           case when p_lat is null or p_lng is null then null else
             round((6371 * 2 * asin(sqrt(least(1, power(sin(radians(c.lat - p_lat) / 2), 2)
               + cos(radians(p_lat)) * cos(radians(c.lat)) * power(sin(radians(c.lng - p_lng) / 2), 2)))))::numeric, 1) end as distance_km
      from public.challenges c join public.teams t on t.id = c.team_id
     where c.status = 'open' and c.starts_at > now()
       and (p_sport is null or c.sport_id = p_sport)
       and (p_skill is null or c.skill = p_skill)
       and (p_from is null or c.starts_at >= p_from)
       and (p_to is null or c.starts_at <= p_to)
  ) q
  where p_lat is null or p_lng is null or q.distance_km <= least(greatest(coalesce(p_radius_km, 25), 1), 100)
  order by q.starts_at
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset least(greatest(coalesce(p_offset, 0), 0), 1000)
$$;

create or replace function public.search_teams(p_q text default null, p_sport smallint default null, p_limit int default 20, p_offset int default 0)
returns table (id uuid, name text, sport_id smallint, home_area text, logo_path text, team_size smallint, members int, rating_avg numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select t.id, t.name, t.sport_id, t.home_area, t.logo_path, t.team_size,
         (select count(*)::int from public.team_members tm where tm.team_id = t.id), s.rating_avg
    from public.teams t left join public.team_stats s on s.team_id = t.id
   where t.status = 'active' and t.is_public
     and (p_sport is null or t.sport_id = p_sport)
     and (p_q is null or t.name ilike '%' || private.like_escape(left(p_q, 40)) || '%' escape '\')
   order by t.name
   limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset least(greatest(coalesce(p_offset, 0), 0), 1000)
$$;

create or replace function public.search_players(p_q text default null, p_sport smallint default null, p_limit int default 20, p_offset int default 0)
returns table (id uuid, display_name text, avatar_path text, matches_played int, rating_avg numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.id, p.display_name, p.avatar_path, s.matches_played, s.rating_avg
    from public.profiles p left join public.player_stats s on s.user_id = p.id
   where p.status = 'active' and p.discoverable and p.is_public
     and (p_sport is null or exists (select 1 from public.player_sports ps where ps.user_id = p.id and ps.sport_id = p_sport))
     and (p_q is null or p.display_name ilike '%' || private.like_escape(left(p_q, 40)) || '%' escape '\')
   order by p.display_name
   limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset least(greatest(coalesce(p_offset, 0), 0), 1000)
$$;

-- ---------------- public share cards (the only anon-callable functions) ----------------
create or replace function public.public_team_card(p_team_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('name', t.name, 'sport_id', t.sport_id, 'home_area', t.home_area,
           'played', s.played, 'won', s.won, 'rating_avg', s.rating_avg)
    from public.teams t join public.team_stats s on s.team_id = t.id
   where t.id = p_team_id and t.status = 'active' and t.is_public
$$;

create or replace function public.public_player_card(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('display_name', p.display_name, 'matches_played', s.matches_played,
           'wins', s.wins, 'rating_avg', s.rating_avg)
    from public.profiles p join public.player_stats s on s.user_id = p.id
   where p.id = p_user_id and p.status = 'active' and p.is_public and p.discoverable
$$;

-- ---------------- maintenance (service_role / pg_cron only) ----------------
create or replace function public.run_maintenance()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare r record; v_exp int; v_fin int := 0; v_old int;
begin
  with e as (update public.challenges set status = 'expired' where status = 'open' and starts_at < now() returning id)
  select count(*) into v_exp from e;
  update public.challenge_requests set status = 'declined', decided_at = now()
   where status = 'pending' and challenge_id in (select id from public.challenges where status in ('expired', 'cancelled'));
  update public.spot_posts set status = 'closed' where status = 'open' and starts_at < now();
  update public.spot_requests set status = 'declined' where status = 'pending' and spot_post_id in (select id from public.spot_posts where status <> 'open');
  update public.match_time_proposals set status = 'withdrawn' where status = 'pending' and match_id in (select id from public.matches where starts_at < now());

  -- unanswered results auto-confirm after 48h
  for r in select mr.match_id from public.match_results mr join public.matches m on m.id = mr.match_id
            where mr.status = 'pending' and mr.updated_at < now() - interval '48 hours' and m.status = 'awaiting_result'
            for update of mr skip locked loop
    update public.match_results set status = 'confirmed', responded_at = now() where match_id = r.match_id;
    perform private.apply_result(r.match_id);
    v_fin := v_fin + 1;
  end loop;

  -- matches nobody reported on for 14 days are closed without stats
  update public.matches set status = 'cancelled', cancel_reason = 'No result reported'
   where status in ('scheduled', 'awaiting_result') and starts_at < now() - interval '14 days'
     and not exists (select 1 from public.match_results mr where mr.match_id = matches.id and mr.status = 'pending');

  delete from public.notifications where created_at < now() - interval '90 days';
  delete from public.team_invites where expires_at < now() - interval '7 days';
  delete from public.device_tokens where last_seen_at < now() - interval '180 days';
  perform private.cleanup_rate_events();
  select count(*) into v_old from public.challenges where status = 'expired';
  return jsonb_build_object('expired_challenges', v_exp, 'auto_confirmed_results', v_fin);
end;
$$;
