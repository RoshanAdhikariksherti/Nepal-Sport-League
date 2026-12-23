# NSL Testing Matrix

> **RECONCILED 2026-12-21 (commit `69e1589`):** current green gates — tsc 0 errors, eslint 0
> errors/67 warnings, **jest 459/459**, **supabase-mocks 188 pass / 1 skip**, `check:schema --live`
> OK, `check:qa-inventories` OK (98 routes / 79 feature targets). **Still missing:** integration,
> RLS, E2E, component, and on-device (Android/iOS) tests — 0/98 screens runtime-verified.
> See `docs/PROJECT_STATUS.md` §0 and §8.

**Generated:** 2026-12-13
**Branch:** claude/focused-spence-2cc828
**Current Test Infrastructure:** Jest + ts-jest + jest-expo

---

## Test Coverage Overview

| Layer | Current | Required | Gap |
|-------|---------|----------|-----|
| Unit Tests | ✅ 21 test files | All hooks, utils, pure functions | Low |
| Component Tests | ❌ None | All UI components | High |
| Integration Tests | ❌ None | Auth flows, team/match workflows | High |
| API/RPC Tests | ❌ None | All 40+ RPC functions | High |
| Database Tests | ❌ None | RLS policies, constraints, triggers | Critical |
| E2E Tests | ❌ None | 8 user journeys | Critical |
| Platform Tests | ❌ None | Android/iOS specific | High |

---

## Unit Tests (Current)

### Existing Test Files (21)
| File | Coverage | Status |
|------|----------|--------|
| `use-app-navigation.test.ts` | Navigation hooks | ✅ |
| `use-rate-limit.test.ts` | Rate limiting hook | ✅ |
| `use-unread-counts.test.ts` | Unread counter hook | ✅ |
| `auth-links.test.ts` | Auth URL parsing | ✅ |
| `csrf.test.ts` | CSRF token handling | ✅ |
| `debounce.test.ts` | Debounce utility | ✅ |
| `diagnostics.test.ts` | Diagnostic logging | ✅ |
| `errors.test.ts` | Error handling | ✅ |
| `features.test.ts` | Feature flags | ✅ |
| `nearby.test.ts` | Geolocation utilities | ✅ |
| `network-resilience-2g.test.ts` | 2G network handling | ✅ |
| `pagination.test.ts` | Pagination logic | ✅ |
| `query-cache.test.ts` | Query caching | ✅ |
| `referral.test.ts` | Referral code logic | ✅ |
| `reporting.test.ts` | Error reporting | ✅ |
| `rpc.test.ts` | RPC wrappers | ✅ |
| `sanitization.test.ts` | Input sanitization | ✅ |
| `secureStorage.test.ts` | Secure storage | ✅ |
| `session-caches.test.ts` | Session caching | ✅ |
| `team-category.test.ts` | Team categorization | ✅ |
| `team-roles.test.ts` | Team role logic | ✅ |

### Unit Test Gaps
| Module | Missing Tests |
|--------|---------------|
| `auth.ts` | All auth methods, error flows |
| `auth-session.tsx` | Session provider |
| `push-notifications.ts` | Token registration, notification handling |
| `realtime-service.ts` | Subscription management |
| `storage.ts` | File upload/download |
| `supabase.ts` | Custom fetch wrapper |
| `phone.ts` | Phone normalization |
| `sports.ts` | Sport utilities |
| `nepal-geo.ts` | Geographic utilities |
| `referral.test.ts` | Only partial coverage |
| `i18n.tsx` | Internationalization |
| Theme context | Theme switching |

---

## Component Tests (Required)

### UI Components (20+)
| Component | Test Scenarios |
|-----------|----------------|
| Button | Variants, sizes, disabled, loading, press |
| Avatar | Sizes, fallback, image load error |
| Card | Variants, children, press |
| Chip | Selection, dismissal, variants |
| Form | Validation, submission, error display |
| Select | Options, search, multi-select |
| Toast | Types, duration, dismissal, queue |
| Screen | Header, content, safe area |
| Shimmer | Loading states |
| EmptyState | Variants, actions |
| Rating | Read-only, interactive, sizes |
| Scoreboard | Live updates, formats |
| Metric | Values, trends |
| Hero | Background, content |
| PageHead | Title, actions |
| Pill | Variants, selection |
| Feedback | Types, actions |
| CachedImage | Load, error, placeholder |
| ThemedBackground | Theme adaptation |

