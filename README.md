# Nepal Sport League

Expo / React Native app for finding sports teams and matches in Nepal. Supabase provides authentication, PostgreSQL, row-level security, private file storage, and realtime feeds.

## Start locally

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_SUPABASE_URL` plus `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from your Supabase project's API settings.
3. Start the app with `npx expo start --clear`.

## Verify before you ship

    npm run typecheck          # tsc --noEmit
    npm run lint               # eslint src
    npm test                   # jest
    npm run check:schema       # every RPC/table used by src/ exists in supabase/migrations
    npm run check:schema:live  # ...and exists on the deployed project (read-only)

`check:schema:live` currently fails by design: `set_member_role` and `am_i_platform_admin` are pending migrations. See
[docs/features/BLOCKED_AND_MANUAL_TASKS.md](docs/features/BLOCKED_AND_MANUAL_TASKS.md).

## Documentation

* [docs/features/README.md](docs/features/README.md) — feature inventory, status classification, gap analysis, implementation and test reports (start here).
* [docs/PROJECT_AUDIT_REPORT.md](docs/PROJECT_AUDIT_REPORT.md) — the 2026-10-28 read-only audit this work builds on.
* [docs/NSL_COMPLETE_SCHEMA.sql](docs/NSL_COMPLETE_SCHEMA.sql) — consolidated schema snapshot (generated; the migrations are authoritative).

## Supabase

The mobile app uses only the public Supabase key. Never add a service-role key to an Expo public environment variable.

Migrations live in `supabase/migrations/` and are applied in filename order. Several are not yet applied to the hosted project; the exact list and the commands to apply them are in
[docs/features/BLOCKED_AND_MANUAL_TASKS.md](docs/features/BLOCKED_AND_MANUAL_TASKS.md) `2.
