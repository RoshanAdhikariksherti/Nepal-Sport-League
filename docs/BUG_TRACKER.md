# NSL Bug Tracker

**Generated:** 2026-12-13
**Format:** Issue ID | Feature | File/Object | Severity | Status | Root Cause | Reproduction | Fix | Test Result | Regression | Final Status

---

## Issue Classification

### Severity Levels
- **P0** - Critical: Security vulnerability, data loss, app-wide failure
- **P1** - High: Broken auth, core workflow failure, major authz failure
- **P2** - Medium: Broken feature, incorrect logic, failed integration
- **P3** - Low: Performance, UI defect, poor error handling
- **P4** - Improvement: Technical debt, maintainability

### Status Values
- **DISCOVERED** - Identified, not yet investigated
- **INVESTIGATING** - Root cause analysis in progress
- **IN_PROGRESS** - Fix being implemented
- **FIXED** - Code change applied
- **TESTING** - Under verification
- **VERIFIED** - Confirmed working, no regressions
- **BLOCKED** - External dependency
- **REOPENED** - Regression detected

---

## Discovered Issues

> **Verification note (2026-12-13):** After cross-checking every finding against the full
> migration history, several initial discoveries were proven **false** — the "missing"
> functions/tables/policies exist in migrations I had not yet read. Those issues are marked
> **FALSE DISCOVERY** below and were NOT "fixed" (fixing them would have regressed real features).

### P0 - Critical (Security/Data Loss)

| ID | Feature | File/Object | Severity | Status | Root Cause | Reproduction | Fix | Test Result | Regression | Final |
|----|---------|-------------|----------|--------|------------|--------------|-----|-------------|------------|-------|
| BUG-001 | Auth | `private.handle_new_user` trigger | P0 | VERIFIED-BENIGN | Profile omits `setup_completed` etc., but those columns have NOT NULL DEFAULT false / NULL defaults, so inserts succeed | New user signup | Not needed - defaults apply | Schema check | None | CLOSED |
| BUG-002 | Auth | `private.record_verified_phone` trigger | P0 | FALSE DISCOVERY | `private.norm_phone` exists in 20261020000010 (defined before the migrations that use it) | N/A | None needed | Migration order verified | None | CLOSED |
| BUG-003 | Referral | `private.process_referral_reward` trigger | P0 | FALSE DISCOVERY | Same as BUG-002 - `norm_phone` exists | N/A | None needed | Migration order verified | None | CLOSED |
| BUG-004 | Database | `team_member_invites` table | P0 | FALSE DISCOVERY | Table created in 20261020000010 (documented_backend.sql) | N/A | None needed | Migration search | None | CLOSED |

### P1 - High (Broken Core Workflows)

| ID | Feature | File/Object | Severity | Status | Root Cause | Reproduction | Fix | Test Result | Regression | Final |
|----|---------|-------------|----------|--------|------------|--------------|-----|-------------|------------|-------|
| BUG-005 | Teams | `create_team` RPC | P1 | FALSE DISCOVERY | 10-arg version with skill/home_ground exists in 20261020000010 | N/A | None needed | Migration search | None | CLOSED |
| BUG-006 | Teams | `update_team` RPC | P1 | FALSE DISCOVERY | Updated in 20261020000010 + admin edit (20261027000002) + picture lock (20261027000004) | N/A | None needed | Migration search | None | CLOSED |
| BUG-007 | Matches | `decide_challenge_request` RPC | P1 | **VERIFIED REAL** | RPC last defined in 20260101000006 predates lat/lng/format/league_id columns (20261020000010); accepted matches get NULL coords, no format, no league link - breaks map view, distance search, league fixtures | Accept a challenge for a challenge with coordinates | Fixed in 20261213000001_critical_fixes.sql | Schema contract + 338 tests pass | None (verified no later migration updated this RPC) | **FIXED** |
| BUG-008 | Spots | `create_spot_post` RPC | P1 | FALSE DISCOVERY | 5-arg version setting lat/lng/players_per_side/min_skill exists in 20261020000010 | N/A | None needed | Migration search | None | CLOSED |
| BUG-009 | Ratings | `rate_team` RPC | P1 | FALSE DISCOVERY | Multi-dimension version exists in 20261020000010 | N/A | None needed | Migration search | None | CLOSED |
| BUG-010 | Auth | WhatsApp OTP verification | P1 | FALSE DISCOVERY | `resolve_whatsapp_account` exists in 20261116000006_whatsapp_auth_hardening.sql | N/A | None needed | Migration search | None | CLOSED |

