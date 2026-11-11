/**
 * Typed and Documented Remote Procedure Call (RPC) Client for Nepal Sport League
 *
 * All RPC functions are fully typed with JSDoc describing parameters, return values,
 * database roles, rate limits, and known error codes.
 */

import { supabase } from './supabase';

export interface RpcResponse<T = unknown> {
  data: T | null;
  error: Error | null;
}

/* ========================================================================== */
/* Team Management RPCs                                                      */
/* ========================================================================== */

/**
 * Creates a new sports team with the authenticated user designated as team captain.
 *
 * @summary Create Team
 * @param params Parameters for creating the team
 * @param params.p_name The unique name for the team (3-40 characters).
 * @param params.p_sport_id The ID of the sport this team plays.
 * @param params.p_home_area The locality/neighborhood in Nepal (e.g., 'Jhamsikhel, Lalitpur').
 * @param params.p_home_ground Optional preferred home pitch name.
 * @param params.p_team_size Maximum number of squad members (2-30, defaults to 15).
 * @param params.p_skill Skill level tier ('beginner' | 'intermediate' | 'pro').
 * @param params.p_about Optional team biography or description (up to 280 characters).
 * @param params.p_logo_path Storage path to the team logo avatar if already uploaded.
 * @param params.p_is_public Whether the team appears in public searches (defaults to true).
 * @returns UUID of the newly created team.
 * @throws {unauthenticated} When called without an active user session.
 * @throws {name_taken} When a team with the same name already exists.
 * @throws {validation} When name, size, or sport ID is outside valid ranges.
 * @security Requires authenticated user. Enforces rate limiting (10 teams / 24 hours).
 */
export async function createTeamRpc(params: {
  p_name: string;
  p_sport_id: number;
  p_home_area: string;
  p_home_ground?: string | null;
  p_team_size?: number;
  p_skill?: 'beginner' | 'intermediate' | 'pro';
  p_about?: string | null;
  p_logo_path?: string | null;
  p_is_public?: boolean;
}): Promise<RpcResponse<string>> {
  const { data, error } = await supabase.rpc('create_team', params);
  return { data: data as string, error };
}

/**
 * Updates an existing team's profile details.
 *
 * @summary Update Team Profile
 * @param params Team update details
 * @param params.p_team_id Unique UUID of the team.
 * @param params.p_name Updated team name.
 * @param params.p_home_area Updated locality/area.
 * @param params.p_home_ground Updated home pitch name.
 * @param params.p_about Updated team biography text.
 * @param params.p_is_public Public visibility toggle.
 * @param params.p_logo_path Updated logo avatar storage path.
 * @returns Void upon successful update.
 * @throws {forbidden} If the current user is not the team captain or a designated team admin.
 * @throws {picture_locked} If logo was changed less than 90 days ago.
 * @security Requires team admin or captain role.
 */
export async function updateTeamRpc(params: {
  p_team_id: string;
  p_name?: string;
  p_home_area?: string;
  p_home_ground?: string;
  p_about?: string;
  p_is_public?: boolean;
  p_logo_path?: string;
}): Promise<RpcResponse<void>> {
  const { data, error } = await supabase.rpc('update_team', params);
  return { data, error };
}

/**
 * Retrieves full public or member profile for a specified team, including squad and posts.
 *
 * @summary Get Team Profile
 * @param p_team_id UUID of the team.
 * @returns Structured team profile object with members, statistics, and recent posts.
 */
export async function getTeamProfileRpc(p_team_id: string): Promise<RpcResponse<any>> {
  const { data, error } = await supabase.rpc('get_team_profile', { p_team_id });
  return { data, error };
}

/**
 * Retrieves the full squad roster for a given team.
 *
 * @summary Get Team Squad
 * @param p_team_id UUID of the team.
 * @returns Array of squad members with display names, roles, positions, and ratings.
 */
export async function getTeamSquadRpc(p_team_id: string): Promise<RpcResponse<any[]>> {
  const { data, error } = await supabase.rpc('get_team_squad', { p_team_id });
  return { data: (data as any[]) ?? [], error };
}

/**
 * Lists all teams where the current authenticated user is a captain, admin, or player.
 *
 * @summary List My Teams
 * @returns Array of user teams with member counts, sport icons, and pending requests.
 */
export async function listMyTeamsRpc(): Promise<RpcResponse<any[]>> {
  const { data, error } = await supabase.rpc('list_my_teams');
  return { data: (data as any[]) ?? [], error };
}

/**
 * Generates a shareable team invitation code.
 *
 * @summary Create Team Invite Code
 * @param p_team_id UUID of the team.
 * @param p_ttl_hours Time-to-live in hours (defaults to 72).
 * @param p_max_uses Maximum number of uses before expiration (defaults to 10).
 * @returns 6-8 character alphanumeric invite code.
 * @throws {forbidden} If caller is not team captain or admin.
 * @throws {rate_limited} If invite creation rate limit is exceeded.
 */
