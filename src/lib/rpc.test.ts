import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as rpc from './rpc';
import { supabase } from './supabase';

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
    expect(typeof rpc.cancelJoinRequestRpc).toBe('function');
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

  it('routes the legacy auth invitation helper through the RPC without direct table writes', () => {
    const authSource = readFileSync(join(process.cwd(), 'src/lib/auth.ts'), 'utf8');
    const helperStart = authSource.indexOf('const sendInvitationCode = async (');
    const helperEnd = authSource.indexOf('// Verify invitation code', helperStart);
    expect(helperStart).toBeGreaterThanOrEqual(0);
    expect(helperEnd).toBeGreaterThan(helperStart);
    const helperSource = authSource.slice(helperStart, helperEnd);
    expect(helperSource).toContain('await createReferralInvitationRpc(');
    expect(helperSource).not.toMatch(/\.from\(["']invitation_codes["']\)/);
  });

  it('creates referral invitations through the authenticated RPC', async () => {
    const invitation = {
      id: 'invite-id',
      referral_code: 'NSL-ABCD-2345',
      code: '123456',
      recipient_phone: '+9779800000001',
      recipient_name: 'Friend',
      expires_at: '2026-12-18T00:00:00Z',
      inviter_name: 'Player',
    };
    const rpcSpy = jest.spyOn(supabase, 'rpc').mockResolvedValueOnce({
      data: invitation,
      error: null,
    } as never);

    await expect(rpc.createReferralInvitationRpc({
      p_recipient_phone: '+9779800000001',
      p_recipient_name: 'Friend',
    })).resolves.toEqual({ data: invitation, error: null });
    expect(rpcSpy).toHaveBeenCalledWith('create_referral_invitation', {
      p_recipient_phone: '+9779800000001',
      p_recipient_name: 'Friend',
    });
    rpcSpy.mockRestore();
  });

  it('passes p_user_id to block_user and unblock_user RPCs', async () => {
    const rpcSpy = jest.spyOn(supabase, 'rpc').mockResolvedValue({ data: null, error: null } as never);
    await rpc.blockUserRpc('user-target-1');
    expect(rpcSpy).toHaveBeenCalledWith('block_user', { p_user_id: 'user-target-1' });
    await rpc.unblockUserRpc('user-target-1');
    expect(rpcSpy).toHaveBeenCalledWith('unblock_user', { p_user_id: 'user-target-1' });
    rpcSpy.mockRestore();
  });

  it('passes p_request_id to cancel_join_request RPC', async () => {
    const rpcSpy = jest.spyOn(supabase, 'rpc').mockResolvedValueOnce({ data: null, error: null } as never);
    await expect(rpc.cancelJoinRequestRpc('req-uuid-123')).resolves.toEqual({ data: null, error: null });
    expect(rpcSpy).toHaveBeenCalledWith('cancel_join_request', { p_request_id: 'req-uuid-123' });
    rpcSpy.mockRestore();
  });
});
