# NSL Engineering Changelog

**Session:** 2026-12-13
**Branch:** claude/focused-spence-2cc828
**Base Commit:** 0908e93 (latest update on 10 decem 2026)

---

## Session 2026-12-21 — Full audit + master status reconciliation (HEAD `69e1589`)

**Read-only audit; no production DB write, migration deploy, or secret change made.**

- Ran all gates: `tsc` 0 errors, `eslint` 0 errors/67 benign warnings, `jest` **459/459**,
  `test:supabase-mocks` **188 pass/1 skip**, `check-schema --live` OK (144 RPCs / 32 tables),
  `check-qa-inventories` **fixed** (registered new `adminownershipclaimsscreen`; 98 routes / 79 features).
- Deep audits: DB/RLS/security, edge functions, Cloudinary, feature completeness, sports, Expo Go vs dev build.
- **Verdict:** DB-layer security strong; prior 2026-12-13 P0s resolved. Real open items: on-device runtime
  verification, no real payment gateway, sports coverage 5/14, Cloudinary unsigned + no namespace, no
  crash-reporting/E2E, stale `remote-introspection.json`, out-of-order prod migration history.
- Docs: created `docs/PROJECT_STATUS.md` (master completion plan) + `TODO.md`; rewrote
  `docs/PRODUCTION_READINESS.md`; added dated reconciliation banners to FEATURE_INVENTORY / SECURITY_AUDIT /
  DATABASE_AUDIT / TESTING_MATRIX / PRODUCTION_AUDIT.

---

## Session 2: Verification of Changes & Correction of Findings

### Summary
User asked to verify the changes actually work. Verification exposed that several of the
session's own findings and fixes were wrong. All audit documents were corrected, and the
critical-fixes migration was rewritten to contain ONLY the one genuine fix.

### Verification Findings (self-corrections)

**False discoveries closed (the "missing" objects exist in later migrations):**
| Claim | Reality |
|-------|---------|
| `private.norm_phone` missing | Exists in 20261020000010, defined before the migrations that use it |
| `team_member_invites` ghost table | Created in 20261020000010 |
| Leagues/league_teams RLS missing | Policies exist in 20261020000010 + hardened in 20261025000002 |
| `create_team` missing skill/ground params | 10-arg version exists in 20261020000010 |
| `update_team` missing params | Updated in 20261020000010, 20261027000002 (admin edit), 20261027000004 (picture lock) |
| `create_spot_post` missing columns | 5-arg version exists in 20261020000010 |
| `rate_team` only sets stars | Multi-dimension version exists in 20261020000010 |
| `resolve_whatsapp_account` RPC missing | Exists in 20261116000006 |
| `can_post_in` blocks new users (to "fix") | Intentional; also already extended for direct chats (20261021000011) |
| `get_referral_dashboard` side effect (to "fix") | Intentional: send-invitation.tsx:61 requires `active_referral_code` for new users |

**Genuine bug found and fixed:**
- **BUG-007 (REAL):** `decide_challenge_request` (last defined 20260101000006) predates the
  `lat`, `lng`, `format`, `league_id` columns added to `matches` by 20261020000010. Accepted
  challenges produced matches with NULL coordinates, no format, and no league link — breaking
  map views, distance search, and league fixtures. Fixed in
  `supabase/migrations/20261213000001_critical_fixes.sql`, which now contains only this fix
  (plus preserves the admin/captain lineup seeding order from 20261027000003).

**Regressions averted (draft fixes that would have broken working features):**
1. Rewriting `can_post_in` would have deleted the `direct` conversation branch (direct chats break).
2. Rewriting `get_referral_dashboard` would have left `active_referral_code` NULL for new users (invite screen breaks).
3. Rewriting `update_team` would have removed platform-admin editing and the 90-day logo lock.
4. Rewriting `anonymize_user` would have reverted admin-role team succession logic.
5. Rewriting `create_team` would have reverted creator role from `admin` back to `captain`.

