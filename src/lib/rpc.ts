/**
 * Typed and Documented Remote Procedure Call (RPC) Client for Nepal Sport League
 *
 * All RPC functions are fully typed with JSDoc describing parameters, return values,
 * database roles, rate limits, and known error codes.
 */

import { supabase } from './supabase';
import {
  invalidateTeams,
  invalidateChallenges,
  invalidateMatches,
  invalidatePlayers,
  invalidateLiveScores,
} from './queries';

export interface RpcResponse<T = unknown> {
  data: T | null;
  error: Error | null;
}

/* ========================================================================== */
/* Team Management RPCs                                                      */
/* ========================================================================== */

/**
 * Creates a new sports team with the authenticated user designated as team admin.
 *
 * @summary Create Team
 * @param params Parameters for creating the team
 * @param params.p_name The unique name for the team (3-40 characters).
 * @param params.p_sport_id The ID of the sport this team plays.
 * @param params.p_home_area The locality/neighborhood in Nepal (2-60 characters, e.g., 'Jhamsikhel, Lalitpur').
 * @param params.p_about Optional team biography or description (up to 280 characters).
 * @param params.p_team_size Maximum number of squad members (sport-specific min..max, 1..30).
 * @param params.p_is_public Whether the team appears in public searches (defaults to true).
 * @param params.p_home_lat Optional latitude (-90..90, rounded to 2 decimals; must be paired with p_home_lng).
 * @param params.p_home_lng Optional longitude (-180..180, rounded to 2 decimals; must be paired with p_home_lat).
 * @param params.p_skill Optional skill tier ('beginner' | 'intermediate' | 'pro', defaults to 'intermediate').
 * @param params.p_home_ground Optional home ground name (up to 80 characters).
 * @returns UUID of the newly created team.
 * @throws {unauthenticated} When called without an active user session.
 * @throws {name_taken} When a team with the same name already exists.
 * @throws {limit_reached} When the user already administers 5 active teams.
 * @throws {validation} When name, size, sport ID, or coordinates are outside valid ranges.
 * @security Requires authenticated user. Enforces rate limiting (3 teams / 24 hours).
 */
export async function createTeamRpc(params: {
  p_name: string;
  p_sport_id: number;
  p_home_area: string;
  p_about?: string | null;
  p_team_size: number;
  p_is_public?: boolean;
  p_home_lat?: number | null;
  p_home_lng?: number | null;
  p_skill?: 'beginner' | 'intermediate' | 'pro';
  p_home_ground?: string | null;
}): Promise<RpcResponse<string>> {
  const { data, error } = await supabase.rpc('create_team', {
    ...params,
    p_about: params.p_about ?? null,
  });
  if (!error) { invalidateTeams(); invalidatePlayers(); }
  return { data: data as string, error };
}

/**
 * Updates an existing team's profile details.
 *
 * @summary Update Team Profile
 * @param params Team update details
 * @param params.p_team_id Unique UUID of the team.
 * @param params.p_name Updated team name (3-40 characters).
 * @param params.p_home_area Updated locality/area (2-60 characters).
 * @param params.p_about Updated team biography text (up to 280 characters).
 * @param params.p_team_size Team capacity (sport-specific min..max, at least current member count).
 * @param params.p_is_public Public visibility toggle.
 * @param params.p_logo_path Updated logo avatar storage path (must match team-id folder).
 * @param params.p_home_lat Optional updated latitude.
 * @param params.p_home_lng Optional updated longitude.
 * @param params.p_skill Skill level tier ('beginner' | 'intermediate' | 'pro').
 * @param params.p_home_ground Updated home pitch name (up to 80 characters).
 * @param params.p_cover_path Optional team cover storage path (must match team-id folder).
 * @param params.p_clear_cover Optional flag to clear the existing team cover image.
 * @returns Void upon successful update.
 * @throws {forbidden} If the caller is not the team captain/admin or a platform admin.
 * @throws {picture_locked} If logo was changed less than 90 days ago.
 * @throws {validation} When capacity is below current member count or inputs are out of bounds.
 * @security Requires team admin/captain role or platform admin. Rate-limited to 30 updates / day.
 */
