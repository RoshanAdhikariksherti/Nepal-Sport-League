# Changelog

All notable changes to the **Nepal Sport League** project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.1.0] - 2026-11-10

### Added
- **Global Error Boundary**: Implemented outermost `GlobalErrorBoundary` wrapping the entire application tree in `src/app/_layout.tsx`, eliminating white/black screen crash states with safe reload and diagnostics recovery.
- **Telemetry & Error Reporting Service**: Integrated `src/lib/reporting.ts` supporting Sentry envelope dispatch (`EXPO_PUBLIC_SENTRY_DSN`), breadcrumbs tracking, session user context, and automatic redaction of sensitive credentials.
- **Image Caching with `expo-image`**: Created `CachedImage` component with memory-and-disk caching (`cachePolicy="memory-disk"`), smooth transitions, and broken image fallbacks.
- **List Virtualization**: Converted all unvirtualized `.map()` arrays inside `ScrollView` to optimized `FlatList` implementations using shared `listPerfProps` across team posts, matches, player rosters, admin reports, and blocked users.
- **Code Splitting**: Added `LazyBoundary` and `withLazy` in `src/components/LazyBoundary.tsx` to enable chunk splitting and asynchronous loading with skeleton placeholders for heavy subcomponents.
- **Rate Limiting UI Feedback**: Implemented `useRateLimit` hook and `RateLimitFeedback` visual countdown banner, offering proactive countdown timers when users hit rate limits instead of only generic error toasts.
- **Anti-CSRF Protection**: Added cryptographically secure anti-CSRF token generator & manager (`src/lib/csrf.ts`), automatically transmitting `X-CSRF-Token` and `X-Requested-With: XMLHttpRequest` headers on all state-changing requests (POST, PUT, PATCH, DELETE, RPC) in `src/lib/supabase.ts` and enforcing verification in `server.js`.
- **Advanced Input Sanitization**: Built `src/lib/sanitization.ts` to neutralize XSS vectors, strip dangerous HTML/script tags, filter zero-width characters, normalize Unicode (NFC), validate safe protocols (`http:`, `https:`), and sanitize SQL query characters beyond basic schema validation.
- **JSDoc RPC Documentation**: Created typed RPC caller library `src/lib/rpc.ts` with comprehensive JSDoc annotations documenting all Supabase functions, parameter constraints, error scenarios, and authorization requirements.
- **In-App Component Storybook**: Built interactive UI component showcase in `src/components/storybook/` and `src/app/storybookscreen.tsx` allowing visual inspection of buttons, cards, avatars, chips, forms, metrics, and banners.

### Changed
- Replaced all legacy `react-native` `Image` usages across `createpostmodalscreen.tsx`, `manageteamdetailsscreen.tsx`, `singleplayerprofilescreen.tsx`, `teampostsfeedscreen.tsx`, and `teamprofiledetailscreen.tsx` with cached `expo-image` implementations.
- Refactored `friendlyError` in `src/lib/errors.ts` to forward uncaught anomalies to the reporting telemetry pipeline.
- Strengthened `server.js` with security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`) and strict origin/CSRF verification on mutation methods.

### Security
- Guarded ground reservation bookings and invitation dispatches with client-side cooldown counters and proactive UI lockout.
- Hardened database inputs by piping Zod validators through `sanitizeText` and `sanitizeUrl`.

---

## [1.0.0] - 2026-10-30

### Added
- **Core Platform Infrastructure**:
  - Expo 57 and React Native 0.86 setup with React 19.
  - Multi-sport support across Nepal (Futsal, Football, Cricket, Basketball, Badminton).
  - Supabase integration with Row-Level Security (RLS) policies and PostgreSQL schemas.
- **Authentication & User Management**:
  - Email/password authentication and WhatsApp OTP phone verification.
  - Invitation code distribution system.
  - Role-based authorization: Player, Team Captain, Team Admin, Platform Admin.
- **Team & Match Engine**:
  - Team creation, squad management (capped at 15 members), and team transfer protocols.
  - Open challenge discovery, team match scheduling, and venue locator.
  - Real-time score recording, result dispute flow, and post-match player sportsmanship rating.
- **Real-Time Communication**:
  - Direct 1-on-1 player chat and team group messaging over Supabase Realtime publications.
  - Push notifications via Expo Notifications service.
- **Glassmorphic Theme Engine**:
  - 6 system themes (Purple, Red, Blue, White/Light, Orange, Black) with reactive context switching.
  - Bilingual support with English and Nepali localization (`en` / `ne`).
