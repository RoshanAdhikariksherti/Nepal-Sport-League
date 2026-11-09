# Implementation & Test Report

**Session date:** 2026-11-01 · **Repository:** `nepal-sport-league` · **Change size:** 28 source files (+1,126 / −1,026), 5 new files.

## 1. What was done, in order

1. **Mapped the project** — 100 route files, 171 source files (20,674 LOC), 26 migrations (6,478 SQL LOC), 5 edge functions.
2. **Built an automated inventory** — extracted every `supabase.rpc()` / `.from()` call site (95 RPC call sites, 61 distinct RPCs, 28 tables), compared them to the migration-defined schema, and validated argument names against the SQL signatures.
3. **Probed the deployed backend read-only** with the publishable key: 59 of 61 client RPCs resolve; \`set_member_role\` and the new `am_i_platform_admin` do not (both are unapplied migrations).
4. **Audited all 100 screens** — 16 league/venue/admin screens, 21 player/profile/rating screens and 30 core screens were read line by line; the remaining routes were classified from their data paths and handlers.
5. **Fixed 30 defects** (BUG-01 … BUG-30 in `BROKEN_FEATURES_AND_BUGS.md`), each traced to a root cause and re-checked.
6. **Added regression infrastructure** — a schema-contract checker (static + live) and 6 unit tests.
7. **Re-ran every available check** (below) and recorded the results.

## 2. Files changed

### Rewritten because they queried schema that does not exist

| File | Change |
|---|---|
| `src/app/openchallengesscreen.tsx` | Rebuilt on `search_challenges`; renders team, sport, ground, time, distance, rating and request status |
| `src/app/teamplayerscreen.tsx` | Rebuilt on `get_team_squad`; accepts `teamId`; links to player profiles |
| `src/app/lineupscreen.tsx` | Rebuilt as a match-lineup editor (`match_players` + `set_match_lineup`), admin-only, capacity-aware |
| `src/app/teamchatscreen.tsx` | Resolves the team conversation and delegates to the real chat screen |
| `src/app/teamstatsscreen.tsx` | Filtered `team_stats` by team, correct columns, real win-rate maths |
| `src/app/myteamsscreen.tsx` | Rebuilt on `list_my_teams`; loading/error/empty states |
| `src/app/manageplayerscreen.tsx` | `admin_set_user_status` instead of a denied table write |
| `src/app/manageteamscreen.tsx` | `delete_team` RPC, correct status filter, real area/sport |
| `src/app/admindashboardscreen.tsx` | Platform-admin gate, single fetch, error + retry, honest counters |

### Consolidated onto the working implementation

`src/app/findplayerscreen.tsx` → `playersdirectoryscreen` · `src/app/leaderboardviewscreen.tsx` → `leaderboardscreen` · `src/app/leaguetablescreen.tsx` → `leaguestandingsscreen` · `src/app/recruitmentscreen.tsx` → `joinrequestsscreen` · `src/app/settingsdashboardscreen.tsx` → `appsettingsscreen` · `src/app/rolesselectscreen.tsx` → `locationselectscreen`

### Corrected in place

`leaguescreen` (valid statuses) · `leaguestandingsscreen` (\`won/drawn/lost\`) · `leaderboardscreen` (\`team_name/won/points\`) · `matchdetailsscreen` (\`matchId\` params + lineup entry) · `teammanagementscreen` (wrong chat route, missing \`teamId\`, dead Lineup button) · `teamprofiledetailscreen` (tools receive \`teamId\`) · `sportsselectscreen` (\`save_profile\` persistence) · `userprofilescreen` (admin link gated, team card target) · `shareteamsheetscreen` (deep link) · `tournamentdetailsscreen` (stale teams, league-table param) · `findvenuescreen` (map target) · `bookgroundscreen` (local time, honest calendar message)

### New files

| File | Purpose |
|---|---|
| `scripts/check-schema.mjs` | Schema-contract guard: static (default) + live (`--live`) RPC/table verification, fails with file:line |
| `src/hooks/use-platform-admin.ts` | `am_i_platform_admin` probe with an `unknown` fallback so the UI never hides admin tools because a migration is pending |
| `supabase/migrations/20261101000001_platform_admin_probe.sql` | The probe RPC (authenticated-only, returns one boolean) |
| `src/lib/team-roles.test.ts` | 6 tests for `teamRoleLabel` / `canManageTeam` |
| `docs/features/*` | This documentation set |

## 3. Test execution (actual output)

| Check | Command | Result |
|---|---|---|
| Type check | `npx tsc --noEmit` | **PASS** — 0 errors (run before and after the edits) |
| Lint | `npx eslint src` | **PASS** — 0 errors, 0 warnings (one purity error introduced by the new lineup screen was fixed) |
| Unit tests | `npx jest --ci` | **PASS** — 4 suites, 25 tests, ~1.4 s |
| Schema contract, static | `node scripts/check-schema.mjs` | **PASS** — "61 RPCs and 28 tables referenced by src/ exist in supabase/migrations" |
| Schema contract, live | `node scripts/check-schema.mjs --live` | **FAIL (expected)** — names `set_member_role` (`manageteamdetailsscreen.tsx:90`) and `am_i_platform_admin` (`use-platform-admin.ts:23`) as pending migrations |
| Dependency audit | `npm audit` | 56 advisories: 6 high (expo-router/query-string/decode-uri at runtime; @expo/cli/node-forge at build time), 44 moderate, 6 low, 0 critical |

### Before / after

| Metric | Before | After |
|---|---|---|
| Typecheck errors | 0 | 0 |
| Lint errors / warnings | 0 / 0 | 0 / 0 |
| Test suites / tests | 3 / 19 | **4 / 25** |
| Screens querying non-existent tables | 6 | **0** |
| Client RPCs missing from the static schema | 0 | 0 |
| Client RPCs missing from the deployed schema | 1 (`set_member_role`) | 2 (`set_member_role` + the new `am_i_platform_admin`, both pending the same manual step) |
| Dead/duplicate screens reachable from menus | 6 | **0** |

## 4. Verification per fix

| Evidence type | Applied to |
|---|---|
| **Executed test** | error mapping, auth-link parsing, nearby parameter handling, team-role helpers, schema contract |
| **Live probe** (`search_teams`, `search_challenges`, `search_players`, `search_grounds`, `list_leagues`, `list_sports` returned 200; 59 RPC signatures resolved) | every RPC the rewritten screens call |
| **Static trace** | every screen listed in `2 — the full path from handler → RPC/table → columns → rendering was read after the edit |
| **Manual/device** | **none** — see `BLOCKED_AND_MANUAL_TASKS.md` `1 |

## 5. Regressions checked

* Every screen that previously received navigation parameters still does; the only parameter changes are additions (`teamId`, `matchId`, `leagueId`) that were previously missing.
* Routes consolidated by re-export keep their original path and stack registration, so deep links and older builds still resolve.
* `lineupscreen` now requires `matchId`; its only entry point is Match Details (added) and the previously dead Teams-tab button was removed.
* `recruitmentscreen` now renders the join/spot request screen, which requires `teamId` — the team profile passes it.
* The admin console falls back to its previous behaviour when the probe RPC is absent, so applying the migration later cannot lock anyone out.

## 6. Unresolved / not attempted

| Item | Why |
|---|---|
| Applying the 8 pending migrations | No DB password / access token (BLOCKED `2) |
| Deploying edge functions | No access token, no provider secrets (BLOCKED `3) |
| Push notifications, WhatsApp/SMS OTP | Third-party credentials (BLOCKED `4–5) |
| Map tiles | Requires a real Google Maps key (BLOCKED `6) |
| Signed release build, store submission | Requires developer accounts and signing keys (BLOCKED `7) |
| Authenticated end-to-end run | No test account / device (BLOCKED `1) |
| Expo SDK 58 upgrade (clears the runtime advisories) | Major version bump — out of scope for a defect-fix pass; tracked as U-03 |
| Refactors U-05/U-07 (data layer, generated types) | Behaviour-preserving refactors across 28+ files; deliberately not mixed into a defect pass |