export async function updateTeamRpc(params: {
  p_team_id: string;
  p_name: string;
  p_home_area: string;
  p_about: string | null;
  p_team_size: number;
  p_is_public: boolean;
  p_logo_path?: string | null;
  p_home_lat?: number | null;
  p_home_lng?: number | null;
  p_skill?: 'beginner' | 'intermediate' | 'pro' | null;
  p_home_ground?: string | null;
  p_cover_path?: string | null;
  p_clear_cover?: boolean;
}): Promise<RpcResponse<void>> {
  const { data, error } = await supabase.rpc('update_team', params);
  if (!error) { invalidateTeams(); invalidatePlayers(); }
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
  if (!error) { invalidateTeams(); invalidatePlayers(); }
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
  if (!error) { invalidateTeams(); invalidatePlayers(); }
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
  if (!error) { invalidateTeams(); invalidatePlayers(); }
  return { data, error };
}

/**
 * Cancels the caller's own pending join request for a team.
 *
 * @summary Cancel Join Request
 * @param p_request_id UUID of the pending join request.
 * @throws {not_found} If the request does not exist, belongs to another user, or is no longer pending.
 */
export async function cancelJoinRequestRpc(p_request_id: string): Promise<RpcResponse<void>> {
  const { data, error } = await supabase.rpc('cancel_join_request', { p_request_id });
  if (!error) { invalidateTeams(); }
  return { data, error };
}

/* ========================================================================== */
/* Challenges & Matches RPCs                                                 */
/* ========================================================================== */

/**
 * Creates an open (or, with p_target_team_id, directed) challenge.
 *
 * @summary Create Challenge
 * @param params Challenge configuration.
 * @param params.p_team_id UUID of the initiating team.
 * @param params.p_ground_id UUID of a known ground, or null for a custom/pasted location.
 * @param params.p_ground_name Ground name (required when p_ground_id is null).
 * @param params.p_lat / params.p_lng Custom venue coordinates (when p_ground_id is null).
 * @param params.p_starts_at ISO string of the proposed kickoff time.
 * @param params.p_players_per_side Format (e.g. 5 for futsal, 11 for football).
 * @param params.p_skill Skill tier desired for opposition.
 * @param params.p_notes Optional notes / kit / rules.
 * @param params.p_target_team_id Optional: direct the challenge to a specific team.
 * @returns UUID of the created challenge.
 */
export async function createChallengeRpc(params: {
  p_team_id: string;
  p_ground_id: string | null;
  p_ground_name: string | null;
  p_lat: number | null;
  p_lng: number | null;
  p_starts_at: string;
  p_players_per_side: number;
  p_skill: 'beginner' | 'intermediate' | 'pro';
  p_notes?: string | null;
  p_target_team_id?: string | null;
}): Promise<RpcResponse<string>> {
  const { data, error } = await supabase.rpc('create_challenge', params);
  if (!error) invalidateChallenges();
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
  if (!error) { invalidateChallenges(); invalidateMatches(); }
  return { data, error };
}

/**
 * Submits the final match score for validation and opponent confirmation.
 *
 * @summary Submit Match Result
 * @param params Result parameters.
 * @param params.p_match_id UUID of the match.
 * @param params.p_a_primary / params.p_a_secondary Team A primary (e.g. goals) and secondary (e.g. runs/overs) score.
 * @param params.p_b_primary / params.p_b_secondary Team B primary and secondary score.
 * @param params.p_no_result Flag the match as having no result.
 * @param params.p_notes Optional match remarks or summary.
 * @throws {forbidden} If caller is not a verified admin of one of the participating teams.
 * @throws {invalid_state} If the match has already been finalized or is not currently active.
 */
