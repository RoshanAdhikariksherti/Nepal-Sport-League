# Referral rewards

Source of truth: `supabase/migrations/20261119000001_referral_rewards_system.sql`,
`supabase/migrations/20261213000001_referral_onboarding_gate_and_invitee_rewards.sql`, and
`supabase/migrations/20261214000001_points_system_and_referral_badges.sql` (points + badges).

## Referral code

- Every user has one stable code, format `NSL-XXXX-XXXX` (31-character charset, no `0/O/1/I/L`).
- It is created on first use and never changes (`public.user_referral_codes`).
- Per-invitation codes (`invitation_codes`, SMS invitations) still exist and also count as referrals.

## Flow

1. **Invite**: a user shares their code, or sends an invitation to a friend's phone (`create_referral_invitation`, 25 per day).
2. **Sign up**: the friend enters the code during signup. An attribution is recorded with status `pending`.
3. **Verify**: the friend verifies their phone with OTP (`auth.users.phone_confirmed_at`).
4. **Finish setup**: the friend completes profile setup (sports, then location, using Save or Skip). The app calls `complete_onboarding`.
5. **Credit**: the referral becomes successful at the moment the last of step 3 or step 4 is met.

## Success rules

A referral is credited only when all of these hold:

- The invitee's phone is verified.
- The invitee has completed onboarding (`user_onboarding_status`, written only by `complete_onboarding`).
- Both the inviter and the invitee accounts are active.

The order of steps 3 and 4 does not matter. Pending referrals neither pay out nor expire.

## Rewards

**1 point = Rs 1 (NPR 1).** All reward amounts below are in points.

| Who | Reward | When |
|---|---|---|
| Inviter | 50 points (Rs 50) | On success |
| Invitee | 50 points welcome bonus (Rs 50) | On success — phone verified + onboarding done |

- Rewards are recorded in `referral_rewards` (one row per beneficiary per referred user, with `amount_points`) and summarised in `user_reward_balances` (`balance_points`, `total_earned_points`, mirrored 1:1 with the NPR columns).
- Inviter cap: at most 50 credited referrals per inviter. Later referrals are recorded as `void` with `inviter_cap_reached`, and no reward is paid.
- Redemption or payout of the balance is not part of this system.

## Void reasons (never paid)

| `void_reason` | Meaning |
|---|---|
| `recipient_phone_mismatch` | The phone that verified is not the one the invitation was sent to. The invitation is released back to unused. |
| `duplicate_phone` | Defensive check; the verified-phone registry already blocks a phone verified on two accounts. |
| `inviter_cap_reached` | The inviter has already reached 50 credited referrals. |

## Legacy referrals

- Referrals credited before this rule set stay credited for the inviter only.
- Invitees of those referrals do not receive a retroactive welcome credit.

## Client

- `src/app/locationselectscreen.tsx` (`finishSetup`) calls `completeOnboardingRpc()` from `src/lib/rpc.ts`. The call never blocks navigation; failures are written to the diagnostic log and the RPC is idempotent.
- `get_referral_dashboard()` returns counts, `my_referral`, `reward_rules`, and `reward_transactions` (with `beneficiary_role`).

## Badge milestones (v3, migration 20261214000001)

Badges are server-computed from real data (`public.user_badges` + `referral_badge_definitions`)
and re-evaluated by `evaluate_my_badges()` (also run automatically after each credit):

| Badge | Unlocked when | Effect |
|---|---|---|
| `referrals_3` — Connector | 3 credited referrals | Profile badge |
| `referrals_5` — Community Star | 5 credited referrals | Featured-profile eligibility |
| `team_referral` — Team Builder | 3+ credited referrals who are members of one team | Team achievement badge |
| `verified_team` — Verified Captain | Captain of a team with 5+ players that has played a match | Special recognition |

- `get_my_badges()` returns definitions with unlock state; `set_featured_profile(p_enabled)`
  lets eligible users (5+ referrals) turn the featured flag on/off.
- Client surfaces: the invite screen has a **Badges** tab with progress bars
  (`src/app/auth/send-invitation.tsx`); the achievements screen appends referral badges
  to its grid (`src/app/achievementsscreen.tsx`); the user profile shows a badge chip and
  "Featured eligible" tag (`src/app/userprofilescreen.tsx`).
