# Nepal Sport League (NSL) — Production Deployment & Release Runbook

**Last Updated:** 2026-12-24 (Post Phase 3 — Batches 1–5 + Release Preflight)  
**Target Supabase Project Ref:** `hqpaaswzpgpaqgttacam`  
**Launch Scope:** Free/public ground bookings enabled; paid ground bookings fail-closed (`PAYMENTS_ENABLED=false`) until eSewa/Khalti integration; referral reward active at **50 points = NPR 50** (`1 point = Rs 1`); 11 launch sports seeded; 100% EN/NE bilingual coverage across all screens.

---

## Step 0 — Local Preflight Gate (Run Before Any Remote Change)

```bash
npm run typecheck
npm run lint
npm run check:schema
npm run check:qa-inventories
npm run preflight
npx jest --watchAll=false
npm run test:supabase-mocks
npx expo-doctor
```

All commands above must exit `0` with `0` errors and `0` warnings.

---

## Step 1 — Reconcile & Apply Pending Local Database Migrations (11 Migrations)

> **IMPORTANT (Out-of-Order History Warning):** Hosted production (`hqpaaswzpgpaqgttacam`) has historically had out-of-order migration timestamps. **Do NOT run a blanket `npx supabase db push`** until `npx supabase migration list` confirms clean linear alignment.

Authenticate the Supabase CLI, link the project, and inspect live migration state:

```bash
npx supabase login
npx supabase link --project-ref hqpaaswzpgpaqgttacam
npx supabase migration list
```

Verify the 11 pending local migrations before applying:
1. `20261225000001_profile_cover_image_canonical.sql` (`P0-01`: canonical 10-arg `save_profile`, `profiles.cover_path`, 90-day lock)
2. `20261225000002_team_cover_image_canonical.sql` (`P0-02`: canonical 13-arg `update_team`, `teams.cover_path`, `get_team_profile`)
3. `20261225000003_create_team_canonical_admin_role.sql` (`P0-03`: canonical 10-arg `create_team`, `'admin'` creator role, 5-team cap)
4. `20261225000004_disable_paid_ground_booking_launch.sql` (`P0-04`: server-side fail-closed guard for paid ground booking; free bookings remain open)
5. `20261225000005_eleven_sports_catalog_and_sizes.sql` (`P1-09`: 11 main sports incl. Badminton ID 6, `1..30` team sizes, dynamic fixtures)
6. `20261225000006_referral_anti_abuse_hardening.sql` (`P1-10`: anti-abuse hardening, dual advisory locks, **50 points = NPR 50** preserved)
7. `20261226000001_team_members_realtime.sql` (`P1-01`: idempotent `team_members` realtime publication)
8. `20261226000002_fix_transfer_captain_unique_index.sql` (`P1-03`: deadlock/unique-index safe `transfer_captain`)
9. `20261226000003_grant_team_post_comments_select.sql` (table-level SELECT grant for `team_post_comments`)
10. `20261226000004_phase1_security_db_hardening.sql` (Phase 1 security hardening: `get_referral_dashboard` `VOLATILE`, revoked direct `anon` Community grants, `service_role`-only GDPR RPCs, `mark_message_read`/`get_unread_count` membership checks, `get_match_lineup` privacy, `message_typing` revoke `GRANT ALL`, `p_gender` allowlist, `leave_league` `FOR UPDATE`, 11 indexes)
11. `20261226000005_phase1_completion.sql` (Phase 1 completion: `welcome_email` claim/release + 3/hr rate limit, Cloudinary 30/hr quota, `try_credit_referral` badge helper, favorites/follow/player privacy & block checks, 11-sport challenges/knockout + bracket lock/index, midnight wrap check, extended `anonymize_user`, guest Community RPCs)

Apply each unapplied migration in timestamp order (reconcile history with `npx supabase migration repair` if needed), then verify:

```bash
# Preferred safe single-file apply when remote history is out of order:
# npx supabase db query --remote --yes --file supabase/migrations/<migration>.sql
# Only run `npx supabase db push` once `migration list` shows linear history.
npm run check:schema:live
```

---

## Step 2 — Configure Supabase Edge Function Secrets

Set all required secrets in the hosted Supabase project (see `.env.example` for definitions; never commit values):

```bash
npx supabase secrets set \
  ALLOWED_ORIGINS="https://nepalsportleague.com" \
  STEP_UP_AUTH_MAX_AGE_SECONDS="900" \
  PAYMENTS_ENABLED="false" \
  CLOUDINARY_CLOUD_NAME="<your_cloud_name>" \
  CLOUDINARY_API_KEY="<your_cloudinary_api_key>" \
  CLOUDINARY_API_SECRET="<your_cloudinary_api_secret>" \
  CLOUDINARY_FOLDER_PREFIX="nsl" \
  PUSH_OUTBOX_CRON_SECRET="<long_random_secret>" \
  RESEND_API_KEY="<your_resend_api_key>" \
  WELCOME_EMAIL_FROM="no-reply@nepalsportleague.com" \
  OTP_HASH_SECRET="<long_random_pepper>" \
  OTP_TRUSTED_PROXY_SECRET="<long_random_proxy_secret>" \
  MOCK_WHATSAPP="false" \
  WHATSAPP_ACCESS_TOKEN="<meta_whatsapp_token>" \
  WHATSAPP_PHONE_NUMBER_ID="<meta_phone_number_id>" \
  WHATSAPP_OTP_TEMPLATE_NAME="nsl_otp_verification" \
  WHATSAPP_INVITE_TEMPLATE_NAME="nsl_invite_code" \
  WHATSAPP_TEMPLATE_LANG="en" \
  WHATSAPP_ALLOWED_ORIGINS="https://nepalsportleague.com" \
  EXPO_ACCESS_TOKEN="<optional_expo_enhanced_push_token>"
```

