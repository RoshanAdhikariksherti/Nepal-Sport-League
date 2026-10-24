# Nepal Sport League

Expo / React Native app for finding sports teams and matches in Nepal. Supabase provides authentication, PostgreSQL, row-level security, private file storage, and realtime feeds.

## Start locally

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_SUPABASE_URL` plus `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from your Supabase project's API settings.
3. Start the app with `npx expo start --clear`.

## Supabase

See [docs/README.md](docs/README.md) for project setup and deployment, [docs/SECURITY.md](docs/SECURITY.md) for dashboard hardening, [docs/NSL_COMPLETE_SCHEMA.sql](docs/NSL_COMPLETE_SCHEMA.sql) for the consolidated schema, and [docs/API_REFERENCE.md](docs/API_REFERENCE.md) for RPC signatures.

The mobile app uses only the public Supabase key. Never add a service-role key to an Expo public environment variable.
