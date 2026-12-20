-- =====================================================================
-- NSL — verify referral system is LIVE on the hosted project
-- ---------------------------------------------------------------------
-- Run in the Supabase SQL Editor on the production project. Read-only.
-- Confirms the referral functions, tables, badge definitions and whether
-- the latest migrations (incl. the team-badge-progress change) are applied.
-- =====================================================================

-- 1. Required functions present?
select p.proname as function, n.nspname as schema,
       pg_get_function_identity_arguments(p.oid) as args
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where (n.nspname, p.proname) in (
  ('public','get_referral_dashboard'),
  ('public','create_referral_invitation'),
  ('public','verify_referral_code'),
  ('public','complete_onboarding'),
  ('public','evaluate_my_badges'),
  ('public','get_my_badges'),
  ('public','claim_invitation_delivery_quota'),
  ('private','try_credit_referral'),
  ('private','generate_referral_code'),
  ('private','ensure_user_referral_code')
)
order by schema, function;

-- 2. Does get_referral_dashboard expose the NEW badge-progress fields?
select
  (prosrc like '%team_referral_progress%')   as has_team_referral_progress,
  (prosrc like '%verified_team_progress%')   as has_verified_team_progress
from pg_proc
where proname = 'get_referral_dashboard'
  and pronamespace = 'public'::regnamespace;

-- 3. Core tables present?
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name in (
    'referral_attributions','user_referral_codes','invitation_codes',
    'referral_rewards','user_reward_balances','referral_badge_definitions',
    'user_badges','user_onboarding_status','featured_profile_eligibility'
  )
order by table_name;

-- 4. Badge definitions seeded (expect 4: referrals_3, referrals_5, team_referral, verified_team)?
select key, title, threshold, sort_order
from public.referral_badge_definitions
order by sort_order;

-- 5. Which referral-related migrations are recorded as applied?
select version, name
from supabase_migrations.schema_migrations
where version in (
  '20261119000001','20261213000001','20261214000001',
  '20261217000001','20261217000002','20261218000002'
)
order by version;
