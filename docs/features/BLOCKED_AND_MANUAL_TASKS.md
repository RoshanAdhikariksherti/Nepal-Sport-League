# Blocked & Manual Tasks — exact instructions

Everything below cannot be completed inside this environment. Each item states **why**, then **exactly what to do**, then **how to verify**.

This machine has: the repository, the publishable key, and the linked project ref. It does **not** have: a Supabase access token, the database password, a service-role key, a test account, Meta/WhatsApp or Google Maps credentials, a physical device, or a signed build.

---

## 1. Authenticated runtime verification (P0 — do this first)

No screen was exercised as a signed-in user. Until this is done, every "FULLY WORKING" entry means *implementation + contract verified*, not *runtime proven*.

1. Supabase dashboard → Authentication → Users → **Add user** (auto-confirm), e.g. `qa1@example.com`, and a second `qa2@example.com` (needed for challenges, chat and ratings).
2. Run `npx expo start --clear` and open the app (Expo Go or a dev build).
3. Sign in as qa1 and walk this list, recording pass/fail:
   - onboarding: sport → location → home
   - create a team → confirm **you are shown as Admin**
   - qa2 requests to join → accept from `Requests`
   - publish a match → qa2's team requests it → accept → open chat
   - set a lineup from Match Details → save → reopen
   - submit a result as one team → confirm as the other
   - rate the opponent team, then rate individual players
   - Explore → Leaderboard, Open Challenges, Find Venues, Calendar
   - Profile → My teams, Team statistics, Achievements, Reviews
4. Capture screenshots of any failure with the exact screen and message.

**Pass criteria:** no empty state where data should exist, no "feature is being updated" message, no red screen.

---

## 2. Apply the pending migrations (P0)

**Why blocked:** no DB password and no Supabase access token on this machine, so `supabase db push` cannot authenticate. `set_member_role` and `am_i_platform_admin` are confirmed missing from the deployed schema.

**Which files, in this order:**

| # | File | Why it matters |
|---|---|---|
| 1 | `20261023000001_advanced_messaging.sql` | creates `message_typing` (typing indicator) |
| 2 | `20261025000001_phone_otp_codes.sql` | OTP storage for phone/WhatsApp sign-in |
| 3 | `20261025000002_security_and_fixes.sql` | RLS hardening; must run **after** #1 (it touches `message_typing` policies) |
| 4 | `20261027000002_admin_team_edit.sql` | lets platform admins edit any team |
| 5 | `20261027000003_team_admin_role.sql` | **`set_member_role`** + creator-as-admin; the `drop function` overload guard is already in place |
| 6 | `20261027000004_picture_change_lock.sql` | server-side 90-day lock + `avatar_updated_at`/`logo_updated_at` |
| 7 | `20261027000005_default_settings_on.sql` | settings defaults |
| 8 | `20261101000001_platform_admin_probe.sql` | **new** — `am_i_platform_admin` for the admin gate |

**Option A — CLI (preferred):**

    npx supabase login                     # opens the browser, stores a token
    npx supabase link --project-ref hqpaaswzpgpaqgttacam
    npx supabase db push                   # applies every unapplied migration in order

**Option B — SQL editor (no CLI):** Supabase Studio → SQL Editor, paste the contents of each file above **in the listed order**, one file per execution, and check for errors after each.

**Option C — dry run first (recommended):** `supabase/tests/run_migrations.sh` applies the chain to a scratch database; run it against a local `supabase start` instance before touching production.

**Verify:**

    npm run check:schema:live      # must exit 0 (it currently fails on set_member_role + am_i_platform_admin)

Then in SQL:

    select proname, count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' group by 1 having count(*) > 1;        -- expect zero rows (no overloads)
    select tgname from pg_trigger where tgname = 'lock_avatar_change'; -- expect one row
    select avatar_updated_at from public.profiles limit 1;             -- expect the column

---