### P2 - Medium (Incorrect Logic/Integration)

| ID | Feature | File/Object | Severity | Status | Root Cause | Reproduction | Fix | Test Result | Regression | Final |
|----|---------|-------------|----------|--------|------------|--------------|-----|-------------|------------|-------|
| BUG-011 | Notifications | `private.notify` function | P2 | DISCOVERED | Checks `user_settings` for prefs but doesn't handle missing row | Notification delivery | Add default handling | | | |
| BUG-012 | Chat | `private.can_post_in` function | P2 | FALSE DISCOVERY | Verified-user requirement is intentional product behavior; also the function was already extended for direct chats (20261021000011). Attempted rewrite would have deleted the `direct` branch | N/A | None needed | Code review | Averted regression | CLOSED |
| BUG-013 | Search | `search_teams` RPC | P2 | DISCOVERED | Returns `members` count via subquery - N+1 potential | Team search | Optimize with join | | | |
| BUG-014 | Referral | `get_referral_dashboard` RPC | P2 | FALSE DISCOVERY | Invitation creation is intentional: send-invitation screen requires `active_referral_code` for new users. Attempted rewrite would have broken the invite screen | N/A | None needed | Code review of send-invitation.tsx:61 | Averted regression | CLOSED |
| BUG-015 | Auth | `signUpWithEmail` in auth.ts | P2 | DISCOVERED | Signs out immediately if session returned - may break auto-confirm flows | Email signup with auto-confirm | Review auto-confirm handling | | | |
| BUG-016 | Home | `home.tsx` cache | P2 | DISCOVERED | Module-level cache not cleared on user switch within session | Multi-account testing | Clear on auth state change | | | |

### P3 - Low (Performance/UI/Error Handling)

| ID | Feature | File/Object | Severity | Status | Root Cause | Reproduction | Fix | Test Result | Regression | Final |
|----|---------|-------------|----------|--------|------------|--------------|-----|-------------|------------|-------|
| BUG-017 | TypeScript | Multiple files | P3 | DISCOVERED | `any` type used in auth.ts, rpc.ts, nearby.ts | Type checking | Replace with proper types | | | |
| BUG-018 | Error Handling | `supabase.ts` fetch wrapper | P3 | DISCOVERED | Catches all errors, logs diagnostics but may swallow actionable errors | Network errors | Improve error classification | | | |
| BUG-019 | Performance | `home.tsx` useFocusEffect | P3 | DISCOVERED | 6 parallel queries on every focus, cache 60s only | Home screen refresh | Optimize query batching | | | |
| BUG-020 | UI | Multiple screens | P3 | DISCOVERED | Hardcoded color strings instead of theme colors | Dark/light mode | Use theme context | | | |
| BUG-021 | Accessibility | Multiple screens | P3 | DISCOVERED | Missing accessibility labels on some interactive elements | Screen reader testing | Add accessibility props | | | |

### P4 - Improvements

| ID | Feature | File/Object | Severity | Status | Root Cause | Reproduction | Fix | Test Result | Regression | Final |
|----|---------|-------------|----------|--------|------------|--------------|-----|-------------|------------|-------|
| BUG-022 | Architecture | Migration files | P4 | DISCOVERED | 45 migrations, multiple "fix" migrations indicate iterative corrections | Schema review | Consolidate/squash migrations | | | |
| BUG-023 | Testing | Jest config | P4 | DISCOVERED | No integration tests, no RLS tests, no E2E tests | Test suite | Add test infrastructure | | | |
| BUG-024 | Monitoring | Crash reporting | P4 | DISCOVERED | No Sentry/Crashlytics configured | Production readiness | Add crash reporting | | | |
| BUG-025 | CI/CD | GitHub Actions | P4 | DISCOVERED | No CI pipeline visible in .github/ | Deployment | Add CI workflow | | | |

---

## Issue Details

