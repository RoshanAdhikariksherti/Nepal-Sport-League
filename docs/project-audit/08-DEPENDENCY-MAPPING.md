# NSL Project Audit — 08 Dependency Mapping

## 1. Runtime npm dependencies (`package.json`)

| Dependency | Version | Used for | Consumed by |
|---|---|---|---|
| `@supabase/supabase-js` | ^2.118.0 | DB/auth/storage/realtime/functions client | `src/lib/supabase.ts` → whole app |
| `expo` / `expo-status-bar` / `expo-splash-screen` / `expo-system-ui` / `expo-constants` / `expo-font` | ~57.x | app shell | `_layout`, `splashscreen`, floodlights |
| `expo-router` | ~57.0.29 | file-based navigation (`expo-router/entry`) | all of `src/app` |
| `react` / `react-native` / `react-dom` | 19.2.3 / 0.86.3 / 19.2.3 | runtime | all |
| `react-native-safe-area-context` / `react-native-screens` / `react-native-gesture-handler` / `react-native-reanimated` + `react-native-worklets` | — | navigation + animations (toast, floodlights, shimmer) | `_layout`, `ui/Toast`, `stadium-floodlights` |
| `react-native-maps` | 1.27.2 | native map tiles | `components/live-map.native.tsx` (web variant renders positioned markers instead) |
| `react-native-web` | ~0.21.0 | web export | `dist/` build |
| `@react-native-async-storage/async-storage` | 2.2.0 | onboarding flag, theme persistence, bracket-picks fallback | `onboarding-state`, `theme-context`, `bracketscreen`, `secureStorage` fallback |
| `expo-secure-store` | ~57.0.4 | session token storage | `secureStorage.ts` → `supabase.ts` |
| `expo-image` / `expo-image-picker` / `expo-image-manipulator` | ~57.x | display + avatar/logo/post upload compression | `ui/Avatar`, `ui/CachedImage`, `lib/storage.ts` |
| `expo-notifications` | ~57.0.0 | push token registration (dynamic require; skipped on Android Expo Go) | `lib/push-notifications.ts` |
| `expo-network` | ~57.0.3 | offline gate | `components/offline-gate.tsx` |
| `expo-crypto` | ~57.0.4 | CSRF tokens, invitation codes, OTP hashing support | `lib/csrf.ts`, `lib/auth.ts` |
| `expo-web-browser` / `expo-linking` / `expo-clipboard` | — | Google OAuth native, deep links, share copy | `lib/auth.ts`, `lib/auth-links.ts`, `shareteamsheetscreen` |
| `expo-linear-gradient` / `expo-symbols` | — | Hero/theming decoration | `ui/Hero` (itself unused), floodlights |
| `expo-file-system` | ~57.0.7 | upload plumbing | `lib/storage.ts` |
| `@expo/vector-icons` | ^15.0.2 | Ionicons everywhere | tabs, menus |
| `zod` | ^4.6.7 | client-side schemas | `lib/schemas.ts` → signup, create team/challenge, chat, settings |
| `react-native-url-polyfill` | ^4.0.0 | Supabase requirement | entry |

**Notable absence:** no redux/zustand/tanstack-query/react-query — verified against package.json.

**Dev:** jest + jest-expo + ts-jest (node environment), eslint 9 + eslint-config-expo, TypeScript ~6.0.3, @expo/ngrok (tunneling), babel core override.

**Dual lockfiles:** `bun.lock` + `package-lock.json` both tracked — pick one.

## 2. Internal module dependency graph (src/lib → consumers)

| Module | Consumed by |
|---|---|
| `supabase.ts` | every screen + `auth-session`, `realtime-service`, `rpc`, `auth`, `messaging` (dead), `storage`, `i18n`, `diagnostics` |
| `auth.ts` (useAuth) | 8 auth screens, `verifyaccountscreen` |
| `auth-session.tsx` (provider) | `_layout.tsx`; session consumed by `_layout` redirects + screens |
| `secureStorage.ts` | `supabase.ts`, `sign-out.ts` |
| `storage.ts` | `edituserprofilescreen`, `manageteamdetailsscreen`, `createpostmodalscreen`, `createteamscreen` |
| `realtime-service.ts` | `findmatch`, `playersneededscreen`, `openchallengesscreen`, `(tabs)/home`, `newchallengescreen` (addChallenge), `mapviewscreen` (via hook) |
| `query-cache.ts` ⚠ untracked | `lib/nearby.ts`, `findvenuescreen`, `findtournscreen` |
| `session-caches.ts` | query-cache, use-platform-admin, nearby, `(tabs)/home`, sign-out, secureStorage |
| `errors.ts` | ~30 screens (friendlyError) |
| `rpc.ts` | `managematchscreen` (setLiveScoreRpc only); other wrappers unused/stale |
| `schemas.ts` (zod) | signup, appsettings, createteam, matchchat, newchallenge, rateindividualplayers, setnewpassword |
| `sanitization.ts` | messaging (dead), schemas, calendar, createpostmodal, newchallenge, postopenspots, reportcontent |
| `csrf.ts` | `supabase.ts` only |
| `reporting.ts` | `_layout` init, error boundaries, auth-session |
| `push-notifications.ts` | `auth-session` (register/unregister); `sendPushNotificationAsync` — **no callers** |
| `i18n.tsx` + `i18n/*` | `_layout` (provider), `errors.ts` (getActiveLanguage) — **no screen consumes t()** |
| `nearby.ts` | `(tabs)/home`, `(tabs)/explore`, `findvenuescreen` |
| `navigation-history.ts` | `use-app-navigation` |
| `diagnostics.ts` | reporting/session-caches consumers |
| `messaging.ts` ⚠ | **nothing** (dead) |
| `signup-diagnostics.ts` ⚠ | **nothing** (dead) |
| `use-home-highlights.ts` ⚠ | **nothing** (dead) |
| `auth-errors.ts` | appsettings, smsverify |
| `auth-links.ts` | auth.ts, callback.tsx, setnewpassword, _layout DeepLinkHandler |
| `auth-profile.ts` | callback.tsx |
| `list-perf.ts`, `responsive.ts`, `sports.ts`, `team-category.ts`, `team-roles.ts`, `auth-profile.ts` | scattered UI helpers |
| `supabase-crypto-polyfill.ts` | entry-time polyfill for RN fetch/crypto |