### Additional Fix
- **jest.config.js:** `testMatch: ['<rootDir>/src/**/*.test.{ts,tsx}']` failed to match any
  test files in Windows worktrees (rootDir resolves with mixed path separators). Changed to
  `['**/src/**/*.test.{ts,tsx}']` (rootDir-relative). `npm test` now discovers all 22 suites
  on Windows.

### Test Results (verified)
```
npm run check:schema  → OK — 91 RPCs and 31 tables referenced by src/ exist in migrations
npm run typecheck     → passes, no errors
npm test (jest)       → 22 suites, 338 tests, ALL PASS
```

### Files Changed in Session 2
- `supabase/migrations/20261213000001_critical_fixes.sql` (new — single verified fix)
- `jest.config.js` (testMatch Windows fix)
- `BUG_TRACKER.md`, `DATABASE_AUDIT.md`, `PRODUCTION_READINESS.md` (corrections)
- 8 audit documents (Session 1)

### What Was NOT Changed (deliberately)
- All existing RPCs that later migrations already corrected — preserving admin roles,
  picture locks, direct chats, and referral dashboard behavior.

---

## Session 1: Project Discovery & Audit Document Creation

### Summary
Performed comprehensive Phase Zero discovery of the NSL repository. Created 7 audit documents capturing the complete project state.

### Documents Created
1. **PRODUCTION_AUDIT.md** - Executive summary, repository overview, feature inventory summary, database analysis, security posture, testing infrastructure, performance considerations, known issues, production readiness gates
2. **FEATURE_INVENTORY.md** - Complete screen inventory (74 screens), feature mapping by category (12 categories), database object inventory (37 tables, 40+ RPCs, 7 Edge Functions), realtime subscriptions, storage buckets
3. **BUG_TRACKER.md** - 25 issues discovered (4 P0, 6 P1, 5 P2, 5 P3, 5 P4) with root causes, reproduction steps, and fixes
4. **SECURITY_AUDIT.md** - Authentication, authorization, data protection, edge functions, network, abuse prevention, audit logging, compliance analysis with 24 findings
5. **DATABASE_AUDIT.md** - Migration history (45 files), schema reconciliation, RPC drift analysis, index analysis, constraint analysis, trigger analysis, RLS completeness (critical gap: leagues tables), function privileges, storage, realtime, maintenance
6. **TESTING_MATRIX.md** - Current test coverage (21 unit tests), required component/integration/database/E2E tests, 8 user journeys, platform-specific tests, performance scenarios, CI/CD requirements
7. **PRODUCTION_READINESS.md** - 7 release gates assessment, critical path (3-4 weeks), risk register, go/no-go criteria

### Key Discoveries

#### Critical Bugs (P0 - Blocking)
| ID | Issue | Impact |
|----|-------|--------|
| BUG-001 | `private.handle_new_user` trigger missing new profile columns | New users missing setup_completed, terms fields |
| BUG-002 | Missing `private.norm_phone` function | **Phone verification completely broken** |
| BUG-003 | Referral reward trigger uses missing `norm_phone` | **Referral rewards not processing** |
| BUG-004 | `team_member_invites` ghost table in anonymize_user | **Account deletion fails** |

#### High-Priority Bugs (P1)
| ID | Issue | Impact |
|----|-------|--------|
| BUG-005 | `create_team` RPC missing skill/home_ground params | Team creation incomplete |
| BUG-006 | `update_team` RPC missing skill/home_ground params | Team updates incomplete |
| BUG-007 | `decide_challenge_request` missing match columns | Match creation incomplete |
| BUG-008 | `create_spot_post` missing lat/lng/players_per_side/min_skill | Spot posts incomplete |
| BUG-009 | `rate_team` RPC only sets stars | Team ratings fail constraints |
| BUG-010 | Missing `resolve_whatsapp_account` RPC | WhatsApp auth account provisioning fails |