### BUG-001: Profile trigger missing new columns
**Feature:** Authentication
**File:** `supabase/migrations/20260101000003_helpers_triggers.sql` (line 1141-1157)
**Root Cause:** Migration `20261114000002_premium_access.sql` added `setup_completed`, `terms_accepted_at`, `terms_version` to profiles but `private.handle_new_user` trigger wasn't updated.
**Reproduction:** Sign up new user → profile created without new columns (defaults apply but may cause issues)
**Fix:** Update `private.handle_new_user` to include new columns with defaults

### BUG-002: Missing `private.norm_phone` function
**Feature:** Phone Verification
**File:** Referenced in `private.record_verified_phone` (line 1183) and `private.process_referral_reward` (line 601)
**Root Cause:** Function `private.norm_phone` used but not defined in provided schema
**Reproduction:** Verify phone number → trigger fails
**Fix:** Add `private.norm_phone` function to normalize Nepali phone numbers

### BUG-003: Referral reward trigger uses missing function
**Feature:** Referral Rewards
**File:** `supabase/migrations/20261119000001_referral_rewards_system.sql` (line 601)
**Root Cause:** Same as BUG-002 - `private.norm_phone` not found
**Reproduction:** Referred user verifies phone → reward not processed
**Fix:** Add `private.norm_phone` function

### BUG-004: Ghost table reference in anonymize_user
**Feature:** Account Deletion
**File:** `private.anonymize_user` (line 1240 in complete schema)
**Root Cause:** References `team_member_invites` table which doesn't exist in current schema
**Reproduction:** Delete account → error on anonymization
**Fix:** Remove reference or add missing table

### BUG-005: create_team RPC parameter mismatch
**Feature:** Team Creation
**File:** `supabase/migrations/20260101000005_rpc_part1.sql` (line 116-164) vs complete schema
**Root Cause:** Earlier RPC version doesn't have `p_skill`, `p_home_ground` parameters but teams table now has `skill`, `home_ground` columns
**Reproduction:** Create team with skill/ground → columns not set
**Fix:** Update RPC to accept and set new columns

### BUG-006: update_team RPC parameter mismatch
**Feature:** Team Update
**File:** `supabase/migrations/20260101000005_rpc_part1.sql` (line 166-215)
**Root Cause:** Same as BUG-005 - missing parameters for new columns
**Reproduction:** Update team skill/ground → not persisted
**Fix:** Update RPC signature and implementation

### BUG-007: decide_challenge_request missing match columns
**Feature:** Challenge Acceptance
**File:** `supabase/migrations/20260101000006_rpc_part2.sql` (line 169-232)
**Root Cause:** Match insert doesn't include `format`, `league_id`, `lat`, `lng` columns added in later migration
**Reproduction:** Accept challenge → match created with nulls for new columns
**Fix:** Update match insert to include all columns

### BUG-008: create_spot_post missing columns
**Feature:** Open Spots
**File:** `supabase/migrations/20260101000007_rpc_part3.sql` (line 6-38)
**Root Cause:** Spot post insert missing `lat`, `lng`, `players_per_side`, `min_skill`
**Reproduction:** Create spot post → incomplete data
**Fix:** Update RPC to set all columns

### BUG-009: rate_team RPC incomplete
**Feature:** Team Ratings
**File:** `supabase/migrations/20260101000006_rpc_part2.sql` (line 523-550)
**Root Cause:** Only inserts `stars` but `team_ratings` now requires sportsmanship, punctuality, skill, arrival, level_match
**Reproduction:** Rate team → constraint violation or nulls
**Fix:** Update RPC to collect and insert all rating dimensions

### BUG-010: Missing resolve_whatsapp_account RPC
**Feature:** WhatsApp Auth
**File:** `supabase/functions/verify-whatsapp-otp/index.ts` (line 108)
**Root Cause:** Edge Function calls RPC not in provided migrations
**Reproduction:** Verify WhatsApp OTP → account provisioning fails
**Fix:** Add `private.resolve_whatsapp_account` RPC

### BUG-011: notify function missing user_settings handling
**Feature:** Notifications
**File:** `private.notify` (complete schema line 1066-1087)
**Root Cause:** Queries `user_settings` but doesn't handle case where row doesn't exist
**Reproduction:** New user receives notification → may fail silently
**Fix:** Add default preferences when settings row missing

