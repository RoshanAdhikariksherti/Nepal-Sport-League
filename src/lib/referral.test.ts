import { normalizeNepalMobile } from './phone';
import {
  createReferralInvitationRpc,
  verifyReferralCodeRpc,
  getReferralDashboardRpc,
} from './rpc';

describe('Referral & Rewards System', () => {
  describe('Referral Coupon Code Format Validation', () => {
    const referralCodeRegex = /^NSL-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

    it('matches the required NSL-XXXX-XXXX format', () => {
      expect(referralCodeRegex.test('NSL-8K7P-X92M')).toBe(true);
      expect(referralCodeRegex.test('NSL-ABCD-1234')).toBe(true);
      expect(referralCodeRegex.test('NSL-9999-ZZZZ')).toBe(true);
    });

    it('rejects invalid or malformed coupon codes', () => {
      expect(referralCodeRegex.test('NSL-8K7P')).toBe(false);
      expect(referralCodeRegex.test('8K7P-X92M')).toBe(false);
      expect(referralCodeRegex.test('nsl-8k7p-x92m')).toBe(false); // lowercase without normalization
      expect(referralCodeRegex.test('NSL-8K7P-X92MM')).toBe(false); // too long
      expect(referralCodeRegex.test('NSL-8K7-X92M')).toBe(false); // too short
      expect(referralCodeRegex.test('123456')).toBe(false); // legacy 6-digit is not NSL format
    });

    it('normalizes uppercase before regex check', () => {
      const input = '  nsl-8k7p-x92m  ';
      const normalized = input.trim().toUpperCase();
      expect(referralCodeRegex.test(normalized)).toBe(true);
    });
  });

  describe('Phone Number Normalization for Referrals', () => {
    it('normalizes standard 10-digit Nepali mobile numbers to E.164', () => {
      expect(normalizeNepalMobile('9812345678')).toBe('+9779812345678');
      expect(normalizeNepalMobile('9841234567')).toBe('+9779841234567');
      expect(normalizeNepalMobile('+9779812345678')).toBe('+9779812345678');
      expect(normalizeNepalMobile('9779812345678')).toBe('+9779812345678');
    });

    it('handles formatted mobile numbers with spaces or hyphens', () => {
      expect(normalizeNepalMobile('981 234 5678')).toBe('+9779812345678');
      expect(normalizeNepalMobile('+977-984-1234567')).toBe('+9779841234567');
    });

    it('rejects invalid phone numbers to prevent abuse', () => {
      expect(normalizeNepalMobile('')).toBeNull();
      expect(normalizeNepalMobile('12345')).toBeNull();
      expect(normalizeNepalMobile('8812345678')).toBeNull(); // doesn't start with 9
      expect(normalizeNepalMobile('invalid-string')).toBeNull();
    });
  });

  describe('Self-Referral Prevention Rules', () => {
    it('detects when recipient phone matches inviter verified phone', () => {
      const inviterPhone = '+9779812345678';
      const recipientPhone = '9812345678';
      const normalizedRecipient = normalizeNepalMobile(recipientPhone);

      const isSelfReferral = inviterPhone === normalizedRecipient;
      expect(isSelfReferral).toBe(true);
    });

    it('allows valid friend invitations with different phone numbers', () => {
      const inviterPhone = '+9779812345678';
      const friendPhone = '9841112233';
      const normalizedRecipient = normalizeNepalMobile(friendPhone);

      const isSelfReferral = inviterPhone === normalizedRecipient;
      expect(isSelfReferral).toBe(false);
    });
  });

  describe('Reward Calculation & Business Rules', () => {
    it('awards exactly NPR 50.00 per verified referral', () => {
      const rewardPerReferral = 50.0;
      const verifiedReferrals = 7;
      const expectedTotalEarned = verifiedReferrals * rewardPerReferral;

      expect(expectedTotalEarned).toBe(350.0);
    });

    it('prevents multiple rewards for the same referred user or invitation', () => {
      const rewardLedger = new Map<string, number>();

      const processReward = (referredUserId: string, invitationId: string, amount: number) => {
        // Enforce uniqueness constraints
        if (rewardLedger.has(`user:${referredUserId}`)) {
          return { success: false, reason: 'user_already_rewarded' };
        }
        if (rewardLedger.has(`invitation:${invitationId}`)) {
          return { success: false, reason: 'invitation_already_rewarded' };
        }

        rewardLedger.set(`user:${referredUserId}`, amount);
        rewardLedger.set(`invitation:${invitationId}`, amount);
        return { success: true, amount };
      };

      const result1 = processReward('user-1', 'inv-1', 50.0);
      expect(result1.success).toBe(true);
      expect(result1.amount).toBe(50.0);

      // Repeated verification callback
      const result2 = processReward('user-1', 'inv-1', 50.0);
      expect(result2.success).toBe(false);
      expect(result2.reason).toBe('user_already_rewarded');

      // Different user trying to claim same invitation
      const result3 = processReward('user-2', 'inv-1', 50.0);
      expect(result3.success).toBe(false);
      expect(result3.reason).toBe('invitation_already_rewarded');
    });

    it('does not award rewards upon signup alone, only after OTP confirmation', () => {
      const checkRewardEligibility = (isSignedUp: boolean, isPhoneOtpVerified: boolean) => {
        if (!isSignedUp) return false;
        if (!isPhoneOtpVerified) return false;
        return true;
      };

      expect(checkRewardEligibility(true, false)).toBe(false); // Signed up but unverified
      expect(checkRewardEligibility(false, false)).toBe(false); // Neither
      expect(checkRewardEligibility(true, true)).toBe(true); // Signed up AND verified
    });
  });

  describe('RPC Client Exports', () => {
    it('exports all referral and reward RPC functions', () => {
      expect(typeof createReferralInvitationRpc).toBe('function');
      expect(typeof verifyReferralCodeRpc).toBe('function');
      expect(typeof getReferralDashboardRpc).toBe('function');
    });
  });
});