### Screen Components (74 screens)
**Priority 1 (Core Flows):**
- auth/login, auth/signup, auth/verify-email, auth/verify-whatsapp
- onboardingscreen, setupprofilescreen, sportsselectscreen, locationselectscreen
- home, explore, chats, profile
- createteamscreen, teamprofiledetailscreen, teammanagementscreen
- newchallengescreen, challengedetailscreen, matchdetailsscreen
- matchchatscreen, matchratingscreen, matchresultsubmitscreen

**Priority 2 (Secondary):**
- playersdirectoryscreen, singleplayerprofilescreen
- teamdirectoryscreen, teampostsfeedscreen
- tournamentdetailsscreen, leaguescreen
- groundlocationsscreen, bookgroundscreen
- appnotificationscreen, appsettingsscreen
- createpostmodalscreen, searchfiltersmodalscreen

**Priority 3 (Admin/Tertiary):**
- admindashboardscreen, adminreportsscreen
- managegroundsscreen, manageplayerscreen, manageteamscreen
- And 20+ more...

---

## Integration Tests (Required)

### Auth Flows
| Flow | Steps | Verification |
|------|-------|--------------|
| Email Signup | Enter email/password → verify OTP → complete profile → home | Session created, profile exists |
| Email Login | Enter credentials → home | Session restored |
| Google OAuth | Click Google → select account → home | Session created |
| WhatsApp OTP | Enter phone → receive OTP → verify → home | Account provisioned |
| Password Reset | Request reset → click link → set new password → login | Password changed |
| Account Delete | Settings → delete → confirm → login screen | Anonymized, signed out |

### Team Workflows
| Flow | Steps | Verification |
|------|-------|--------------|
| Create Team | Fill form → submit → team detail | Team exists, user is captain |
| Join Request | Browse teams → request → captain accepts → team chat | Member added, chat created |
| Invite Member | Team invite screen → send → recipient accepts | Member added |
| Transfer Captain | Captain → transfer → new captain | Role changed, chat updated |
| Delete Team | Captain → delete (no active matches) → confirm | Team deleted, members notified |

### Match Workflows
| Flow | Steps | Verification |
|------|-------|--------------|
| Create Challenge | Team → new challenge → publish | Challenge visible |
| Accept Challenge | Browse → request → captain accepts → match created | Match scheduled, chat created |
| Time Proposal | Match → propose time → other accepts → time updated | Match time changed |
| Submit Result | Match → submit score → other confirms → stats updated | Stats applied |
| Dispute Result | Submit → dispute → 3rd attempt → disputed status | Status = disputed |
| Player Rating | Completed match → rate player → rating saved | Player stats updated |
| Team Rating | Completed match → rate opponent → rating saved | Team stats updated |

### Social Workflows
| Flow | Steps | Verification |
|------|-------|--------------|
| Create Post | Team → create post → publish | Post visible in feed |
| Like Post | View post → like → count increments | Like recorded |
| Chat | Match/team → send message → realtime receive | Message delivered |
| Notification | Trigger event → in-app + push → tap → navigate | Deep link works |

### Referral Workflows
| Flow | Steps | Verification |
|------|-------|--------------|
| Send Referral | Profile → invite → send WhatsApp | Invitation created, delivered |
| Redeem Referral | Signup with code → verify phone → reward | Reward credited to inviter |
| Dashboard | Profile → referral dashboard → view stats | Correct counts displayed |

---

## Database Tests (Critical - Required)

### RLS Policy Tests
| Table | Policies to Test | Test Cases |
|-------|------------------|------------|
| profiles | read (can_see_profile), update (own) | Own profile, public profile, private profile, blocked user, team mate, match mate |
| teams | read (can_view_team) | Public team, private team (member), private team (non-member) |
| team_members | read (can_view_team) | Same as teams |
| matches | read (in_match) | Player in match, captain of team, non-participant |
| messages | read (is_conv_member), insert (can_post_in) | Member can read/send, non-member cannot, blocked user cannot |
| notifications | read/update/delete (own) | Own notifications only |
| blocks | read/insert/delete (own) | Own blocks only |
| reports | read (own + admin), insert (verified) | Own reports, admin sees all |
| invitation_codes | read (created_by, used_by, phone match) | Creator sees, recipient sees, admin sees |
| referral_rewards | read (inviter/referred/admin) | Own rewards only |

