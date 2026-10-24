# NSL API reference (auto-generated from the database)

Call with `supabase.rpc('name', {p_arg: value})`.
Errors come back as a code in `error.message` (see `src/lib/errors.ts`).

| Function | Arguments | Returns |
|---|---|---|
| `accept_team_invite` | p_code text | uuid |
| `accept_terms` | p_version text | void |
| `admin_create_league` | p_name text, p_sport_id smallint, p_description text, p_starts_on date, p_ends_on date, p_registration_closes_at timestamp with time zone DEFAULT NULL::timestamp with time zone | uuid |
| `admin_delete_post` | p_post_id uuid | void |
| `admin_hide_rating` | p_kind text, p_id uuid, p_hidden boolean | void |
| `admin_list_reports` | p_status text DEFAULT 'open'::text, p_limit integer DEFAULT 30, p_offset integer DEFAULT 0 | TABLE(id uuid, reporter_id uuid, reporter_name text, target_type text, target_id text, reason text, details text, status text, admin_note text, created_at timestamp with time zone) |
| `admin_resolve_report` | p_report_id uuid, p_status text, p_note text DEFAULT NULL::text | void |
| `admin_set_league_status` | p_league_id uuid, p_status text | void |
| `admin_set_user_status` | p_user_id uuid, p_status text, p_reason text DEFAULT NULL::text | void |
| `admin_verify_ground` | p_ground_id uuid, p_verified boolean | void |
| `block_user` | p_user_id uuid | void |
| `cancel_challenge` | p_challenge_id uuid | void |
| `cancel_join_request` | p_request_id uuid | void |
| `cancel_match` | p_match_id uuid, p_reason text DEFAULT NULL::text | void |
| `cancel_team_member_invite` | p_invite_id uuid | void |
| `close_spot_post` | p_post_id uuid | void |
| `create_challenge` | p_team_id uuid, p_ground_id uuid, p_ground_name text, p_lat numeric, p_lng numeric, p_starts_at timestamp with time zone, p_players_per_side smallint, p_skill text, p_notes text DEFAULT NULL::text, p_format text DEFAULT NULL::text, p_league_id uuid DEFAULT NULL::uuid | uuid |
| `create_spot_post` | p_match_id uuid, p_positions text[], p_spots smallint, p_note text DEFAULT NULL::text, p_min_skill text DEFAULT 'any'::text | uuid |
| `create_team` | p_name text, p_sport_id smallint, p_home_area text, p_about text, p_team_size smallint, p_is_public boolean DEFAULT true, p_home_lat numeric DEFAULT NULL::numeric, p_home_lng numeric DEFAULT NULL::numeric, p_skill text DEFAULT 'intermediate'::text, p_home_ground text DEFAULT NULL::text | uuid |
| `create_team_invite` | p_team_id uuid, p_ttl_hours integer DEFAULT 72, p_max_uses integer DEFAULT 10 | text |
| `create_team_post` | p_team_id uuid, p_kind text, p_body text, p_image_path text DEFAULT NULL::text | uuid |
| `decide_challenge_request` | p_request_id uuid, p_accept boolean | uuid |
| `decide_join_request` | p_request_id uuid, p_accept boolean | void |
| `decide_spot_request` | p_request_id uuid, p_accept boolean | void |
| `delete_message` | p_message_id bigint | void |
| `delete_my_account` |  | void |
| `delete_team` | p_team_id uuid | void |
| `delete_team_post` | p_post_id uuid | void |
| `get_my_home` |  | TABLE(lat numeric, lng numeric) |
| `get_player_profile` | p_user_id uuid | jsonb |
| `get_team_profile` | p_team_id uuid | jsonb |
| `get_team_squad` | p_team_id uuid | TABLE(user_id uuid, display_name text, avatar_path text, role text, "position" text, matches_played integer, rating_avg numeric) |
| `invite_by_phone` | p_team_id uuid, p_phone text | uuid |
| `invite_player` | p_team_id uuid, p_user_id uuid | uuid |
| `join_league` | p_league_id uuid, p_team_id uuid | void |
| `league_standings` | p_league_id uuid | TABLE(rank integer, team_id uuid, team_name text, logo_path text, played integer, won integer, drawn integer, lost integer, goals_for integer, goals_against integer, points integer) |
| `leave_league` | p_league_id uuid, p_team_id uuid | void |
| `leave_match` | p_match_id uuid | void |
| `leave_team` | p_team_id uuid | void |
| `list_join_requests` | p_team_id uuid | TABLE(request_id uuid, user_id uuid, display_name text, avatar_path text, "position" text, skill text, matches_played integer, reliability_pct numeric, message text, created_at timestamp with time zone) |
| `list_leagues` | p_sport smallint DEFAULT NULL::smallint, p_status text DEFAULT NULL::text | TABLE(id uuid, name text, sport_id smallint, description text, starts_on date, ends_on date, registration_closes_at timestamp with time zone, status text, teams_count integer, my_team_joined boolean) |
| `list_live_matches` | p_limit integer DEFAULT 10 | TABLE(match_id uuid, sport_id smallint, team_a_name text, team_b_name text, a_primary integer, a_secondary integer, b_primary integer, b_secondary integer, status_text text, ground_name text, updated_at timestamp with time zone) |
| `list_my_blocks` |  | TABLE(user_id uuid, display_name text, created_at timestamp with time zone) |
| `list_my_chats` | p_q text DEFAULT NULL::text, p_limit integer DEFAULT 30, p_offset integer DEFAULT 0 | TABLE(conversation_id uuid, kind text, title text, match_id uuid, team_id uuid, starts_at timestamp with time zone, last_body text, last_at timestamp with time zone, last_sender text, unread_count integer, muted boolean) |
| `list_my_matches` | p_tab text DEFAULT 'upcoming'::text, p_limit integer DEFAULT 30, p_offset integer DEFAULT 0 | TABLE(match_id uuid, status text, sport_id smallint, starts_at timestamp with time zone, ground_name text, format text, my_team_id uuid, my_team_name text, opponent_team_id uuid, opponent_name text, my_score integer, opponent_score integer, result text, result_status text, cancel_reason text, league_id uuid) |
| `list_my_team_invites` |  | TABLE(id uuid, team_id uuid, team_name text, sport_id smallint, invited_by_name text, expires_at timestamp with time zone, created_at timestamp with time zone) |
| `list_rating_tasks` |  | TABLE(match_id uuid, completed_at timestamp with time zone, opponent_team_id uuid, opponent_name text, players_unrated integer, team_rated boolean) |
| `list_spot_requests` | p_team_id uuid | TABLE(request_id uuid, spot_post_id uuid, match_id uuid, starts_at timestamp with time zone, user_id uuid, display_name text, avatar_path text, "position" text, matches_played integer, reliability_pct numeric, message text, created_at timestamp with time zone) |
| `list_team_member_invites` | p_team_id uuid | TABLE(id uuid, kind text, display text, status text, expires_at timestamp with time zone, created_at timestamp with time zone) |
| `mark_all_notifications_read` |  | void |
| `mark_conversation_read` | p_conversation_id uuid | void |
| `player_leaderboard` | p_limit integer DEFAULT 20, p_offset integer DEFAULT 0 | TABLE(rank bigint, user_id uuid, display_name text, avatar_path text, matches_played integer, rating_avg numeric, r_count integer) |
| `propose_match_time` | p_match_id uuid, p_starts_at timestamp with time zone, p_note text DEFAULT NULL::text | uuid |
| `public_player_card` | p_user_id uuid | jsonb |
| `public_team_card` | p_team_id uuid | jsonb |
| `public_team_card_by_slug` | p_slug text | jsonb |
| `rate_player` | p_match_id uuid, p_ratee uuid, p_skill smallint, p_teamwork smallint, p_punctuality smallint, p_sportsmanship smallint, p_comment text DEFAULT NULL::text | void |
| `rate_team` | p_match_id uuid, p_team_id uuid, p_sportsmanship smallint, p_punctuality smallint, p_skill smallint, p_arrival text DEFAULT NULL::text, p_level_match text DEFAULT NULL::text, p_comment text DEFAULT NULL::text | void |
| `register_device_token` | p_token text, p_platform text | void |
| `remove_member` | p_team_id uuid, p_user_id uuid | void |
| `report_content` | p_type text, p_target_id text, p_reason text, p_details text DEFAULT NULL::text | void |
| `request_challenge` | p_challenge_id uuid, p_team_id uuid, p_message text DEFAULT NULL::text | uuid |
| `request_spot` | p_post_id uuid, p_position text DEFAULT NULL::text, p_message text DEFAULT NULL::text | uuid |
| `request_to_join_team` | p_team_id uuid, p_message text DEFAULT NULL::text | uuid |
| `respond_match_time` | p_proposal_id uuid, p_accept boolean | void |
| `respond_result` | p_match_id uuid, p_accept boolean | void |
| `respond_team_member_invite` | p_invite_id uuid, p_accept boolean | void |
| `revoke_team_invite` | p_invite_id uuid | void |
| `run_maintenance` |  | jsonb |
| `save_profile` | p_display_name text, p_avatar_path text DEFAULT NULL::text, p_sports jsonb DEFAULT NULL::jsonb, p_area text DEFAULT NULL::text, p_lat numeric DEFAULT NULL::numeric, p_lng numeric DEFAULT NULL::numeric, p_clear_avatar boolean DEFAULT false | void |
| `search_challenges` | p_sport smallint DEFAULT NULL::smallint, p_lat numeric DEFAULT NULL::numeric, p_lng numeric DEFAULT NULL::numeric, p_radius_km numeric DEFAULT 25, p_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone, p_skill text DEFAULT NULL::text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0, p_league uuid DEFAULT NULL::uuid | TABLE(id uuid, team_id uuid, team_name text, team_logo_path text, team_rating_avg numeric, team_reliability_pct numeric, team_played integer, sport_id smallint, ground_name text, lat numeric, lng numeric, starts_at timestamp with time zone, players_per_side smallint, skill text, format text, notes text, league_id uuid, distance_km numeric, is_mine boolean, my_request_status text, total_count bigint) |
| `search_grounds` | p_q text DEFAULT NULL::text, p_lat numeric DEFAULT NULL::numeric, p_lng numeric DEFAULT NULL::numeric, p_radius_km numeric DEFAULT 25, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0 | TABLE(id uuid, name text, area_label text, lat numeric, lng numeric, verified boolean, distance_km numeric) |
| `search_players` | p_q text DEFAULT NULL::text, p_sport smallint DEFAULT NULL::smallint, p_skill text DEFAULT NULL::text, p_lat numeric DEFAULT NULL::numeric, p_lng numeric DEFAULT NULL::numeric, p_radius_km numeric DEFAULT NULL::numeric, p_sort text DEFAULT 'top'::text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0 | TABLE(id uuid, display_name text, avatar_path text, "position" text, skill text, matches_played integer, rating_avg numeric, r_count integer, reliability_pct numeric, distance_km numeric, area_label text, is_me boolean, total_count bigint) |
| `search_spots` | p_sport smallint DEFAULT NULL::smallint, p_lat numeric DEFAULT NULL::numeric, p_lng numeric DEFAULT NULL::numeric, p_radius_km numeric DEFAULT 25, p_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0 | TABLE(spot_post_id uuid, team_id uuid, team_name text, team_skill text, sport_id smallint, players_per_side smallint, spots smallint, positions text[], min_skill text, note text, starts_at timestamp with time zone, ground_name text, distance_km numeric, my_request_status text, total_count bigint) |
| `search_teams` | p_q text DEFAULT NULL::text, p_sport smallint DEFAULT NULL::smallint, p_skill text DEFAULT NULL::text, p_lat numeric DEFAULT NULL::numeric, p_lng numeric DEFAULT NULL::numeric, p_radius_km numeric DEFAULT NULL::numeric, p_sort text DEFAULT 'top'::text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0 | TABLE(id uuid, name text, slug text, sport_id smallint, skill text, home_area text, logo_path text, team_size smallint, members integer, rating_avg numeric, r_count integer, reliability_pct numeric, distance_km numeric, is_full boolean, my_membership text, total_count bigint) |
| `set_conversation_muted` | p_conversation_id uuid, p_muted boolean | void |
| `set_home_location` | p_lat numeric, p_lng numeric | void |
| `set_live_score` | p_match_id uuid, p_a_primary integer, p_a_secondary integer, p_b_primary integer, p_b_secondary integer, p_status_text text DEFAULT NULL::text, p_is_live boolean DEFAULT true | void |
| `set_match_lineup` | p_match_id uuid, p_user_ids uuid[] | void |
| `set_member_position` | p_team_id uuid, p_user_id uuid, p_position text | void |
| `set_vice_captain` | p_team_id uuid, p_user_id uuid | void |
| `submit_result` | p_match_id uuid, p_a_primary integer, p_a_secondary integer, p_b_primary integer, p_b_secondary integer, p_no_result boolean DEFAULT false, p_notes text DEFAULT NULL::text | void |
| `team_leaderboard` | p_sport smallint DEFAULT NULL::smallint, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0 | TABLE(rank bigint, team_id uuid, team_name text, logo_path text, sport_id smallint, played integer, won integer, points integer, rating_avg numeric) |
| `toggle_post_like` | p_post_id uuid | boolean |
| `transfer_captain` | p_team_id uuid, p_new_captain uuid | void |
| `unblock_user` | p_user_id uuid | void |
| `unregister_device_token` | p_token text | void |
| `update_team` | p_team_id uuid, p_name text, p_home_area text, p_about text, p_team_size smallint, p_is_public boolean, p_logo_path text DEFAULT NULL::text, p_home_lat numeric DEFAULT NULL::numeric, p_home_lng numeric DEFAULT NULL::numeric, p_skill text DEFAULT NULL::text, p_home_ground text DEFAULT NULL::text | void |
| `withdraw_challenge_request` | p_request_id uuid | void |
| `withdraw_spot_request` | p_request_id uuid | void |