Hooks → screens: `use-app-navigation` (~80 screens), `use-paginated-list` (5 list screens), `use-unread-counts` (`(tabs)/_layout`), `use-platform-admin` (10 screens incl. admin set), `use-rate-limit` (4 screens), `use-live-map-challenges` (mapviewscreen), `use-post-auth-redirect` (login, callback), `onboarding-state` (splash, onboarding).

Components → screens: `ui/*` barrel everywhere; `offline-gate` + `GlobalErrorBoundary` (root); `ErrorBoundary`/`LazyBoundary` only via `storybookscreen`; `live-map.*` only via `mapviewscreen`; `ThemeSelector` only via `appsettingsscreen`; `shimmer` used by list screens.

## 3. External services

| Service | Where | Status |
|---|---|---|
| Supabase (hosted project) | all data/auth/storage/realtime/functions; dev proxy target `scripts/supabase-proxy.js:4-5` | Active; **schema drift** (04 §10) |
| Meta WhatsApp Cloud API (`graph.facebook.com/v20.0`) | `_shared/whatsapp.ts` from 3 functions | Depends on server-side secrets (UNVERIFIED) |
| Expo Push Service (`exp.host/--/api/v2/push/send`) | `supabase/functions/send-push-notification` | Deployed function; **no callers** |
| Resend (`api.resend.com/emails`) | `supabase/functions/welcome-email` | **Never invoked** by client |
| Sentry (via raw envelope POST) | `lib/reporting.ts:162-223` | Inactive locally (`EXPO_PUBLIC_SENTRY_DSN` absent) |
| Google Maps (Android manifest key) | `app.config.js` with placeholder guard :8-11 | Key present in `.env` (name only) |
| pg_cron (Postgres) | `maintenance_cron.sql` | Manual step; hosted state UNVERIFIED |

## 4. Env variables (names only — no values) → consumers

| Variable | Consumer | Local .env |
|---|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `lib/supabase.ts`, all probes | present |
| `GOOGLE_MAPS_API_KEY` | `app.config.js` (guarded) | present |
| `GOOGLE_IOS_URL_SCHEME` | iOS auth redirect | present, **undocumented in .env.example** |
| `WHATSAPP_WEB_JWT_SECRET` / `WHATSAPP_WEB_SESSION_TIMEOUT` | (no repo consumer found) | present, **undocumented** |
| `EXPO_PUBLIC_WEB_URL` | `lib/auth-links.ts` web variant | missing |
| `EXPO_PUBLIC_SENTRY_DSN` | `lib/reporting.ts` | missing → Sentry inactive |
| `OTP_HASH_SECRET` | Edge Functions `_shared/whatsapp.ts` (throws if unset) | missing locally (server-side concern) |
| `MOCK_WHATSAPP` | Edge Functions dev OTP path | missing locally (server-side concern) |
| `WHATSAPP_ACCESS_TOKEN` / `WHATSAPP_PHONE_NUMBER_ID` / `WHATSAPP_TEMPLATE_NAME` / `WHATSAPP_TEMPLATE_LANG` | WhatsApp delivery | missing (server-side concern) |
| `RESEND_API_KEY` / `WELCOME_EMAIL_FROM` | welcome-email function | missing (function never invoked anyway) |
| `GOOGLE_SERVICES_JSON` | Android FCM config | missing |

## 5. Backend object dependency map (client surface)

- **Tables read/written directly by client:** profiles, teams, matches, leagues, league_teams, grounds, notifications, user_settings, profile_areas, user_verified_phones, team_stats, ground_bookings, conversations, calendar_events, challenges, team_members, challenge_requests, invitation_codes, messages, message_typing, conversation_members, player_sports, match_players, match_results, team_ratings, sports, player_stats — **all exist in migrations** (static contract check passes).
- **RPCs called by client:** ~90 distinct names — all defined in migrations; **7 of them missing on the hosted project** (04 §10).
- **Storage buckets:** avatars, team-logos, post-images (all deployed per migrations; policies regex-scoped per user folder).
- **Realtime:** 12 channels on 11 published tables; all published tables deployed remotely except none (publication objects predate the drift window).
- **Edge Functions invoked:** send-whatsapp-otp, verify-whatsapp-otp (raw fetch), send-invitation-code (raw fetch), export-account-data + delete-account (`functions.invoke`), send-push-notification (dead code path).

## 6. Critical path summary

The single most load-bearing internal module is `src/lib/supabase.ts` (fetch monkey-patch + client). The single most load-bearing external dependency is the hosted Supabase project's schema cache — five user-facing features currently break at that boundary. The riskiest untracked asset is `src/lib/query-cache.ts` (build-breaking if lost).