export async function submitResultRpc(params: {
  p_match_id: string;
  p_a_primary: number;
  p_a_secondary: number | null;
  p_b_primary: number;
  p_b_secondary: number | null;
  p_no_result?: boolean;
  p_notes?: string | null;
}): Promise<RpcResponse<void>> {
  const { data, error } = await supabase.rpc('submit_result', params);
  if (!error) { invalidateMatches(); invalidateTeams(); }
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
  if (!error) { invalidateMatches(); invalidateTeams(); }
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
  const { p_target_id, ...rest } = params;
  const { data, error } = await supabase.rpc('rate_player', {
    ...rest,
    p_ratee: p_target_id,
  });
  if (!error) invalidatePlayers();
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
 * @param p_user_id UUID of user to block.
 */
export async function blockUserRpc(p_user_id: string): Promise<RpcResponse<void>> {
  const { data, error } = await supabase.rpc('block_user', { p_user_id });
  return { data, error };
}

/**
 * Unblocks a previously blocked user.
 *
 * @summary Unblock User
 * @param p_user_id UUID of user to unblock.
 */
export async function unblockUserRpc(p_user_id: string): Promise<RpcResponse<void>> {
  const { data, error } = await supabase.rpc('unblock_user', { p_user_id });
  return { data, error };
}

/**
 * Submits a moderation report for inappropriate content or behavior.
 *
 * @summary Report Inappropriate Content
 * @param params Report parameters
 * @param params.p_type Type of item ('user' | 'team' | 'post' | 'rating' | 'message').
 * @param params.p_target_id Identifier of reported item.
 * @param params.p_reason Categorical reason for report.
 * @param params.p_details Additional explanatory context.
 */
export async function reportContentRpc(params: {
  p_type: string;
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

// Note: export_my_account_data() is revoked from `authenticated` (20261226000004).
// Account data exports must go through the step-up-verified `export-account-data`
// Edge Function, which invokes the service_role-only `export_account_data_for_user`.

/**
 * Records the user's acceptance of the current Terms of Service version.
 *
 * @summary Accept Terms
 * @param p_version Version identifier of the accepted terms (1-20 chars, e.g. '2026-12').
 * @throws {unauthenticated} When called without an active user session.
 * @security SECURITY DEFINER; updates only the caller's own profiles row.
 */
export async function acceptTermsRpc(p_version: string): Promise<RpcResponse<void>> {
  const { data, error } = await supabase.rpc('accept_terms', { p_version });
  return { data, error };
}

/**
 * Sets or updates the real-time live score for an active scheduled match.
 *
 * @summary Publish Live Match Score
 * @param params Score parameters
 * @param params.p_match_id UUID of the match.
 * @param params.p_a_primary Primary score for team A (e.g. goals, runs).
 * @param params.p_a_secondary Optional secondary score for team A (e.g. wickets).
 * @param params.p_b_primary Primary score for team B.
 * @param params.p_b_secondary Optional secondary score for team B.
 * @param params.p_status_text Optional match status text (e.g. '1st Half - 32''', 'Over 14.2').
 * @param params.p_is_live Whether the match is actively in-play (defaults to true).
 * @security Only match team captains/admins or platform administrators can call this.
 */
export async function setLiveScoreRpc(params: {
  p_match_id: string;
  p_a_primary: number;
  p_a_secondary?: number | null;
  p_b_primary: number;
  p_b_secondary?: number | null;
  p_status_text?: string | null;
  p_is_live?: boolean;
}): Promise<RpcResponse<void>> {
  const { data, error } = await supabase.rpc('set_live_score', params);
  if (!error) invalidateLiveScores();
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

/* ========================================================================== */
/* Referral & Rewards RPCs                                                   */
/* ========================================================================== */

export interface ReferralInvitationResult {
  id: string;
  referral_code: string;
  code: string;
  recipient_phone: string;
  recipient_name: string;
  expires_at: string;
  inviter_name: string;
  is_existing?: boolean;
}

export interface ReferralCodeVerification {
  id: string;
  referral_code: string;
  inviter_name: string;
  expires_at: string;
  is_valid: boolean;
}

export type ReferralAttributionStatus = 'pending' | 'credited' | 'void';

export interface CompleteOnboardingResult {
  onboarding_completed: true;
  referral_status: ReferralAttributionStatus | null;
}

export interface ReferralDashboardData {
  total_friends_invited: number;
  successful_referrals: number;
  pending_invitations: number;
  pending_referrals?: number;
  total_rewards_earned_npr: number;
  current_balance_npr: number;
  total_rewards_earned_points: number;
  current_balance_points: number;
  point_value_npr: number;
  inviter_name: string;
  inviter_phone?: string | null;
  active_referral_code: string;
  default_message: string;
  onboarding_completed?: boolean;
  my_referral?: {
    referral_code: string | null;
    status: ReferralAttributionStatus;
    void_reason: string | null;
  } | null;
  reward_rules?: {
    inviter_reward_points: number;
    invitee_reward_points: number;
    max_inviter_rewards: number;
    point_value_npr: number;
  };
  badges?: {
    key: string;
    title: string;
    unlocked: boolean;
  }[];
  /** Max credited referrals sharing a single team (Team Builder badge, goal 3). */
  team_referral_progress?: number;
  /** 1 when the user captains a 5+ member team that has played a match (goal 1). */
  verified_team_progress?: number;
  invitations: {
    id: string;
    referral_code: string;
    recipient_name: string;
    recipient_phone_masked: string;
    status: 'rewarded' | 'pending' | 'expired' | 'redeemed';
    reward_amount?: number | null;
    created_at: string;
    expires_at: string;
  }[];
  reward_transactions: {
    id: string;
    amount_npr: number;
    amount_points?: number;
    referral_code: string;
    status: 'credited' | 'reversed';
    beneficiary_role?: 'inviter' | 'invitee';
    created_at: string;
    referred_user_name: string;
  }[];
}

export interface ReferralBadge {
  key: string;
  title: string;
  description: string;
  icon: string;
  threshold: number;
  unlocked: boolean;
  unlocked_at?: string | null;
}

export interface MyBadgesData {
  badges: ReferralBadge[];
  featured_profile_eligible: boolean;
  featured_profile_enabled: boolean;
}

export interface EvaluateBadgesResult {
  new_badges: string[];
  unlocked_badges: string[];
  credited_referrals: number;
  featured_profile_eligible: boolean;
}

/**
 * Marks the current user's profile setup as finished. The server then credits
 * any referral whose invitee is now fully qualified (verified phone + onboarding).
 * Idempotent: safe to call more than once.
 *
 * @summary Complete Onboarding
 */
export async function completeOnboardingRpc(): Promise<RpcResponse<CompleteOnboardingResult>> {
  const { data, error } = await supabase.rpc('complete_onboarding');
  return { data: data as CompleteOnboardingResult, error };
}

/**
 * Creates a unique referral invitation code for inviting a friend.
 *
 * @summary Create Referral Invitation
 * @param params Parameters for the invitation
 * @param params.p_recipient_phone Recipient's phone number
 * @param params.p_recipient_name Optional recipient's name
 */
export async function createReferralInvitationRpc(params: {
  p_recipient_phone: string;
  p_recipient_name?: string | null;
}): Promise<RpcResponse<ReferralInvitationResult>> {
  const { data, error } = await supabase.rpc('create_referral_invitation', params);
  return { data: data as ReferralInvitationResult, error };
}

/**
 * Verifies a referral code during signup or onboarding.
 *
 * @summary Verify Referral Code
 * @param params Parameter with the code
 * @param params.p_code The referral code to check (e.g. NSL-8K7P-X92M)
 */
export async function verifyReferralCodeRpc(params: {
  p_code: string;
}): Promise<RpcResponse<ReferralCodeVerification>> {
  const { data, error } = await supabase.rpc('verify_referral_code', params);
  const row = Array.isArray(data) ? data[0] : data;
  return { data: row as ReferralCodeVerification, error };
}

/**
 * Fetches the user's complete referral stats, reward balance, and transaction history.
 *
 * @summary Get Referral Dashboard
 */
export async function getReferralDashboardRpc(): Promise<RpcResponse<ReferralDashboardData>> {
  const { data, error } = await supabase.rpc('get_referral_dashboard');
  return { data: data as ReferralDashboardData, error };
}

/**
 * Fetches the current user's referral badges with unlock state, plus
 * featured-profile eligibility.
 *
 * @summary Get My Badges
 */
export async function getMyBadgesRpc(): Promise<RpcResponse<MyBadgesData>> {
  const { data, error } = await supabase.rpc('get_my_badges');
  return { data: data as MyBadgesData, error };
}

/**
 * Re-evaluates badge milestones from real data (credited referrals, teams,
 * matches). Idempotent; returns newly unlocked badge keys.
 *
 * @summary Evaluate My Badges
 */
export async function evaluateMyBadgesRpc(): Promise<RpcResponse<EvaluateBadgesResult>> {
  const { data, error } = await supabase.rpc('evaluate_my_badges');
  return { data: data as EvaluateBadgesResult, error };
}

/**
 * Turns the "featured profile" flag on/off. Requires 5+ successful referrals.
 *
 * @summary Set Featured Profile
 * @param params.featured true to appear as a featured player
 */
export async function setFeaturedProfileRpc(params: {
  featured: boolean;
}): Promise<RpcResponse<{ featured: boolean }>> {
  const { data, error } = await supabase.rpc('set_featured_profile', {
    p_enabled: params.featured,
  });
  return { data: data as { featured: boolean }, error };
}

