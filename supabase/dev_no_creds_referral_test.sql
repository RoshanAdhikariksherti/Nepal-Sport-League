-- =====================================================================
-- NSL — HOSTED / NO-CREDS referral flow test
-- ---------------------------------------------------------------------
-- Run in the Supabase SQL Editor (or psql as service_role/postgres) on
-- the LINKED production project. Lets you prove invite -> redeem ->
-- credit WITHOUT Meta WhatsApp credentials.
--
-- Prereqs (do these in the APP first):
--   1. Sign up an INVITER, log in, open Invite & Earn, note the code.
--   2. Sign up an INVITEE entering that referral code. This fires the
--      real redeem trigger -> a 'pending' referral_attributions row.
--   3. (No phone verification needed — this script simulates it.)
--
-- Then set the two emails below and run. It simulates the invitee's
-- phone verification + onboarding, then runs the SAME crediting function
-- the app relies on (private.try_credit_referral).
-- =====================================================================

do $$
declare
  v_inviter_email  text := 'INVITER_EMAIL_HERE';   -- <-- edit
  v_invitee_email  text := 'INVITEE_EMAIL_HERE';   -- <-- edit
  v_inviter uuid;
  v_invitee uuid;
  v_attr    record;
begin
  select id into v_inviter from auth.users where email = v_inviter_email;
  select id into v_invitee from auth.users where email = v_invitee_email;

  if v_inviter is null or v_invitee is null then
    raise exception 'User not found (inviter=%, invitee=%). Sign them up in the app first.',
      v_inviter_email, v_invitee_email;
  end if;
  if v_inviter = v_invitee then
    raise exception 'Inviter and invitee must be different accounts.';
  end if;

  -- Ensure the invitee has a pending attribution to the inviter.
  select * into v_attr
  from public.referral_attributions
  where invitee_id = v_invitee;

  if v_attr is null then
    raise exception
      'No referral attribution for %. Did the invitee sign up with the inviter''s code?',
      v_invitee_email;
  end if;

  raise notice 'Attribution before: inviter=% status=%', v_attr.inviter_id, v_attr.status;

  -- 1. Simulate WhatsApp phone verification for the invitee (no provider).
  update auth.users
     set phone = coalesce(phone, '+9779811111111'),
         phone_confirmed_at = now()
   where id = v_invitee;

  -- 2. Mark the invitee onboarded.
  insert into public.user_onboarding_status (user_id)
  values (v_invitee)
  on conflict (user_id) do nothing;

  -- 3. Run the real crediting path (same function the triggers call).
  perform private.try_credit_referral(v_invitee);

  -- 4. Report the result.
  select status, credited_at into v_attr
  from public.referral_attributions
  where invitee_id = v_invitee;

  raise notice 'Attribution after: status=% credited_at=%', v_attr.status, v_attr.credited_at;
end $$;

-- ---------------------------------------------------------------------
-- Inspect the outcome (replace the inviter email)
-- ---------------------------------------------------------------------
select ra.status, ra.credited_at, ra.referral_code
from public.referral_attributions ra
join auth.users ui on ui.id = ra.inviter_id
where ui.email = 'INVITER_EMAIL_HERE';

select rr.beneficiary_role, rr.amount_points, rr.status
from public.referral_rewards rr
join auth.users ui on ui.id = rr.inviter_id
where ui.email = 'INVITER_EMAIL_HERE';

select ub.user_id, ub.balance_points
from public.user_reward_balances ub
join auth.users ui on ui.id = ub.user_id
where ui.email = 'INVITER_EMAIL_HERE';