## 3. Deploy the edge functions + secrets (P1)

**Why blocked:** deployment requires a Supabase access token and third-party credentials.

    npx supabase functions deploy delete-account
    npx supabase functions deploy send-invitation-code
    npx supabase functions deploy send-whatsapp-otp
    npx supabase functions deploy verify-whatsapp-otp
    npx supabase functions deploy welcome-email
    npx supabase secrets set WHATSAPP_TOKEN=... WHATSAPP_PHONE_ID=... WHATSAPP_WEB_JWT_SECRET=... MOCK_WHATSAPP=false

`delete-account` additionally needs `SUPABASE_SERVICE_ROLE_KEY` as a function secret (never in the app bundle).
**Verify:** WhatsApp OTP sign-in sends a message; account deletion removes the user and anonymises the profile.

---

## 4. Configure auth providers & email (P1)

Dashboard → Authentication → Providers:
* **Email**: enable, set "Confirm email", configure custom SMTP (built-in SMTP is rate-limited and not for production).
* **Phone**: enable and add Twilio (or another provider) — required by `smsverifyscreen`/`verificationcodescreen`.
* **Google**: enable, add client ID/secret, whitelist `nepalsportleague://auth/callback` and the web callback.
* **URL configuration**: Site URL and Redirect URLs must include `nepalsportleague://auth/callback`.

**Verify:** signup email arrives; Google sign-in returns to the app; reset link opens the app.

---

## 5. Push notifications (P2)

1. Generate FCM credentials (service account JSON) for `com.merokitab.nepalsportleague`.
2. `eas credentials` → Android → FCM; iOS → APNs key.
3. `eas build --profile production` for both platforms.
**Verify:** a `device_tokens` row appears; a `notifications` row produces a device notification.

---

## 6. Google Maps (P2)

`app.config.js` registers `react-native-maps` only when `GOOGLE_MAPS_API_KEY` looks real (`AIza…`, length > 30). Set the key in EAS secrets and rebuild.
**Verify:** Map view shows tiles and challenge markers on Android and iOS.

---

## 7. Release build & store submission (P1)

    eas build --platform android --profile production
    eas build --platform ios --profile production
    eas submit --platform android
    eas submit --platform ios

Requires: Apple Developer account, Google Play console, signing keys (git-ignored here by design), store listings, a privacy-policy URL, and a data-safety declaration that matches M-07.

---

## 8. Production data hygiene (P2)

The hosted project still contains seeded demo rows (5 profiles, 3 teams, demo leagues/grounds — verified live through `search_teams`, `search_grounds`, `list_leagues`).
**Action:** either clear the seed rows before inviting real users, or move production to a dedicated Supabase project. `supabase/seeds_archive/` was already deleted from the working tree — do not re-seed production.

---

## 9. Enable CI (P1)

No pipeline exists. Minimal workflow (`.github/workflows/ci.yml`):

    name: ci
    on: [push, pull_request]
    jobs:
      verify:
        runs-on: ubuntu-latest
        steps:
          - uses: actions/checkout@v4
          - uses: actions/setup-node@v4
            with: { node-version: 22, cache: npm }
          - run: npm ci
          - run: npm run typecheck
          - run: npm run lint
          - run: npm test -- --ci
          - run: npm run check:schema

Add `npm run check:schema:live` as a protected, manually-triggered job (it needs the publishable key and network access).

---

## 10. Owner decisions required (not technical tasks)

| Decision | Why it blocks work |
|---|---|
| Enforce invitation codes at signup, or delete the flow (AU-04 / AU-13 / AU-14) | Half-built gate; currently cosmetic |
| Keep or drop the global "role" idea (ON-03) | No schema support; the step now forwards |
| Achievements: build a real system or remove the screen (I-02) | Pure client-side derivation today |
| Payments for turf booking (N-16) | Requires a Nepali PSP merchant account |
| Data-export requirement (M-07) | Compliance scope decision |
