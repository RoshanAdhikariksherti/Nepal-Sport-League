# Local Dev — run the referral flow without Meta credentials

This lets you exercise **invite → redeem → credit** entirely on your machine,
with no WhatsApp/Meta account, by using a local Supabase stack and mock
WhatsApp delivery.

> **Prerequisite: Docker Desktop.** `supabase start` runs Postgres/Auth/Kong/
> Edge Functions in containers. Install Docker Desktop first
> (<https://www.docker.com/products/docker-desktop/>) and make sure `docker`
> is on your PATH. (It is not installed on this machine yet, so the steps below
> are prepared but were not executed here.)

---

## 1. Bring up the local stack

```bash
supabase start        # prints local URLs + anon/service keys
supabase db reset     # applies all migrations + supabase/seed.sql, then reseeds
```

`supabase start` prints values like:

```
API URL:            http://127.0.0.1:54321
Project API keys:   <ANON_KEY>   (publishable)
                    <SERVICE_ROLE_KEY>
DB URL:             postgresql://postgres:postgres@127.0.0.1:54322/postgres
```

## 2. Point the app at the local stack

Copy `.env.example` → `.env` (if you don't have one) and override:

```
EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<the local ANON key from step 1>
```

## 3. Serve the edge functions in MOCK mode

`supabase/.env` (git-ignored) already contains:

```
MOCK_WHATSAPP=true
ENVIRONMENT=development
NODE_ENV=development
OTP_HASH_SECRET=dev_local_only_otp_hash_secret_0123456789abcdef_0000
WHATSAPP_ALLOWED_ORIGINS=http://localhost:8081,http://localhost:3000,http://localhost:3003,http://localhost:19006
```

```bash
npm run dev:functions:mock
# = supabase functions serve --env-file supabase/.env
```

In mock mode `sendWhatsAppText` returns `sent` immediately and the OTP functions
log the dev code, so no Meta creds are touched. (Mock is rejected automatically
anywhere `SUPABASE_URL` is not localhost — see `_shared/whatsapp.ts`
`isLocalDevelopment()`.)

## 4. Seed an inviter (optional convenience)

```bash
psql "$DB_URL" -f supabase/seed_referral_flow.sql
```

Creates a ready **inviter** you can log in as:

- email: `inviter@nsl.dev`  password: `NslDev1234!`
- referral code: `NSL-DEMO-0001` (also a live open invitation)

> Skippable: if you'd rather not seed `auth.users`, just sign up a normal
> inviter in the app — the referral code is auto-generated on first dashboard
> load (`ensure_user_referral_code`).

## 5. Run the flow in the app

1. **Log in as the inviter** → open **Invite & Earn** (`send-invitation`).
   Your referral code shows (auto or `NSL-DEMO-0001`).
2. **Send an invite** to a friend phone → `create_referral_invitation` (DB) +
   `send-invitation-code` (mock "sent"). The code appears in the dashboard.
3. **Log out. Sign up the invitee** with that referral code (signup form's
   "Referral / Invitation Code" field, or **Enter Invitation Code** screen).
   The `redeem_invitation_code_on_signup` trigger records a **pending**
   attribution.
4. **Verify the invitee's phone** via WhatsApp OTP — in mock mode the dev OTP is
   shown on the verify screen (`__DEV__`).
5. **Finish onboarding** (sports + location). `complete_onboarding` + the phone
   trigger call `try_credit_referral`, which flips the attribution to `credited`
   and writes `referral_rewards` + `user_reward_balances` (50 pts each).
6. Back on the inviter's dashboard: **Verified Referrals** increments, the
   **Ledger** shows the reward, and badges (`Connector`, etc.) advance.

## 6. Verify credit landed (SQL)

```sql
select status, credited_at
from referral_attributions
where inviter_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';

select amount_points, status
from referral_rewards
where inviter_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';

select balance_points
from user_reward_balances
where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
```

---

## Notes / gotchas

- **Email confirmations are ON** (`config.toml [auth.email] enable_confirmations=true`).
  The seeded inviter has `email_confirmed_at` set so it can log in. A brand-new
  in-app signup will need email confirmation (or use the verify-email flow) before
  it can sign in — plan for that when creating the invitee, or temporarily set
  `enable_confirmations=false` in `config.toml` and `supabase restart auth`.
- **Rate limits**: referral invite is capped (25/day server-side + 30s UI
  cooldown); OTP functions self-rate-limit. Fine for testing, bump if needed.
- **Never** set `MOCK_WHATSAPP=true` on the hosted project — the code refuses it
  outside localhost, but keep it out of production secrets anyway.
- The **client deep-link fallback** ("Share Directly in WhatsApp") works even
  without mock/server creds, because it opens the device's own WhatsApp.