### Constraint Tests
| Constraint | Test Cases |
|------------|------------|
| profiles.display_name | <2 chars, >40 chars, control chars, bidi chars |
| profiles.avatar_path | Wrong folder, wrong extension, valid path |
| teams.name | Duplicate (active), <3 chars, >40 chars |
| teams.team_size | < min, > max, < current members |
| matches | team_a = team_b, invalid status transitions |
| player_ratings | Self-rate, duplicate, out of range (1-5) |
| team_ratings | Self-team, duplicate, out of range |
| spot_posts | Spots > players_per_side, positions > 8 |

### Trigger Tests
| Trigger | Test Cases |
|---------|------------|
| handle_new_user | New auth user → profile created with defaults |
| sync_verification | Email/phone confirmed → profile flags updated |
| anonymize_user | Delete auth user → profile anonymized, teams handled |
| on_team_member_change | Add/remove captain → match chats synced |
| before_message_insert | Rate limit enforced, validation applied |

### RPC Tests (All 40+)
Each RPC needs:
- Valid input → success
- Invalid input → validation error
- Unauthorized → forbidden
- Not found → not_found
- Rate limited → rate_limited
- State conflicts → invalid_state/conflict
- Edge cases (boundary values, concurrent calls)

---

## E2E User Journey Tests (Critical - 8 Journeys)

### Journey A: New User
```
Install → Launch → Register → Verify → Complete Profile → Select Sports → Explore → Follow Users
```
**Platforms:** Android, iOS
**Test Data:** Fresh device, no account

### Journey B: Player
```
Register → Create Player Profile → Discover Teams → Apply → Receive Invitation → Join Team → Update Statistics
```
**Platforms:** Android, iOS
**Test Data:** Existing teams with openings

### Journey C: Team Owner
```
Register → Create Team → Complete Details → Invite Members → Manage Requests → Create Challenge → Manage Participants
```
**Platforms:** Android, iOS
**Test Data:** Multiple users for members/opponents

### Journey D: Competition
```
Create Competition → Register Participants → Schedule → Conduct Competition → Submit Results → Verify Results → Update Rankings
```
**Platforms:** Android, iOS
**Test Data:** 8+ teams, tournament structure

### Journey E: Social User
```
Create Post → Upload Media → Publish → Like → Comment → Reply → Share → Bookmark
```
**Platforms:** Android, iOS
**Test Data:** Team with members

### Journey F: Messaging
```
Open Conversation → Send Message → Receive Message → Read Receipt → Verify Unread Counter → Push Notification
```
**Platforms:** Android, iOS
**Test Data:** Two users in match/team

### Journey G: Premium User (Referral)
```
Open Referral → Send Invite → Friend Signs Up → Friend Verifies Phone → Earn Reward → Check Dashboard
```
**Platforms:** Android, iOS
**Test Data:** Two devices, WhatsApp configured

### Journey H: Admin
```
Admin Login → View Reports → Review Content → Take Authorized Action → Verify Audit Log
```
**Platforms:** Web (admin panel)
**Test Data:** Reported content, platform admin user

---

## Platform-Specific Tests