Deploy the Cloudflare Worker proxy (`proxy/`) so WhatsApp OTP receives Cloudflare-attested `cf-connecting-ip`:

```bash
cd proxy && npx wrangler deploy
# Set matching secret: npx wrangler secret put OTP_TRUSTED_PROXY_SECRET
```

---

## Step 3 — Deploy Updated Edge Functions

Deploy the 6 Edge Functions updated across Batches 1, 2, and 4 (or all 11 to guarantee parity):

```bash
for fn in \
  verify-ground-payment \
  sign-cloudinary-upload \
  delete-account \
  export-account-data \
  send-push-notification \
  welcome-email \
  process-push-outbox \
  send-invitation-code \
  send-referral-invitation \
  send-whatsapp-otp \
  verify-whatsapp-otp
do
  npx supabase functions deploy "$fn"
done
```

---

## Step 4 — Enable `pg_cron` & GitHub Actions Secrets (`P1-08`)

1. In Supabase Dashboard → **Database → Extensions**, enable `pg_cron`.
2. In Supabase SQL Editor, execute `supabase/maintenance_cron.sql`:
   ```sql
   select cron.schedule('nsl-maintenance', '*/15 * * * *', $$ select public.run_maintenance(); $$);
   select cron.schedule('nsl-expire-ground-bookings', '*/5 * * * *', $$ select public.expire_unpaid_ground_bookings(); $$);
   ```
3. In GitHub Repository → **Settings → Secrets and variables → Actions**, add:
   - `PUSH_OUTBOX_CRON_SECRET` (must match the Supabase secret set in Step 2 so `.github/workflows/push-outbox.yml` drains `notification_outbox` every 2 minutes).
4. In Supabase Dashboard → **Authentication → Providers → Google**, configure Android, iOS, and Web OAuth client IDs and redirect URL `nepalsportleague://auth/callback`.

---

## Step 5 — Configure EAS Secrets & Build Android / iOS (`P0-05`, `P1-08`)

`app.config.js` automatically wires `react-native-maps` and `google-services.json` when real keys are supplied via EAS environment variables:

```bash
eas env:create --name EXPO_PUBLIC_SUPABASE_URL --value "https://hqpaaswzpgpaqgttacam.supabase.co" --environment production --visibility plaintext
eas env:create --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value "<publishable_anon_key>" --environment production --visibility plaintext
eas env:create --name EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME --value "<cloud_name>" --environment production --visibility plaintext
eas env:create --name EXPO_PUBLIC_CLOUDINARY_SIGNED_UPLOAD --value "true" --environment production --visibility plaintext
eas env:create --name EXPO_PUBLIC_CLOUDINARY_FOLDER_PREFIX --value "nsl" --environment production --visibility plaintext
eas env:create --name EXPO_PUBLIC_PAYMENTS_ENABLED --value "false" --environment production --visibility plaintext
eas env:create --name EXPO_PUBLIC_WHATSAPP_PROXY_URL --value "https://<your-worker-subdomain>.workers.dev" --environment production --visibility plaintext
eas env:create --name EXPO_PUBLIC_WEB_URL --value "https://nepalsportleague.com" --environment production --visibility plaintext
eas env:create --name EXPO_PUBLIC_SENTRY_DSN --value "<your_sentry_dsn>" --environment production --visibility plaintext
eas env:create --name GOOGLE_MAPS_API_KEY --value "<android_AIza_key>" --environment production --visibility secret
eas env:create --name GOOGLE_MAPS_IOS_API_KEY --value "<ios_AIza_key>" --environment production --visibility secret
```

Ensure `google-services.json` (Android FCM) and Apple APNs key/certs are uploaded in EAS credentials (see `docs/PUSH_CREDENTIALS_SETUP.md`), then build preview binaries for physical-device QA:

```bash
eas build --profile preview --platform android
eas build --profile preview --platform ios
```

---

## Step 6 — Physical Device Smoke QA (`P0-06`) & Store Submission

Execute the full device smoke test checklist in `docs/DEVICE_SMOKE_TEST_NEW_FEATURES.md` on both Android and iOS covering:
- Email signup/login/OTP/password reset + EN/नेपाली live switching on auth screens
- Google OAuth & WhatsApp OTP sign-in/verification
- Profile cover photo & avatar upload (signed Cloudinary)
- Team create (`'admin'`), cover image, captain transfer, clear position, join/cancel request, coach team-post upload
- Open challenge → match → lineup → live score → opponent result confirmation → leaderboard rollup
- Free/public ground booking (90-day picker, overlap block, cancellation) & confirm paid bookings remain blocked
- Direct/team/match chat realtime, typing, unread badge, push notifications & deep links
- Native Google Maps pins on `mapviewscreen`
- Settings GDPR export & account deletion step-up re-authentication modal

Once both platforms pass:

```bash
eas build --profile production --platform all
eas submit --platform android
eas submit --platform ios
```