export async function createTeamInviteRpc(
  p_team_id: string,
  p_ttl_hours: number = 72,
  p_max_uses: number = 10,
): Promise<RpcResponse<string>> {
  const { data, error } = await supabase.rpc('create_team_invite', {
    p_team_id,
    p_ttl_hours,
    p_max_uses,
  });
  return { data: data as string, error };
}

/**
 * Accepts an invitation code to join a team.
 *
 * @summary Accept Team Invite
 * @param p_code The invitation code.
 * @returns Team ID joined.
 * @throws {rate_limited} When repeatedly guessing invalid invite codes.
 * @throws {team_full} When the squad has reached its 15-player cap.
 * @throws {already_member} If user is already part of this team.
 */
export async function acceptTeamInviteRpc(p_code: string): Promise<RpcResponse<string>> {
  const { data, error } = await supabase.rpc('accept_team_invite', { p_code });
  return { data: data as string, error };
}

/**
 * Transfers team captaincy to another registered member of the squad.
 *
 * @summary Transfer Team Captaincy
 * @param p_team_id UUID of the team.
 * @param p_new_captain UUID of the squad member receiving captaincy.
 * @throws {forbidden} If caller is not the current captain.
 */
export async function transferCaptainRpc(p_team_id: string, p_new_captain: string): Promise<RpcResponse<void>> {
  const { data, error } = await supabase.rpc('transfer_captain', {
    p_team_id,
    p_new_captain,
  });
  return { data, error };
}

/**
 * Allows a player to voluntary exit a team squad.
 *
 * @summary Leave Team
 * @param p_team_id UUID of the team.
 * @throws {transfer_captain_first} If captain tries to leave without assigning a successor.
 */
export async function leaveTeamRpc(p_team_id: string): Promise<RpcResponse<void>> {
  const { data, error } = await supabase.rpc('leave_team', { p_team_id });
  return { data, error };
}

/* ========================================================================== */
/* Challenges & Matches RPCs                                                 */
/* ========================================================================== */

/**
 * Creates an open challenge for opposing teams to accept and schedule a match.
 *
 * @summary Create Open Challenge
 * @param params Challenge configuration
 * @param params.p_team_id UUID of the initiating team.
 * @param params.p_sport_id Sport identifier.
 * @param params.p_skill Skill tier desired for opposition.
 * @param params.p_ground_name Preferred pitch name or area.
 * @param params.p_starts_at ISO string of proposed kickoff time.
 * @param params.p_players_per_side Format (e.g., 5 for futsal, 7 for 7A side, 11 for football).
 * @param params.p_notes Additional ground booking terms or rules.
 * @returns UUID of the created challenge.
 */
export async function createChallengeRpc(params: {
  p_team_id: string;
  p_sport_id: number;
  p_skill: string;
  p_ground_name: string;
  p_starts_at: string;
  p_players_per_side: number;
  p_notes?: string | null;
}): Promise<RpcResponse<string>> {
  const { data, error } = await supabase.rpc('create_challenge', params);
  return { data: data as string, error };
}

/**
 * Cancels an open challenge created by the user's team.
 *
 * @summary Cancel Challenge
 * @param p_challenge_id UUID of the challenge.
 */
export async function cancelChallengeRpc(p_challenge_id: string): Promise<RpcResponse<void>> {
  const { data, error } = await supabase.rpc('cancel_challenge', { p_challenge_id });
  return { data, error };
}

/**
 * Submits the final match score for validation and opponent confirmation.
 *
 * @summary Submit Match Result
 * @param params Result parameters
 * @param params.p_match_id UUID of the match.
 * @param params.p_home_score Score recorded for home team.
 * @param params.p_away_score Score recorded for away team.
 * @param params.p_notes Optional match remarks or summary.
 * @throws {forbidden} If caller is not a verified admin of one of the participating teams.
 * @throws {invalid_state} If match has already been finalized or is not currently active.
 */
export async function submitResultRpc(params: {
  p_match_id: string;
  p_home_score: number;
  p_away_score: number;
  p_notes?: string | null;
}): Promise<RpcResponse<void>> {
  const { data, error } = await supabase.rpc('submit_result', params);
  return { data, error };
}

/**
 * Confirms or disputes a match result submitted by the opposing team.
 *
 * @summary Respond to Match Result
 * @param p_match_id UUID of the match.
 * @param p_accept True to confirm score; false to flag dispute for league moderators.
 */
export async function respondResultRpc(p_match_id: string, p_accept: boolean): Promise<RpcResponse<void>> {
  const { data, error } = await supabase.rpc('respond_result', {
    p_match_id,
    p_accept,
  });
  return { data, error };
}

/**
 * Submits post-match player performance and sportsmanship ratings.
 *
 * @summary Rate Player
 * @param params Player rating scores (1-5 scale)
 * @param params.p_match_id UUID of the completed match.
 * @param params.p_target_id UUID of the rated player.
 * @param params.p_skill Skill score (1-5).
 * @param params.p_teamwork Teamwork score (1-5).
 * @param params.p_punctuality Punctuality score (1-5).
 * @param params.p_sportsmanship Fair play & sportsmanship score (1-5).
 * @param params.p_comment Optional review notes (max 280 characters).
 * @throws {already_rated} If caller has already rated this player for this match.
 * @throws {rating_closed} If rating window (7 days post-match) has elapsed.
 */