### BUG-012: can_post_in requires verified user
**Feature:** Chat
**File:** `private.can_post_in` (complete schema line 1000-1026)
**Root Cause:** Blocks new unverified users from posting in conversations
**Reproduction:** New user joins match chat → cannot send messages
**Fix:** Allow unverified users in match conversations, require verified only for team chat

### BUG-013: search_teams N+1 query
**Feature:** Search
**File:** `search_teams` RPC (complete schema line 352-368)
**Root Cause:** Subquery for member count executes per row
**Reproduction:** Search teams with many results → slow
**Fix:** Use JOIN with aggregation

### BUG-014: get_referral_dashboard side effect
**Feature:** Referral Dashboard
**File:** `get_referral_dashboard` RPC (complete schema line 783-961)
**Root Cause:** Creates invitation code if none exists - mutating operation in read function
**Reproduction:** Load dashboard → invitation created unexpectedly
**Fix:** Separate creation into dedicated RPC

### BUG-015: signUpWithEmail immediate signOut
**Feature:** Email Signup
**File:** `src/lib/auth.ts` (line 112-115)
**Root Cause:** If Supabase returns session (auto-confirm), immediately signs out forcing OTP flow
**Reproduction:** Signup with auto-confirm enabled → user signed out
**Fix:** Check if email_confirmed_at before forcing signOut

### BUG-016: Home screen cache not cleared on account switch
**Feature:** Home Screen
**File:** `src/app/(tabs)/home.tsx` (line 74-85)
**Root Cause:** Module-level `homeCache` only cleared on sign-out, not on user change
**Reproduction:** Sign out → sign in as different user → sees previous user's data
**Fix:** Register cache reset on auth state change

### BUG-017: TypeScript `any` usage
**Feature:** Code Quality
**Files:** `src/lib/auth.ts`, `src/lib/rpc.ts`, `src/lib/nearby.ts`, others
**Root Cause:** Quick fixes using `any` instead of proper types
**Fix:** Define proper interfaces for Supabase responses

### BUG-018: Error swallowing in fetch wrapper
**Feature:** Network Resilience
**File:** `src/lib/supabase.ts` (line 77-162)
**Root Cause:** Generic catch logs but re-throws lastError without classification
**Fix:** Classify errors (network, auth, validation, server) for better handling

### BUG-019: Home screen query waterfall
**Feature:** Performance
**File:** `src/app/(tabs)/home.tsx` (line 140-147)
**Root Cause:** 6 parallel queries but still multiple round trips; cache only 60s
**Fix:** Combine into single RPC or use PostgREST embedded resources

### BUG-020: Hardcoded colors
**Feature:** Theming
**Files:** Multiple screen files
**Root Cause:** Direct color strings instead of theme context
**Fix:** Use `useThemeColors()` hook consistently

### BUG-021: Missing accessibility
**Feature:** Accessibility
**Files:** Multiple screens
**Root Cause:** TouchableOpacity without accessibilityRole/Label
**Fix:** Add accessibility props per React Native guidelines

### BUG-022: Migration sprawl
**Feature:** Database Maintenance
**Files:** 45 migration files
**Root Cause:** Iterative development with many fix migrations
**Fix:** Squash into logical groupings for production

### BUG-023: Insufficient testing
**Feature:** Quality Assurance
**Files:** jest.config.js, test files
**Root Cause:** Only unit tests for hooks/utils; no integration, RLS, E2E
**Fix:** Add test layers per Phase Seven requirements

### BUG-024: No crash reporting
**Feature:** Production Monitoring
**Files:** app.config.js, eas.json
**Root Cause:** No Sentry/Crashlytics configuration
**Fix:** Add expo-sentry or crashlytics

### BUG-025: No CI pipeline
**Feature:** CI/CD
**Files:** .github/
**Root Cause:** No GitHub Actions workflows visible
**Fix:** Add CI workflow for typecheck, tests, schema check

---

## Tracking Notes

- Issues discovered during Phase Zero/One discovery
- Root causes based on code review, not runtime testing
- Fixes should be verified with integration tests
- Regression testing required after each fix
- Priority order: P0 → P1 → P2 → P3 → P4

---

## Resolution Log

| Date | Issue ID | Action | By |
|------|----------|--------|----|
| 2026-12-13 | BUG-001 through BUG-025 | Discovered during audit | Auditor |