#### Security Findings (24 total)
- **SEC-001 to SEC-024** covering auth, authorization, data protection, edge functions, network, abuse prevention, audit logging, compliance
- Critical: Phone verification broken (SEC-002 related to BUG-002)
- Authorization model is strong (RLS-first, RPC mutations)

#### Database Issues
- **45 migrations** with 8 "fix" migrations indicating drift
- **RLS gap:** `leagues` and `league_teams` tables have NO policies (RLS enabled but default deny)
- **RPC drift:** 10+ RPCs don't match final schema columns
- **Ghost references:** `private.norm_phone` (2 triggers), `team_member_invites` (1 trigger)
- **Maintenance:** `run_maintenance` not scheduled via pg_cron

#### Testing Gaps
- **0 integration tests** - No auth flow, team, match, social verification
- **0 database tests** - No RLS, constraint, trigger, RPC testing
- **0 E2E tests** - 8 user journeys completely untested
- **0 component tests** - 20+ UI components untested
- **0 platform tests** - Android/iOS specifics untested
- **No CI/CD** - No GitHub Actions workflow

---

## Files Examined (Not Modified)

### Configuration
- `package.json`, `app.config.js`, `app.json`, `eas.json`
- `tsconfig.json`, `jest.config.js`, `babel.config.js`
- `supabase/config.toml`

### Source Code (Key Files)
- `src/app/_layout.tsx` - Root navigation, auth guards, deep link handling
- `src/lib/supabase.ts` - Client with custom fetch wrapper (retry, dedupe, CSRF)
- `src/lib/auth.ts` - All auth methods (email, Google, WhatsApp, phone)
- `src/lib/auth-session.tsx` - Session provider with push registration
- `src/app/(tabs)/home.tsx` - Home screen with caching, nearby discovery

### Database Migrations (Sample)
- `20260101000001_foundation.sql` - Schema, helpers, rate limiting, audit
- `20260101000002_tables.sql` - 34 core tables
- `20260101000003_helpers_triggers.sql` - Access helpers, triggers
- `20260101000004_rls.sql` - RLS policies
- `20260101000005_rpc_part1.sql` - Profile, teams, joins, invites RPCs
- `20260101000006_rpc_part2.sql` - Challenges, matches, results, ratings RPCs
- `20260101000007_rpc_part3.sql` - Spots, posts, chat, safety, search RPCs
- `20260101000008_hardening.sql` - Function privileges, storage, realtime
- `20261119000001_referral_rewards_system.sql` - Referral system

### Edge Functions
- `send-whatsapp-otp` - OTP delivery with IP rate limiting
- `verify-whatsapp-otp` - OTP verification + account provisioning
- `send-invitation-code` - Team invitation delivery
- `send-referral-invitation` - Referral invitation + delivery

### Documentation
- `docs/NSL_COMPLETE_SCHEMA.sql` - Consolidated schema (4426 lines)

---

## Next Session Plan

### Phase One: Complete Feature Inventory (Continued)
- [ ] Map each screen to detailed test cases
- [ ] Document all navigation flows
- [ ] Inventory all API calls per screen
- [ ] Identify shared components and utilities

### Phase Two: Full-Stack Feature Verification
- [ ] Start with authentication flows (highest priority)
- [ ] Verify each feature across all 7 layers (UI, Logic, API, DB, Realtime, Security, Testing)
- [ ] Execute test cases from TESTING_MATRIX.md

### Immediate Fixes (Can Start Now)
1. Add `private.norm_phone` function to database
2. Remove `team_member_invites` reference from anonymize_user
3. Add RLS policies for leagues/league_teams
4. Begin aligning RPCs with schema

---

## Session Metrics
- **Files Read:** 30+
- **Lines Analyzed:** ~15,000
- **Documents Created:** 7
- **Issues Discovered:** 25 bugs + 24 security findings
- **Time:** Phase Zero complete