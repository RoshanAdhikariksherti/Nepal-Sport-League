-- =====================================================================
-- NSL - 0004 row level security + table grants
-- Rule: anon gets NOTHING. authenticated gets column-limited SELECT and a
-- handful of safe direct writes. Everything else is an RPC (0005).
-- =====================================================================

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ---------------- sports (read-only catalogue) ----------------
grant select on public.sports to authenticated;
create policy sports_read on public.sports for select to authenticated using (true);

-- ---------------- profiles ----------------
grant select on public.profiles to authenticated;
grant update (display_name, avatar_path, bio, is_public, discoverable) on public.profiles to authenticated;
create policy profiles_read on public.profiles for select to authenticated
  using (private.can_see_profile(id));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid() and status = 'active')
  with check (id = auth.uid() and status = 'active');

-- coarse area label (exact home coordinates live in private.user_home)
grant select on public.profile_areas to authenticated;
grant insert (user_id, area_label, show_area), update (area_label, show_area), delete on public.profile_areas to authenticated;
create policy areas_read on public.profile_areas for select to authenticated
  using (user_id = auth.uid() or (show_area and private.can_see_profile(user_id)));
create policy areas_insert on public.profile_areas for insert to authenticated
  with check (user_id = auth.uid() and private.is_active_user());
create policy areas_update on public.profile_areas for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy areas_delete on public.profile_areas for delete to authenticated
  using (user_id = auth.uid());

grant select on public.user_settings to authenticated;
grant update (language, notify_push, notify_reminders, notify_team_requests, notify_chat) on public.user_settings to authenticated;
create policy settings_read on public.user_settings for select to authenticated using (user_id = auth.uid());
create policy settings_update on public.user_settings for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select on public.player_sports to authenticated;
grant insert (user_id, sport_id, skill), update (skill), delete on public.player_sports to authenticated;
create policy psports_read on public.player_sports for select to authenticated
  using (private.can_see_profile(user_id));
create policy psports_insert on public.player_sports for insert to authenticated
  with check (user_id = auth.uid() and private.is_active_user());
create policy psports_update on public.player_sports for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy psports_delete on public.player_sports for delete to authenticated
  using (user_id = auth.uid());

grant select on public.player_stats to authenticated;
create policy pstats_read on public.player_stats for select to authenticated
  using (private.can_see_profile(user_id));

-- ---------------- grounds ----------------
grant select (id, name, area_label, lat, lng, verified, created_at, created_by) on public.grounds to authenticated;
grant insert (name, area_label, lat, lng) on public.grounds to authenticated;
create policy grounds_read on public.grounds for select to authenticated
  using (verified or created_by = auth.uid());
create policy grounds_insert on public.grounds for insert to authenticated
  with check (created_by = auth.uid() and verified = false and private.is_verified_user());

-- ---------------- teams ----------------
grant select on public.teams to authenticated;
create policy teams_read on public.teams for select to authenticated
  using (private.can_view_team(id));

grant select on public.team_members to authenticated;
create policy members_read on public.team_members for select to authenticated
  using (private.can_view_team(team_id));

grant select on public.team_stats to authenticated;
create policy tstats_read on public.team_stats for select to authenticated
  using (private.can_view_team(team_id));

grant select on public.team_join_requests to authenticated;
create policy jreq_read on public.team_join_requests for select to authenticated
  using (user_id = auth.uid() or private.is_team_admin(team_id));

grant select (id, team_id, created_by, expires_at, max_uses, uses, revoked, created_at) on public.team_invites to authenticated;
create policy invites_read on public.team_invites for select to authenticated
  using (private.is_team_admin(team_id));

-- ---------------- challenges & matches ----------------
grant select on public.challenges to authenticated;
create policy challenges_read on public.challenges for select to authenticated
  using (private.can_view_challenge(id));

grant select on public.challenge_requests to authenticated;
create policy creq_read on public.challenge_requests for select to authenticated
  using (private.is_team_admin(team_id) or private.is_team_admin(private.challenge_team(challenge_id)));

grant select on public.matches to authenticated;
create policy matches_read on public.matches for select to authenticated
  using (private.in_match(id));

grant select on public.match_players to authenticated;
create policy mplayers_read on public.match_players for select to authenticated
  using (private.in_match(match_id));

grant select on public.match_time_proposals to authenticated;
create policy mtime_read on public.match_time_proposals for select to authenticated
  using (private.is_match_admin(match_id));

grant select on public.spot_posts to authenticated;
create policy spots_read on public.spot_posts for select to authenticated
  using ((status = 'open' and starts_at > now() and private.can_view_team(team_id))
         or private.is_team_admin(team_id));

grant select on public.spot_requests to authenticated;
create policy sreq_read on public.spot_requests for select to authenticated
  using (user_id = auth.uid() or private.is_team_admin(private.spot_team(spot_post_id)));

grant select on public.match_results to authenticated;
create policy results_read on public.match_results for select to authenticated
  using (private.in_match(match_id));

-- ---------------- ratings ----------------
grant select on public.player_ratings to authenticated;
create policy pratings_read on public.player_ratings for select to authenticated
  using (rater_id = auth.uid() or ratee_id = auth.uid()
         or (not hidden and private.can_see_profile(ratee_id)));

grant select on public.team_ratings to authenticated;
create policy tratings_read on public.team_ratings for select to authenticated
  using (rater_id = auth.uid() or (not hidden and private.can_view_team(team_id)));

-- ---------------- team posts ----------------
grant select on public.team_posts to authenticated;
create policy posts_read on public.team_posts for select to authenticated
  using (deleted_at is null and private.can_view_team(team_id));

grant select on public.team_post_likes to authenticated;
create policy likes_read on public.team_post_likes for select to authenticated
  using (user_id = auth.uid());

-- ---------------- chat ----------------
grant select on public.conversations to authenticated;
create policy conv_read on public.conversations for select to authenticated
  using (private.is_conv_member(id));

grant select on public.conversation_members to authenticated;
create policy convm_read on public.conversation_members for select to authenticated
  using (user_id = auth.uid());

grant select on public.messages to authenticated;
grant insert (conversation_id, body, sender_id) on public.messages to authenticated;
create policy messages_read on public.messages for select to authenticated
  using (deleted_at is null and private.is_conv_member(conversation_id));
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and private.can_post_in(conversation_id));

-- ---------------- notifications ----------------
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy notif_read on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notif_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notif_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

-- device_tokens: no direct access at all (RPC only)

-- ---------------- safety ----------------
grant select, delete on public.blocks to authenticated;
grant insert (blocker_id, blocked_id) on public.blocks to authenticated;
create policy blocks_read on public.blocks for select to authenticated using (blocker_id = auth.uid());
create policy blocks_insert on public.blocks for insert to authenticated
  with check (blocker_id = auth.uid() and private.is_verified_user());
create policy blocks_delete on public.blocks for delete to authenticated using (blocker_id = auth.uid());

grant select on public.reports to authenticated;
grant insert (target_type, target_id, reason, details, reporter_id) on public.reports to authenticated;
create policy reports_read on public.reports for select to authenticated
  using (reporter_id = auth.uid() or private.is_platform_admin());
create policy reports_insert on public.reports for insert to authenticated
  with check (reporter_id = auth.uid() and private.is_verified_user());

create or replace function private.before_report_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.rate_limit('report', 10, interval '1 day');
  return new;
end;
$$;
create trigger reports_before_insert before insert on public.reports
  for each row execute function private.before_report_insert();
