# NSL backend (Supabase)

The Expo client uses Supabase Auth, PostgreSQL with RLS, private Storage buckets, and Realtime. Auth sessions are persisted through Expo SecureStore. The mobile app must only use the public publishable/anon key; service-role credentials belong only in Edge Function secrets.

## Connect the app

1. Create a Supabase project, then copy its Project URL and publishable key (or legacy anon key) from **Project Settings → API**.
2. Put them in the root `.env` (see `.env.example`):

   ```env
   EXPO_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-public-key
   ```

3. Restart Expo with a cleared Metro cache (`npx expo start --clear`) so the public environment values are embedded in the app bundle.
4. Configure Supabase Auth as described in `docs/SECURITY.md`. In **Authentication -> URL Configuration**, set the Site URL to the production app URL and add each actual callback URL to the redirect allow-list. Installed native builds use the `nepalsportleague://auth/callback` scheme and its signup/recovery flow variants. Expo Go uses a temporary `exp://.../--/auth/callback` URL; for development only, allow `exp://**/--/auth/callback**`. For web, auth uses the current browser origin by default; set `EXPO_PUBLIC_WEB_URL` to the canonical HTTPS origin when the app is hosted at a different auth origin, and allow `${EXPO_PUBLIC_WEB_URL}/auth/callback` plus its flow query variants. Supabase only redirects to allowed URLs, and the hosted dashboard is independent of the local `supabase/config.toml`. Do not use `localhost` as the production Site URL or in production email templates.
5. For signup without email verification, turn **Confirm Email** off in the hosted Supabase project's **Authentication -> Providers -> Email** settings. The local CLI setting is `auth.email.enable_confirmations = false`; this does not change the hosted project automatically. The database trigger copies Supabase's `email_confirmed_at` value into `public.profiles.email_verified`, so new profiles will be marked verified when Supabase auto-confirms the account. This treats any entered email address as verified without proving inbox ownership.
6. The signup screen sends a welcome email through the `welcome-email` Edge Function. Create/verify a sender domain with Resend, set `RESEND_API_KEY` and `WELCOME_EMAIL_FROM` as Supabase Edge Function secrets, then deploy it with `supabase functions deploy welcome-email`. If the email provider is unavailable, signup still succeeds and the login screen reports that the welcome email failed. The login screen also supports Google OAuth: enable it in **Authentication -> Sign In / Providers**, configure its client ID and secret, and allow the Supabase Auth callback URL in Google Cloud.
7. Apply the latest migrations with `supabase db push`. The verified-phone registry preserves each user's verified numbers, enforces global uniqueness in PostgreSQL, and exposes each user's number list only to that user. Supabase Auth also rejects duplicate email addresses; the signup screen explains when an email is already registered.

Expo Go generates a temporary callback URL for each development session. The app uses that URL for OAuth callbacks while running in Expo Go; install a development or production build for stable email callbacks and production use of the `nepalsportleague` scheme.

## Deploy database, storage policies and realtime

Install the Supabase CLI, authenticate, and run from the repository root:

```sh
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
supabase functions deploy delete-account
supabase functions deploy welcome-email
```

The migrations create the schema, functions, RLS policies, private `avatars`, `team-logos`, and `post-images` buckets, and the Realtime publication entries. Configure the Edge Function's JWT verification as enabled. The `welcome-email` function needs the `RESEND_API_KEY` and `WELCOME_EMAIL_FROM` Edge Function secrets; set them in **Project Settings -> Edge Functions -> Secrets** (or with `supabase secrets set`). `WELCOME_EMAIL_FROM` must be an address on a domain verified with Resend. Never put provider credentials or the service-role key in `.env` or an `EXPO_PUBLIC_*` variable.

`NSL_COMPLETE_SCHEMA.sql` is the consolidated fresh-project reference. `supabase db push` uses the ordered migration history, including `20261020000010_documented_backend.sql`, which adds the schema/API features documented in that file and `API_REFERENCE.md`. Do not paste the consolidated schema into a database that already has migrations applied.

## Project pieces

- `supabase/migrations/` – ordered database, RLS, RPC, Storage and Realtime migrations
- `supabase/functions/delete-account/` – account deletion Edge Function
- `src/lib/supabase.ts` – configured Supabase client and SecureStore session persistence
- `src/lib/storage.ts` – owner-scoped image upload and signed URLs for private buckets
- `src/hooks/use-live-map-challenges.ts` – challenge feed query and realtime refresh
- `docs/SECURITY.md` – threat model and dashboard checklist

Without real project values in `.env`, the client deliberately falls back to a placeholder URL and backend requests cannot succeed. Migrations can be prepared locally, but applying them and verifying hosted Auth/Storage/Realtime requires a linked Supabase project.

Backend request failures are recorded locally for diagnosis in `app-errors.log` in the app's document directory on iOS/Android. On web, the capped log is stored in browser local storage under `nepal-sport-league.app-errors.log`. The log records error codes and sanitized messages, not request bodies, authorization headers, or query parameters. The UI displays friendly messages while the diagnostic log keeps backend details for developers.