export async function ratePlayerRpc(params: {
  p_match_id: string;
  p_target_id: string;
  p_skill: number;
  p_teamwork: number;
  p_punctuality: number;
  p_sportsmanship: number;
  p_comment?: string | null;
}): Promise<RpcResponse<void>> {
  const { data, error } = await supabase.rpc('rate_player', params);
  return { data, error };
}

/* ========================================================================== */
/* Ground Bookings RPCs                                                      */
/* ========================================================================== */

/**
 * Atomically reserves a ground time slot, preventing double-bookings.
 *
 * @summary Book Ground Slot
 * @param params Ground booking details
 * @param params.p_ground_id UUID of the sports ground / turf.
 * @param params.p_date Booking date formatted as YYYY-MM-DD.
 * @param params.p_time_slot Time slot string (e.g., '07:00 AM - 08:00 AM').
 * @param params.p_notes Optional player reservation notes.
 * @returns Booking record UUID.
 * @throws {rate_limited} When exceeding 30 booking requests in 24 hours.
 * @throws {already_booked} When the slot is already taken by another party.
 */
export async function bookGroundRpc(params: {
  p_ground_id: string;
  p_date: string;
  p_time_slot: string;
  p_notes?: string | null;
}): Promise<RpcResponse<string>> {
  const { data, error } = await supabase.rpc('book_ground', params);
  return { data: data as string, error };
}

/**
 * Cancels an existing ground reservation booked by the authenticated user.
 *
 * @summary Cancel Ground Booking
 * @param p_booking_id UUID of the booking record to cancel.
 * @throws {forbidden} If booking does not belong to the caller.
 */
export async function cancelBookingRpc(p_booking_id: string): Promise<RpcResponse<void>> {
  const { data, error } = await supabase.rpc('cancel_booking', { p_booking_id });
  return { data, error };
}

/* ========================================================================== */
/* Messaging, Direct Chats & Moderation                                      */
/* ========================================================================== */

/**
 * Initiates or retrieves an existing 1-on-1 direct conversation with another player.
 *
 * @summary Start Direct Chat
 * @param p_user_id UUID of the other player.
 * @returns Conversation UUID.
 * @throws {forbidden} If either user has blocked the other.
 */
export async function startDirectChatRpc(p_user_id: string): Promise<RpcResponse<string>> {
  const { data, error } = await supabase.rpc('start_direct_chat', { p_user_id });
  return { data: data as string, error };
}

/**
 * Marks a specific message as read by the authenticated user.
 *
 * @summary Mark Message Read
 * @param p_message_id BigInt message record ID.
 */
export async function markMessageReadRpc(p_message_id: number): Promise<RpcResponse<void>> {
  const { data, error } = await supabase.rpc('mark_message_read', { p_message_id });
  return { data, error };
}

/**
 * Blocks a user, preventing them from sending messages or challenging teams.
 *
 * @summary Block User
 * @param p_target_id UUID of user to block.
 */
export async function blockUserRpc(p_target_id: string): Promise<RpcResponse<void>> {
  const { data, error } = await supabase.rpc('block_user', { p_target_id });
  return { data, error };
}

/**
 * Unblocks a previously blocked user.
 *
 * @summary Unblock User
 * @param p_target_id UUID of user to unblock.
 */
export async function unblockUserRpc(p_target_id: string): Promise<RpcResponse<void>> {
  const { data, error } = await supabase.rpc('unblock_user', { p_target_id });
  return { data, error };
}

/**
 * Submits a moderation report for inappropriate content or behavior.
 *
 * @summary Report Inappropriate Content
 * @param params Report parameters
 * @param params.p_target_type Type of item ('user' | 'team' | 'post' | 'rating' | 'message').
 * @param params.p_target_id Identifier of reported item.
 * @param params.p_reason Categorical reason for report.
 * @param params.p_details Additional explanatory context.
 */
export async function reportContentRpc(params: {
  p_target_type: string;
  p_target_id: string;
  p_reason: string;
  p_details?: string | null;
}): Promise<RpcResponse<void>> {
  const { data, error } = await supabase.rpc('report_content', params);
  return { data, error };
}

/* ========================================================================== */
/* Account, GDPR & Administration                                             */
/* ========================================================================== */

/**
 * Exports all user data (matches, teams, messages, ratings, bookings) in compliance with privacy regulations.
 *
 * @summary Export Account Data
 * @returns JSON bundle of user's personal data.
 */
export async function exportMyAccountDataRpc(): Promise<RpcResponse<any>> {
  const { data, error } = await supabase.rpc('export_my_account_data');
  return { data, error };
}

/**
 * Checks if the authenticated user has verified platform administrator privileges.
 *
 * @summary Platform Admin Probe
 * @returns Boolean indicating admin status.
 */
export async function amIPlatformAdminRpc(): Promise<RpcResponse<boolean>> {
  const { data, error } = await supabase.rpc('am_i_platform_admin');
  return { data: Boolean(data), error };
}
