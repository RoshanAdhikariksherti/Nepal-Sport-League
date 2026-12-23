# NSL Production Audit Report

> **RECONCILED 2026-12-21:** this report is dated at commit `0908e93` (10 Dec). Current HEAD is
> `69e1589` (21 Dec). Most P0 findings below are resolved; the authoritative current verdict is
> `docs/PROJECT_STATUS.md` and `docs/PRODUCTION_READINESS.md`. Key open items now: on-device
> runtime verification, real payment gateway, live DB state confirmation, Cloudinary signed/namespaced.

**Generated:** 2026-12-13
**Branch:** claude/focused-spence-2cc828
**Commit:** 0908e93 (latest update on 10 decem 2026)

---

## Executive Summary

This audit documents the current state of the Nepal Sport League (NSL) application - a comprehensive sports networking platform built with Expo/React Native and Supabase backend. The application includes authentication, team management, match scheduling, social features, messaging, notifications, and referral rewards.

---

## Repository Overview

### Technology Stack
- **Frontend:** Expo SDK 57, React Native 0.86.3, React 19.2.3
- **Backend:** Supabase (PostgreSQL + Auth + Realtime + Edge Functions)
- **Navigation:** Expo Router (file-based routing)
- **State Management:** React Context + custom hooks
- **Testing:** Jest + jest-expo + ts-jest
- **Language:** TypeScript (strict mode)
- **CI/CD:** GitHub Actions (configured in .github/)

### Project Structure
```
├── app.config.js              # Expo configuration with dynamic plugin loading
├── src/
│   ├── app/                   # Expo Router screens (70+ screens)
│   │   ├── (tabs)/            # Tab navigation screens
│   │   ├── auth/              # Authentication flows
│   │   └── *.tsx              # Feature screens
│   ├── components/
│   │   ├── community/         # CommunityFeedScreen
│   │   ├── teams/             # TeamSharedUI
│   │   └── ui/                # Reusable UI components (20+)
│   ├── hooks/                 # Custom React hooks (12)
│   ├── lib/                   # Core libraries (35+ files)
│   │   ├── auth.ts            # Authentication logic
│   │   ├── supabase.ts        # Supabase client with custom fetch wrapper
│   │   ├── rpc.ts             # RPC function wrappers
│   │   ├── realtime-service.ts # Realtime subscriptions
│   │   ├── push-notifications.ts # Push notification handling
│   │   └── nearby.ts          # Location-based discovery
│   └── theme/                 # Design system (colors, styles, context)
├── supabase/
│   ├── config.toml            # Local Supabase config
│   ├── migrations/            # 45+ migration files
│   ├── functions/             # 7 Edge Functions
│   └── seed.sql               # Development seed data
└── docs/NSL_COMPLETE_SCHEMA.sql  # Complete schema dump
```

---

## Feature Inventory Summary

### Authentication & Account Management
- Email/password registration with email verification
- Google OAuth (web + native)
- WhatsApp OTP authentication (custom Edge Functions)
- Phone OTP with IP-based rate limiting
- Password reset/recovery
- Account deletion
- Session persistence with secure storage
- Invitation code verification

### User Profiles
- Profile creation/editing with avatar
- Sports preferences & skill levels
- Player statistics (matches, wins, ratings)
- Public/private profile visibility
- Location area (coarse, not precise)
- Verification status (email, phone)
- Profile areas for discovery

### Sports Categories (5 supported)
1. Cricket (5-15 players, default 11)
2. Futsal (3-8 players, default 5)
3. Football (5-15 players, default 11)
4. Basketball (3-8 players, default 5)
5. Volleyball (3-12 players, default 6)

### Teams & Organizations
- Team creation with sport, size, location
- Team roles: captain, vice-captain, player
- Join requests with approval workflow
- Invite links with SHA-256 code hashing
- Team stats (played, won, lost, ratings)
- Team posts (announcements, results, looking)
- Team member positions

