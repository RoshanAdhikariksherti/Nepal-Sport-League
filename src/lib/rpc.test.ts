import * as rpc from './rpc';

describe('RPC Client Library', () => {
  it('exports all team management RPC methods', () => {
    expect(typeof rpc.createTeamRpc).toBe('function');
    expect(typeof rpc.updateTeamRpc).toBe('function');
    expect(typeof rpc.getTeamProfileRpc).toBe('function');
    expect(typeof rpc.getTeamSquadRpc).toBe('function');
    expect(typeof rpc.listMyTeamsRpc).toBe('function');
    expect(typeof rpc.createTeamInviteRpc).toBe('function');
    expect(typeof rpc.acceptTeamInviteRpc).toBe('function');
    expect(typeof rpc.transferCaptainRpc).toBe('function');
    expect(typeof rpc.leaveTeamRpc).toBe('function');
  });

  it('exports all challenge and match RPC methods', () => {
    expect(typeof rpc.createChallengeRpc).toBe('function');
    expect(typeof rpc.cancelChallengeRpc).toBe('function');
    expect(typeof rpc.submitResultRpc).toBe('function');
    expect(typeof rpc.respondResultRpc).toBe('function');
    expect(typeof rpc.ratePlayerRpc).toBe('function');
  });

  it('exports ground and booking RPC methods', () => {
    expect(typeof rpc.bookGroundRpc).toBe('function');
    expect(typeof rpc.cancelBookingRpc).toBe('function');
  });

  it('exports messaging, moderation, and admin RPC methods', () => {
    expect(typeof rpc.startDirectChatRpc).toBe('function');
    expect(typeof rpc.markMessageReadRpc).toBe('function');
    expect(typeof rpc.blockUserRpc).toBe('function');
    expect(typeof rpc.unblockUserRpc).toBe('function');
    expect(typeof rpc.reportContentRpc).toBe('function');
    expect(typeof rpc.exportMyAccountDataRpc).toBe('function');
    expect(typeof rpc.amIPlatformAdminRpc).toBe('function');
  });

  it('exports referral and rewards RPC methods', () => {
    expect(typeof rpc.createReferralInvitationRpc).toBe('function');
    expect(typeof rpc.verifyReferralCodeRpc).toBe('function');
    expect(typeof rpc.getReferralDashboardRpc).toBe('function');
  });
});
