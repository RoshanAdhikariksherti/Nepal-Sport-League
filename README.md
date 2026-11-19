# Nepal Sport League 🏆

A React Native / Expo mobile application for organizing amateur sports matches, leagues, and tournaments across Nepal.

## Features

- **Match Challenges** — post open challenges and find opponents nearby with Haversine geolocation sorting
- **Bracket Tournaments** — visual single-elimination bracket draw with picks saved to Supabase (`save_bracket_picks`) and cached locally
- **Live Scores** — real-time score displays powered by Supabase Realtime (`match_live`)
- **Player Profiles** — skill levels, positions, ratings, and achievement badges
- **Team Management** — create teams, invite players, manage rosters and line-ups
- **Ground Booking** — discover venues, check ground slot availability, and book venues
- **Calendar** — view scheduled matches and ground bookings
- **Chat** — direct, team, and match messaging powered by Supabase Realtime
- **Push Notifications** — token registration and notifications via Expo Notifications
- **Component Storybook** — in-app UI design-system component viewer (guarded by `__DEV__`)
- **Admin Console** — platform admin role checks (`usePlatformAdmin`) for leagues, grounds, and report moderation

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | [Expo](https://expo.dev) (SDK ~57) with Expo Router (~57) |
| Language | TypeScript (strict mode) |
| Backend | [Supabase](https://supabase.com) (Auth, Postgres, Realtime, Edge Functions) |
| Styling | React Native `StyleSheet` + Theme Context (`@/theme/`) |
| State | React hooks + Supabase Realtime subscriptions |
| Notifications | Expo Notifications (`expo-notifications`) |
| Error tracking | Custom Sentry-compatible HTTP ingest via `@/lib/reporting` |

## Prerequisites

- Node 20+ and npm / bun
- Expo CLI: `npx expo`
- EAS CLI: `npm install -g eas-cli` (for native builds)
- A [Supabase](https://supabase.com) project

## Getting Started

### 1. Clone and install

```bash
git clone <repo-url>
cd nepal-sport-league
npm install
```

### 2. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` and fill in your Supabase project credentials:

```env
EXPO_PUBLIC_SUPABASE_URL=https://<your-project>.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<your-publishable-key>
```

Refer to `.env.example` for optional Google Maps, Sentry, and Edge Functions configuration.

### 3. Apply database migrations

```bash
# Using Supabase CLI:
supabase db push
# or for local development:
supabase start
supabase db reset
```

Verify that client RPC contracts match migrations:

```bash
npm run check:schema
```

### 4. Start the development server

```bash
npm start
# or: npx expo start
```

Press `a` for Android, `i` for iOS, or `w` for the web preview.

## Project Structure

```
src/
├── app/               # Expo Router screens (file-based routing)
│   ├── (tabs)/        # Bottom-tab navigator screens (home, explore, mymatches, chats)
│   └── auth/          # Authentication screens (login, verify-whatsapp, reset-password)
├── components/        # Reusable UI components & design system
│   ├── storybook/     # In-app component storybook viewer
│   ├── ui/            # Buttons, Cards, Inputs, Pills, Modals, Toasts
│   └── shimmer/       # Skeleton loading components
├── hooks/             # Custom React hooks (navigation, auth, admin, rate-limiting)
├── lib/               # Utilities (supabase client, sanitization, rpc, push-notifications)
└── theme/             # Color tokens, typography, radii, dark/light theme context
supabase/
├── migrations/        # Ordered Postgres schema migrations & RLS policies
└── functions/         # Edge Functions (Deno / TypeScript)
```

## Running Verification & Tests

```bash
# Type checking
npm run typecheck

# Code quality & ESLint
npm run lint

# Unit and integration tests (Jest)
npm test

# Schema verification against migrations
npm run check:schema
```

## Building for Production

### Web Export

```bash
npm run build
```

Exports optimized web bundles to `dist/`.

### Native Builds (EAS Build)

```bash
# Configure EAS project
eas build:configure

# Build Android App Bundle (AAB) or iOS IPA
eas build --platform android --profile production
eas build --platform ios --profile production
```

See `eas.json` for development, preview, and production build configurations.

## Security Notes

- All free-text user inputs are sanitized with `sanitizeText()` from `@/lib/sanitization` before reaching backend RPCs.
- Supabase Row-Level Security (RLS) is enabled on all tables with explicit authenticated/service grants.
- Admin screens and actions are gated both server-side (`require_admin()`) and client-side (`usePlatformAdmin()`).
- In-App UI Storybook is strictly guarded by `__DEV__` to ensure it does not appear in production.

## License

See [LICENSE](./LICENSE).
