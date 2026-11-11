# Nepal Sport League 🏆

A React Native / Expo mobile application for organizing amateur sports matches, leagues, and tournaments across Nepal.

## Features

- **Match Challenges** — post open challenges and find opponents nearby
- **Bracket Tournaments** — visual bracket draw with persistent picks
- **Live Scores** — real-time score updates via Supabase Realtime
- **Player Profiles** — skill levels, positions, ratings, and achievement badges
- **Team Management** — create teams, invite players, manage rosters
- **Ground Booking** — discover and book sports venues
- **Calendar** — view upcoming matches alongside manually added events
- **Chat** — team and match chat powered by Supabase Realtime
- **Push Notifications** — match reminders via Expo Notifications

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | [Expo](https://expo.dev) (SDK 53) with Expo Router v4 |
| Language | TypeScript |
| Backend | [Supabase](https://supabase.com) (Auth, Postgres, Realtime, Edge Functions) |
| Styling | React Native StyleSheet + NativeWind (global.css) |
| State | React hooks + Supabase subscriptions |
| Notifications | Expo Notifications (FCM / APNs) |
| Error tracking | Sentry (via `@/lib/reporting`) |

## Prerequisites

- Node 20+ and [Bun](https://bun.sh) (or npm/yarn)
- Expo CLI: `npm install -g expo-cli`
- EAS CLI: `npm install -g eas-cli`
- A [Supabase](https://supabase.com) project

## Getting Started

### 1. Clone and install

```bash
git clone <repo-url>
cd nepal-sport-league
bun install          # or: npm install
```

### 2. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` and fill in:

```env
EXPO_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<your-anon-key>
```

### 3. Apply database migrations

```bash
supabase db push
# or for local dev:
supabase start
supabase db reset
```

### 4. Start the development server

```bash
npx expo start
```

Press `a` for Android, `i` for iOS, or `w` for the web preview.

## Project Structure

```
src/
├── app/               # Expo Router screens (file-based routing)
│   ├── (tabs)/        # Bottom-tab navigator screens
│   └── auth/          # Authentication screens
├── components/        # Shared UI components
│   ├── ui/            # Design-system primitives (Button, Card, …)
│   └── shimmer/       # Skeleton loading components
├── hooks/             # Custom React hooks
├── lib/               # Utilities (auth, sanitization, push notifications, …)
└── theme/             # Color tokens, theme context
supabase/
├── migrations/        # Postgres migrations (applied in order)
└── functions/         # Edge Functions (TypeScript / Deno)
```

## Key Libraries

| Package | Purpose |
|---|---|
| `expo-router` | File-system based navigation |
| `@supabase/supabase-js` | Backend client |
| `expo-notifications` | Push notification token registration |
| `@react-native-async-storage/async-storage` | Local persistence (bracket picks, etc.) |
| `zod` (via `@/lib/schemas`) | Input validation |
| `@/lib/sanitization` | XSS / injection sanitization for user text |

## Running Tests

```bash
bun test          # or: npm test
```

Tests use Jest with a React Native preset. See `jest.config.js`.

## Building for Production

```bash
# Configure your EAS project
eas build:configure

# Build for both platforms
eas build --platform all --profile production
```

See `eas.json` for build profiles.

## Security Notes

- All free-text user inputs are sanitized via `sanitizeText()` from `@/lib/sanitization` before being sent to the backend.
- Supabase Row-Level Security (RLS) is enabled on all tables.
- Push notification tokens are registered on sign-in and removed on sign-out.
- The `StorybookScreen` is guarded with `__DEV__` and is unreachable in production builds.

## Contributing

1. Create a feature branch off `main`.
2. Run `bun test` and fix any failures before opening a PR.
3. Apply new Supabase migrations via `supabase migration new <name>`.

## License

See [LICENSE](./LICENSE).