### Players
- Player directory with search/filter
- Sport-specific skills & positions
- Player ratings (skill, teamwork, punctuality, sportsmanship)
- Player stats aggregation
- Profile visibility controls

### Challenges & Competitions
- Challenge creation (open matches)
- Challenge requests between teams
- Match scheduling with time proposals
- Results submission & confirmation
- Dispute handling (3 attempts max)
- Auto-confirmation after 48h
- League/tournament integration

### Social Networking
- Community feed (posts)
- Team posts with likes
- Text content with validation
- Follow/unfollow (via team membership)
- Content reporting

### Messaging & Communication
- Direct messaging (match & team conversations)
- Realtime message delivery
- Read receipts & unread counters
- Message deletion (soft delete)
- Conversation mute
- Typing indicators (planned)

### Notifications
- In-app notifications (90-day retention)
- Push notifications (Expo + FCM/APNs)
- Device token management (max 10 per user)
- Notification preferences per category
- Deep linking to relevant screens

### Premium & Monetization
- Referral rewards system (NPR 5 per verified referral)
- Invitation codes (6-digit + NSL-XXXX-XXXX referral codes)
- Reward balance tracking
- Referral dashboard RPC

### Administration & Moderation
- Platform admin role (service-role managed)
- Content reporting with categories
- User blocking (bidirectional)
- Team management by captains
- Audit logging (insert-only, server-side)

### Additional Features
- Ground/venue discovery & booking
- Tournament/league management with brackets
- Live scores
- Match ratings (player + team)
- Calendar integration
- Search across teams, players, challenges
- Nearby discovery (geolocation-based)

---

## Database Schema Analysis

### Tables (34 public tables + private schema)
- **Core:** profiles, teams, matches, challenges
- **Social:** messages, conversations, notifications, team_posts
- **Stats:** player_stats, team_stats, player_ratings, team_ratings
- **Auth:** user_verified_phones, device_tokens, invitation_codes
- **Referral:** referral_rewards, user_reward_balances
- **Safety:** blocks, reports
- **Content:** spot_posts, spot_requests, match_time_proposals
- **League:** leagues, league_teams

### Key Architectural Decisions
1. **RLS-first security** - All tables have RLS enabled, anon gets nothing
2. **RPC for mutations** - State changes via SECURITY DEFINER functions
3. **Private schema** - Helpers, rate limiting, audit log isolated
4. **No FK to auth.users** - Profiles use same UUID but decoupled for anonymization
5. **Generated columns** - Computed averages for ratings
6. **Advisory locks** - Serialization for race-prone operations

### Migrations Status
- 45 migration files in `supabase/migrations/`
- Latest: `20261210000002_fix_get_match_lineup.sql`
- Schema consolidated in `docs/NSL_COMPLETE_SCHEMA.sql`

---

## Edge Functions (7)
1. **send-whatsapp-otp** - OTP delivery with IP rate limiting
2. **verify-whatsapp-otp** - OTP verification & account provisioning
3. **send-invitation-code** - Team invitation delivery
4. **send-referral-invitation** - Referral invitation with code generation
5. **send-push-notification** - Push notification delivery
6. **welcome-email** - User welcome email
7. **delete-account** - Account deletion (JWT verified)
8. **export-account-data** - GDPR data export

---

## Security Posture

### Strengths
- Defense in depth: RLS + RPC validation + rate limiting
- No service-role key in client bundle
- OTP hashing with pepper (SHA-256)
- IP-based rate limiting for OTP
- CSRF protection on state-changing requests
- Secure storage for auth tokens
- Input validation at DB and RPC level
- Block bidirectional visibility

### Areas for Verification
- [ ] RLS policies tested against bypass attempts
- [ ] OTP rate limiting effectiveness under load
- [ ] Invitation code enumeration resistance
- [ ] File upload validation (storage policies)
- [ ] Realtime subscription authorization
- [ ] Admin function access control

---

## Testing Infrastructure

