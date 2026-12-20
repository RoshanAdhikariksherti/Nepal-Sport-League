import type { RouteKey } from '@/hooks/use-app-navigation';

export type NotificationRouteTarget = {
  screen: RouteKey;
  params?: Record<string, string>;
};

function readString(data: Record<string, unknown>, key: string): string | undefined {
  const value = data[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

/**
 * Resolves a notification's kind + data payload into an app navigation target.
 * Shared by in-app notification taps and OS push-notification tap handlers.
 */
export function resolveNotificationRoute(
  kind: string | undefined,
  rawData?: Record<string, unknown> | null,
): NotificationRouteTarget {
  const data = rawData ?? {};
  const resolvedKind = (kind ?? readString(data, 'kind') ?? '').toLowerCase();

  const challengeId = readString(data, 'challenge_id');
  if (challengeId) {
    return { screen: 'ChallengeDetail', params: { id: challengeId } };
  }

  const conversationId = readString(data, 'conversation_id');
  if (conversationId) {
    return { screen: 'MatchChat', params: { conversationId } };
  }

  const matchId = readString(data, 'match_id');
  if (matchId) {
    if (resolvedKind.includes('result')) {
      return { screen: 'MatchResultSubmit', params: { matchId } };
    }
    if (resolvedKind.includes('chat')) {
      return { screen: 'MatchChat', params: { matchId } };
    }
    return { screen: 'MatchDetails', params: { id: matchId } };
  }

  if (resolvedKind === 'team_invite' || resolvedKind === 'league_invite') {
    return { screen: 'TeamInvite' };
  }

  const teamId = readString(data, 'team_id');
  if (teamId) {
    return { screen: 'TeamProfileDetail', params: { id: teamId } };
  }

  if (resolvedKind.includes('referral')) {
    return { screen: 'SendInvitation' };
  }

  const followerId = readString(data, 'follower_id') ?? readString(data, 'user_id');
  if (followerId && resolvedKind.includes('follow')) {
    return { screen: 'SinglePlayerProfile', params: { id: followerId } };
  }

  if (resolvedKind.includes('match')) {
    return { screen: 'MyMatches' };
  }

  return { screen: 'AppNotifications' };
}