### Android
- [ ] Google Play Services availability
- [ ] FCM push notifications
- [ ] Deep link handling (nepalsportleague://)
- [ ] Camera/photo picker permissions
- [ ] Location permissions (fine/coarse)
- [ ] Storage permissions (scoped storage)
- [ ] Background execution limits
- [ ] 64-bit architecture

### iOS
- [ ] APNs push notifications
- [ ] Universal links / deep links
- [ ] Camera/photo picker permissions
- [ ] Location permissions (when in use/always)
- [ ] Keychain access (secure storage)
- [ ] Background modes (remote notifications)
- [ ] App Transport Security
- [ ] Face ID / Touch ID (if used)

### Web
- [ ] Responsive layouts (mobile, tablet, desktop)
- [ ] PWA capabilities
- [ ] Service worker caching
- [ ] Google OAuth popup/redirect
- [ ] Clipboard API
- [ ] File upload drag-drop

---

## Performance Tests

### Load Scenarios
| Scenario | Users | Duration | Metrics |
|----------|-------|----------|---------|
| Home feed | 1000 | 5 min | p95 < 2s, error rate < 0.1% |
| Match chat | 500 | 10 min | Message latency < 500ms |
| Challenge search | 2000 | 5 min | p95 < 1s |
| Team directory | 1000 | 5 min | p95 < 1.5s |
| Notifications | 5000 | 1 hour | Delivery rate > 99% |

### Database Performance
| Query | Expected | Index Check |
|-------|----------|-------------|
| search_challenges (geo) | < 100ms | challenges_geo |
| search_teams (text) | < 50ms | teams_name_unique |
| list_my_matches | < 50ms | matches_team_a/b |
| get_referral_dashboard | < 200ms | invitation_codes indexes |
| nearby queries | < 500ms | grounds_geo |

---

## Test Infrastructure Setup

### Required Additions
1. **Database Test Runner** - pgTAP or custom Jest + Supabase test DB
2. **RLS Test Framework** - Helper to test policies as different roles
3. **E2E Framework** - Detox (React Native) or Playwright (web)
4. **CI Pipeline** - GitHub Actions with matrix (unit, integration, e2e)
5. **Test Database** - Ephemeral Supabase branch per PR
6. **Mock Services** - WhatsApp, Google OAuth, Push notifications

### Test Commands
```bash
# Current
npm test                    # Unit tests only

# Required
npm run test:unit          # Unit tests
npm run test:integration   # Integration tests (RPC, auth flows)
npm run test:db            # Database tests (RLS, constraints)
npm run test:e2e:android   # Android E2E
npm run test:e2e:ios       # iOS E2E
npm run test:e2e:web       # Web E2E
npm run test:all           # Full suite
```

---

## Test Data Management

### Fixtures Needed
| Entity | Count | Variations |
|--------|-------|------------|
| Users | 50 | Verified/unverified, different sports, locations |
| Teams | 20 | Public/private, different sports, sizes, member counts |
| Matches | 30 | Scheduled, completed, cancelled, disputed |
| Challenges | 15 | Open, confirmed, expired |
| Tournaments | 5 | Upcoming, active, finished |
| Notifications | 100 | All kinds, read/unread |
| Messages | 500 | Match/team conversations |

### Test Isolation
- Each test suite gets clean database
- Use Supabase branching for PR tests
- Transaction rollback for unit tests
- Unique identifiers per test run

---

## Continuous Integration

### GitHub Actions Workflow (Required)
```yaml
# .github/workflows/ci.yml
on: [push, pull_request]
jobs:
  typecheck:
    runs-on: ubuntu-latest
    steps: [checkout, setup-node, install, run: npm run typecheck]
  
  lint:
    runs-on: ubuntu-latest
    steps: [checkout, setup-node, install, run: npm run lint]
  
  unit-tests:
    runs-on: ubuntu-latest
    steps: [checkout, setup-node, install, run: npm run test:unit]
  
  integration-tests:
    runs-on: ubuntu-latest
    services: [supabase]
    steps: [checkout, setup-node, install, run: npm run test:integration]
  
  db-tests:
    runs-on: ubuntu-latest
    services: [supabase]
    steps: [checkout, setup-node, install, run: npm run test:db]
  
  e2e-android:
    runs-on: ubuntu-latest
    needs: [typecheck, unit-tests]
    steps: [checkout, setup-android, build, run: npm run test:e2e:android]
  
  e2e-ios:
    runs-on: macos-latest
    needs: [typecheck, unit-tests]
    steps: [checkout, setup-ios, build, run: npm run test:e2e:ios]
```

---

## Testing Matrix Summary

| Category | Tests Needed | Priority | Effort |
|----------|--------------|----------|--------|
| Unit (hooks/utils) | +15 files | P1 | Medium |
| Component (UI) | 20 components | P2 | High |
| Component (Screens) | 25 priority screens | P1 | Very High |
| Integration (Auth) | 6 flows | P0 | High |
| Integration (Teams) | 5 flows | P0 | High |
| Integration (Matches) | 7 flows | P0 | Very High |
| Integration (Social) | 4 flows | P1 | Medium |
| Integration (Referral) | 3 flows | P1 | Medium |
| Database (RLS) | 34 tables × policies | P0 | Very High |
| Database (Constraints) | 50+ constraints | P0 | High |
| Database (Triggers) | 15 triggers | P0 | High |
| Database (RPCs) | 40+ functions | P0 | Very High |
| E2E (8 Journeys) | 8 journeys × 2 platforms | P0 | Very High |
| Platform (Android) | 8 areas | P1 | High |
| Platform (iOS) | 8 areas | P1 | High |
| Performance | 5 scenarios | P2 | Medium |
| CI/CD Setup | Pipeline + infra | P0 | High |

**Total Estimated Effort:** 200+ test cases, significant infrastructure investment

---

## Immediate Next Steps
1. Set up Supabase test database (local or branch)
2. Create RLS test framework
3. Add component test infrastructure (React Native Testing Library)
4. Implement auth flow integration tests
5. Build first E2E test (Journey A - New User)
6. Configure GitHub Actions CI