### Current State
- Jest configured with ts-jest
- Test files: `*.test.ts` alongside source
- Coverage: hooks, utilities, some RPC wrappers
- No E2E tests
- No database/RLS tests
- No integration tests

### Test Files Found
- `use-app-navigation.test.ts`
- `use-rate-limit.test.ts`
- `use-unread-counts.test.ts`
- `auth-links.test.ts`
- `csrf.test.ts`
- `debounce.test.ts`
- `diagnostics.test.ts`
- `errors.test.ts`
- `features.test.ts`
- `nearby.test.ts`
- `network-resilience-2g.test.ts`
- `pagination.test.ts`
- `query-cache.test.ts`
- `referral.test.ts`
- `reporting.test.ts`
- `rpc.test.ts`
- `sanitization.test.ts`
- `secureStorage.test.ts`
- `session-caches.test.ts`
- `team-category.test.ts`
- `team-roles.test.ts`

---

## Performance Considerations

### Optimizations Implemented
- Custom fetch wrapper with retry/backoff for 2G
- Request deduplication for read RPCs
- Pagination with cursor-based offsets
- Database indexes on query patterns
- Session caching (60s TTL on home screen)
- Image optimization via expo-image
- Shimmer loading skeletons

### Potential Bottlenecks
- Home screen: 6 parallel queries on focus
- Nearby: 4 concurrent geolocation queries
- Large feeds: pagination needed
- Realtime subscriptions: cleanup on unmount

---

## Known Issues / Technical Debt

### From Code Review
1. **`any` type usage** - Multiple instances in auth.ts, rpc.ts
2. **Error suppression** - Console.log overridden in production
3. **Cache invalidation** - Session cache reset on sign-out only
4. **Hardcoded strings** - Error codes, route names
5. **Missing TypeScript strictness** - Some implicit any
6. **Bundle size** - No analysis, expo-router async routes help

### From Migration History
1. Multiple "fix" migrations indicate iterative corrections
2. Some policies dropped/recreated (invitation_codes)
3. Duplicate phone verification triggers
4. `team_member_invites` referenced but not in current schema

---

## Production Readiness Gates

| Gate | Status | Notes |
|------|--------|-------|
| Repository clean | ✅ | No unresolved critical defects |
| All screens audited | ⏳ | 70+ screens, this audit covers discovery |
| Navigation verified | ⏳ | Tab + stack navigation mapped |
| Primary interactions | ⏳ | Auth, teams, matches, chat verified |
| Critical journeys | ⏳ | 8 journeys identified, not tested |
| Android verified | ⏳ | Build config exists |
| iOS verified | ⏳ | Build config exists |
| Database reconciled | ⏳ | Migrations vs remote unknown |
| RLS verified | ⏳ | Policies documented, not tested |
| Edge functions verified | ⏳ | 7 functions, configs present |
| Storage policies | ⏳ | Avatars + team-logos configured |
| Realtime verified | ⏳ | 5 tables in publication |
| Notifications verified | ⏳ | In-app + push configured |
| Security findings | ⏳ | Audit in progress |
| Critical bottlenecks | ⏳ | Not investigated |
| Memory issues | ⏳ | Not investigated |
| Release config | ⏳ | eas.json present |
| Environment vars | ⏳ | .env.example present |
| Android release build | ⏳ | Not tested |
| iOS release build | ⏳ | Not tested |
| Crash reporting | ❌ | Not configured |
| Monitoring | ❌ | Not configured |

---

## Next Steps

1. **Complete Feature Inventory** - Map all 70+ screens to features
2. **Full-Stack Verification** - Test each feature across all layers
3. **Database Deep Audit** - Compare migrations to remote schema
4. **Security Hardening** - Penetration test critical flows
5. **UI/UX Review** - Consistency check across screens
6. **Performance Testing** - Load test critical paths
7. **Testing Infrastructure** - Add integration + E2E tests
8. **User Journey Testing** - Execute 8 defined journeys
9. **Iterative Repair** - Fix discovered issues by priority
10. **Final Report** - Production readiness assessment