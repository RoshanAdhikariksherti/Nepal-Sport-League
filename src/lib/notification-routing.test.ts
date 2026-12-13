import { resolveNotificationRoute } from './notification-routing';

describe('resolveNotificationRoute', () => {
  it('routes challenge notifications to ChallengeDetail', () => {
    expect(resolveNotificationRoute('challenge_received', { challenge_id: 'ch-1' })).toEqual({
      screen: 'ChallengeDetail',
      params: { id: 'ch-1' },
    });
  });

  it('routes match result notifications to MatchResultSubmit', () => {
    expect(resolveNotificationRoute('match_result_pending', { match_id: 'm-1' })).toEqual({
      screen: 'MatchResultSubmit',
      params: { matchId: 'm-1' },
    });
  });

  it('routes match chat notifications to MatchChat with matchId', () => {
    expect(resolveNotificationRoute('match_chat', { match_id: 'm-2' })).toEqual({
      screen: 'MatchChat',
      params: { matchId: 'm-2' },
    });
  });

  it('routes direct/conversation chat notifications to MatchChat with conversationId', () => {
    expect(resolveNotificationRoute('chat_message', { conversation_id: 'conv-1' })).toEqual({
      screen: 'MatchChat',
      params: { conversationId: 'conv-1' },
    });
  });

  it('routes generic match notifications to MatchDetails', () => {
    expect(resolveNotificationRoute('match_scheduled', { match_id: 'm-3' })).toEqual({
      screen: 'MatchDetails',
      params: { id: 'm-3' },
    });
  });

  it('routes team notifications to TeamProfileDetail', () => {
    expect(resolveNotificationRoute('join_request', { team_id: 't-1' })).toEqual({
      screen: 'TeamProfileDetail',
      params: { id: 't-1' },
    });
  });

  it('routes team_invite and league_invite notifications to TeamInvite', () => {
    expect(resolveNotificationRoute('team_invite', { team_id: 't-1', invite_id: 'inv-1' })).toEqual({
      screen: 'TeamInvite',
    });
    expect(resolveNotificationRoute('league_invite', { league_id: 'l-1', team_id: 't-1' })).toEqual({
      screen: 'TeamInvite',
    });
  });

  it('routes referral reward notifications to SendInvitation', () => {
    expect(resolveNotificationRoute('referral_reward', {})).toEqual({
      screen: 'SendInvitation',
    });
  });

  it('routes follow notifications to SinglePlayerProfile when follower_id or user_id is present', () => {
    expect(resolveNotificationRoute('new_follower', { follower_id: 'u-1' })).toEqual({
      screen: 'SinglePlayerProfile',
      params: { id: 'u-1' },
    });
  });

  it('routes match kind without match_id to MyMatches', () => {
    expect(resolveNotificationRoute('match_reminder', {})).toEqual({
      screen: 'MyMatches',
    });
  });

  it('falls back to AppNotifications for unknown payloads', () => {
    expect(resolveNotificationRoute('general', {})).toEqual({
      screen: 'AppNotifications',
    });
  });

  it('reads kind from data when top-level kind is omitted (push tap payload)', () => {
    expect(resolveNotificationRoute(undefined, { kind: 'chat_message', conversation_id: 'conv-9' })).toEqual({
      screen: 'MatchChat',
      params: { conversationId: 'conv-9' },
    });
  });
});
