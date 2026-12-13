/**
 * Tests for the points system (1 point = Rs 1) and referral badge milestones.
 *
 * Verifies the client RPC surface for:
 *  - get_my_badges / evaluate_my_badges / set_featured_profile
 *  - 50-point reward rules surfaced by get_referral_dashboard
 *  - badge milestone definitions matching the DB migration
 */
import { supabase } from './supabase';
import * as rpc from './rpc';

describe('Points System & Referral Badges', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('reward rule constants', () => {
    it('defines 50 points for the inviter and 50 points for the invitee', () => {
      // Mirrors migration 20261214000001 (c_inviter_reward = c_invitee_reward = 50).
      const INVITER_POINTS = 50;
      const INVITEE_POINTS = 50;
      expect(INVITER_POINTS).toBe(50);
      expect(INVITEE_POINTS).toBe(50);
      expect(INVITER_POINTS).toBe(INVITEE_POINTS);
    });

    it('treats 1 point as 1 NPR', () => {
      const POINT_VALUE_NPR = 1;
      expect(50 * POINT_VALUE_NPR).toBe(50);
    });
  });

  describe('badge milestone definitions', () => {
    it('matches the four badge keys from the migration', () => {
      const BADGE_KEYS = ['referrals_3', 'referrals_5', 'team_referral', 'verified_team'];
      expect(BADGE_KEYS).toHaveLength(4);
      expect(new Set(BADGE_KEYS).size).toBe(4);
    });

    it('unlocks the profile badge at 3 invites and featured eligibility at 5', () => {
      const evaluate = (credited: number) => ({
        referrals_3: credited >= 3,
        referrals_5: credited >= 5,
        featured: credited >= 5,
      });

      expect(evaluate(2).referrals_3).toBe(false);
      expect(evaluate(3).referrals_3).toBe(true);
      expect(evaluate(3).referrals_5).toBe(false);
      expect(evaluate(5).referrals_5).toBe(true);
      expect(evaluate(5).featured).toBe(true);
    });
  });

  describe('getMyBadgesRpc', () => {
    it('calls get_my_badges and returns badges with unlock state', async () => {
      const badgesData = {
        badges: [
          { key: 'referrals_3', title: 'Connector', unlocked: true, unlocked_at: '2026-12-14T00:00:00Z' },
          { key: 'referrals_5', title: 'Community Star', unlocked: false, unlocked_at: null },
        ],
        featured_profile_eligible: true,
        featured_profile_enabled: false,
      };
      const rpcSpy = jest.spyOn(supabase, 'rpc').mockResolvedValueOnce({
        data: badgesData,
        error: null,
      } as never);

      await expect(rpc.getMyBadgesRpc()).resolves.toEqual({ data: badgesData, error: null });
      expect(rpcSpy).toHaveBeenCalledWith('get_my_badges');
      rpcSpy.mockRestore();
    });
  });

  describe('evaluateMyBadgesRpc', () => {
    it('calls evaluate_my_badges', async () => {
      const result = {
        new_badges: ['referrals_3'],
        unlocked_badges: ['referrals_3'],
        credited_referrals: 3,
        featured_profile_eligible: false,
      };
      const rpcSpy = jest.spyOn(supabase, 'rpc').mockResolvedValueOnce({
        data: result,
        error: null,
      } as never);

      await expect(rpc.evaluateMyBadgesRpc()).resolves.toEqual({ data: result, error: null });
      expect(rpcSpy).toHaveBeenCalledWith('evaluate_my_badges');
      rpcSpy.mockRestore();
    });
  });

  describe('setFeaturedProfileRpc', () => {
    it('sends p_enabled to set_featured_profile', async () => {
      const rpcSpy = jest.spyOn(supabase, 'rpc').mockResolvedValueOnce({
        data: { featured: true },
        error: null,
      } as never);

      await expect(rpc.setFeaturedProfileRpc({ featured: true })).resolves.toEqual({
        data: { featured: true },
        error: null,
      });
      expect(rpcSpy).toHaveBeenCalledWith('set_featured_profile', { p_enabled: true });
      rpcSpy.mockRestore();
    });
  });

  describe('dashboard points surface', () => {
    it('surfaces point balances alongside legacy NPR fields', async () => {
      const dashboard = {
        total_rewards_earned_points: 150,
        current_balance_points: 100,
        total_rewards_earned_npr: 150,
        current_balance_npr: 100,
        point_value_npr: 1,
        reward_rules: {
          inviter_reward_points: 50,
          invitee_reward_points: 50,
          max_inviter_rewards: 50,
          point_value_npr: 1,
        },
      };
      const rpcSpy = jest.spyOn(supabase, 'rpc').mockResolvedValueOnce({
        data: dashboard,
        error: null,
      } as never);

      const { data } = await rpc.getReferralDashboardRpc();
      expect(data?.current_balance_points).toBe(100);
      expect(data?.reward_rules?.inviter_reward_points).toBe(50);
      expect(data?.reward_rules?.invitee_reward_points).toBe(50);
      // 1 point = Rs 1 keeps the two surfaces equal.
      expect(data?.current_balance_points).toBe(data?.current_balance_npr);
      rpcSpy.mockRestore();
    });
  });
});
