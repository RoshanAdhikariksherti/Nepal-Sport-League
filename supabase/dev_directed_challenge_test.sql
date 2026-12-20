-- =============================================================================
-- NSL — Directed-challenge end-to-end test (A challenges B -> match)
-- File: supabase/dev_directed_challenge_test.sql
-- =============================================================================
-- Verify the (a) directed-challenge feature on PRODUCTION without the app:
--   A's captain posts a challenge targeting B -> B's captain accepts -> a real
--   match is created (team_a=A, team_b=B) with lineups + chat + notifications.
--
-- MECHANISM: SECURITY DEFINER RPCs read auth.uid() from the `request.jwt.claims`
-- GUC. This impersonates each captain via set_config(...) inside ONE transaction,
-- calls the real RPCs, asserts the result, then DELETES everything it created
-- (including push-outbox rows) so production data is left untouched.
--
-- ⚠ SIDE EFFECT: creating notifications fires the push-outbox trigger. If push
-- delivery is live, the two captains may receive a real push. Run in a quiet
-- window, or use dedicated test accounts. The script cleans up outbox rows.
--
-- REQUIREMENTS: two EXISTING active, public teams in the SAME sport, each with a
-- captain/admin whose profile is active and email_verified OR phone_verified.
--
-- SAFETY: single transaction — any error rolls back (nothing persists); on
-- success it cleans up. Run in the Supabase SQL Editor of project
-- hqpaaswzpgpaqgttacam. Expect result = PASS.
-- =============================================================================

create temp table if not exists _dc_test (
  step text, ok boolean, detail text
);

do $$
declare
  v_a_team uuid; v_b_team uuid; v_a_uid uuid; v_b_uid uuid; v_sport smallint;
  v_ch uuid; v_mt uuid; v_notif bigint[];
  v_status text; v_target uuid; v_match_ok boolean; v_players int; v_conv boolean; v_notif_ct int;
  v_pass boolean;
begin
  -- 1. Discover two active, public, same-sport teams with verified captains.
  select t1.id, t2.id, t1.sport_id, c1.user_id, c2.user_id
    into v_a_team, v_b_team, v_sport, v_a_uid, v_b_uid
  from public.teams t1
  join public.team_members c1 on c1.team_id = t1.id and c1.role in ('captain','admin')
  join public.profiles p1 on p1.id = c1.user_id and p1.status = 'active'
        and (p1.email_verified or p1.phone_verified)
  join public.teams t2 on t2.sport_id = t1.sport_id and t2.id <> t1.id
        and t2.status = 'active' and t2.is_public
  join public.team_members c2 on c2.team_id = t2.id and c2.role in ('captain','admin')
  join public.profiles p2 on p2.id = c2.user_id and p2.status = 'active'
        and (p2.email_verified or p2.phone_verified)
  where t1.status = 'active' and t1.is_public
  order by t1.created_at, t2.created_at
  limit 1;

  if v_a_team is null then
    insert into _dc_test values ('setup', false,
      'No two verified same-sport teams with captains. Create two active public teams in the same sport (each with a verified captain) and re-run.');
    return;
  end if;
  insert into _dc_test values ('setup', true,
    format('A_team=%s B_team=%s sport=%s', v_a_team, v_b_team, v_sport));

  -- 2. A's captain creates a directed challenge targeting B.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a_uid, 'role','authenticated','aud','authenticated')::text, true);
  select public.create_challenge(
    p_team_id => v_a_team, p_ground_id => null, p_ground_name => 'NSL Directed-Test Ground',
    p_lat => 27.7172, p_lng => 85.3240, p_starts_at => now() + interval '3 days',
    p_players_per_side => 7::smallint, p_skill => 'intermediate', p_notes => 'automated directed-challenge test',
    p_format => '7 a side', p_league_id => null, p_target_team_id => v_b_team
  ) into v_ch;
  insert into _dc_test values ('A creates directed challenge', v_ch is not null, coalesce(v_ch::text, 'failed'));

  -- 3. B's captain accepts.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_b_uid, 'role','authenticated','aud','authenticated')::text, true);
  select public.respond_directed_challenge(v_ch, true) into v_mt;
  insert into _dc_test values ('B accepts -> match', v_mt is not null, coalesce(v_mt::text, 'failed'));

  -- 4. Verify end state.
  select status, target_team_id into v_status, v_target
    from public.challenges where id = v_ch;
  select exists (select 1 from public.matches
    where id = v_mt and team_a = v_a_team and team_b = v_b_team and challenge_id = v_ch) into v_match_ok;
  select count(*) into v_players from public.match_players where match_id = v_mt;
  select exists (select 1 from public.conversations where match_id = v_mt) into v_conv;
  select array_agg(id) into v_notif from public.notifications
    where (data->>'challenge_id' = v_ch::text or data->>'match_id' = v_mt::text)
      and kind in ('challenge_received','match_confirmed');
  v_notif_ct := coalesce(array_length(v_notif, 1), 0);

  v_pass := (v_status = 'confirmed') and (v_target = v_b_team) and v_match_ok
            and v_players > 0 and v_conv and v_notif_ct >= 2;
  insert into _dc_test values ('verify', v_pass, format(
    'challenge.status=%s target_ok=%s match_ok=%s lineups=%s chat=%s notifications=%s',
    v_status, (v_target = v_b_team), v_match_ok, v_players, v_conv, v_notif_ct));

  -- 5. Cleanup (FK-safe order) so production is left untouched.
  if v_notif is not null then
    delete from public.notification_outbox where notification_id = any(v_notif);
  end if;
  delete from public.notifications
    where (data->>'challenge_id' = v_ch::text or data->>'match_id' = v_mt::text)
      and kind in ('challenge_received','match_confirmed');
  delete from public.match_players where match_id = v_mt;
  delete from public.conversations where match_id = v_mt;
  delete from public.challenge_requests where challenge_id = v_ch;
  delete from public.matches where id = v_mt;
  delete from public.challenges where id = v_ch;
  insert into _dc_test values ('cleanup', true, 'test rows + outbox removed');
end $$;

select
  case when bool_and(ok) and bool_or(step='verify') then 'PASS' else 'FAIL' end as result,
  string_agg(step || ': ' || case when ok then 'ok' else 'FAIL' end || ' — ' || detail, E'\n') as detail
from _dc_test;
