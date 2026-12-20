-- =====================================================================
-- NSL — LOCAL DEV referral-flow seed  (DO NOT run in production)
-- ---------------------------------------------------------------------
-- Purpose: let you exercise invite -> redeem -> credit end-to-end on a
-- local `supabase start` stack, WITHOUT Meta WhatsApp credentials
-- (pair with supabase/.env MOCK_WHATSAPP=true).
--
-- It creates ONE real inviter auth user so you can log in immediately
-- and already have a referral code + a live invitation. You then create
-- the INVITEE through the app (which fires the real redeem/credit
-- triggers) by signing up with the inviter's code.
--
-- Run AFTER migrations are applied:
--   supabase db reset            -- applies migrations + supabase/seed.sql
--   psql "$DB_URL" -f supabase/seed_referral_flow.sql
-- (or paste into Studio SQL Editor). Safe to run repeatedly.
--
-- Inviter login:  inviter@nsl.dev  /  NslDev1234!
-- Redeem code (either works at invitee signup):  NSL-DEMO-0001
-- =====================================================================

begin;

-- 1. Inviter auth user (email + phone pre-confirmed so no delivery is needed).
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, phone, phone_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, is_sso_user,
  created_at, updated_at
)
values (
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  'inviter@nsl.dev',
  crypt('NslDev1234!', gen_salt('bf', 10)),
  now(),
  '+9779800000001',
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{"display_name":"Demo Inviter","full_name":"Demo Inviter"}'::jsonb,
  false,
  now(),
  now()
)
on conflict (id) do nothing;

-- Email identity (modern GoTrue requires it for password login).
-- Wrapped so a schema difference on your Supabase version never aborts the seed.
do $$
begin
  insert into auth.identities (
    provider_id, user_id, identity_data, provider,
    last_sign_in_at, created_at, updated_at
  )
  values (
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
    jsonb_build_object(
      'sub','aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
      'email','inviter@nsl.dev',
      'email_verified', true
    ),
    'email',
    now(), now(), now()
  )
  on conflict (provider_id, provider) do nothing;
exception when others then
  raise notice 'auth.identities insert skipped: %', sqlerrm;
end $$;

-- 2. Profile (the handle_new_user trigger usually creates this; upsert to be safe).
insert into public.profiles (
  id, display_name, is_public, discoverable, status,
  email_verified, phone_verified, setup_completed
)
values (
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
  'Demo Inviter', true, true, 'active', true, true, true
)
on conflict (id) do update set
  display_name   = excluded.display_name,
  email_verified = true,
  phone_verified = true,
  setup_completed = true;

insert into public.user_settings (user_id)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001')
on conflict (user_id) do nothing;

-- Mark onboarding complete so the credit gate can pass for the invitee path.
insert into public.user_onboarding_status (user_id)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001')
on conflict (user_id) do nothing;

-- 3. Stable referral code for the inviter (mirrors ensure_user_referral_code).
insert into public.user_referral_codes (user_id, referral_code)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'NSL-DEMO-0001')
on conflict (user_id) do nothing;

-- 4. One live, open invitation the invitee can redeem at signup.
--    Column shape mirrors create_referral_invitation().
insert into public.invitation_codes (
  code, referral_code, sender_phone, recipient_phone, recipient_name,
  expires_at, used, created_by
)
values (
  '900001',
  'NSL-DEMO-0001',
  '+9779800000001',
  '+9779811111111',
  'Demo Friend',
  now() + interval '7 days',
  false,
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000001'
)
on conflict (code) do nothing;

commit;

-- ---------------------------------------------------------------------
-- Verify what was seeded
-- ---------------------------------------------------------------------
select
  (select count(*) from auth.users where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001') as inviter_users,
  (select referral_code from public.user_referral_codes where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001') as inviter_code,
  (select count(*) from public.invitation_codes where created_by = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001') as open_invitations;

-- After you sign up + verify + onboard an invitee, confirm the credit landed:
--   select status, credited_at from public.referral_attributions where inviter_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
--   select amount_points, status from public.referral_rewards where inviter_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
--   select balance_points from public.user_reward_balances where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
